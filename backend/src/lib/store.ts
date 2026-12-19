import { DynamoDBClient, TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { setTimeout } from "node:timers/promises";
import type { ConnectionRole, RoomMode, ServerMessage } from "../../../shared/types";

export const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export interface Room {
  roomId: string;
  code: string;
  status: "open" | "closed";
  mode: RoomMode;
  createdAt: number;
  ttl: number;
  hostTokenHash?: string;
}

export interface Connection {
  roomId: string;
  connectionId: string;
  ttl: number;
  displayName?: string;
  role?: ConnectionRole;
  colour?: string;
  hostAuthorized?: boolean;
}

export type Caption = Extract<ServerMessage, { type: "caption" }>;
export type TypedReply = Extract<ServerMessage, { type: "typed" }>;

export function roomCondition(room: Pick<Room, "roomId" | "ttl">) {
  return {
    TableName: env("ROOMS_TABLE"),
    Key: { roomId: room.roomId },
    ConditionExpression: "#status = :open AND #ttl = :ttl AND #ttl > :now",
    ExpressionAttributeNames: { "#status": "status", "#ttl": "ttl" },
    ExpressionAttributeValues: { ":open": "open", ":ttl": room.ttl, ":now": nowSeconds() },
  };
}

export async function writeWhileRoomOpen(
  room: Pick<Room, "roomId" | "ttl">,
  write: NonNullable<TransactWriteCommandInput["TransactItems"]>[number],
): Promise<boolean> {
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [{ ConditionCheck: roomCondition(room) }, write],
    }));
    return true;
  } catch (error) {
    if (error instanceof TransactionCanceledException &&
        error.CancellationReasons?.some((reason) => reason.Code === "ConditionalCheckFailed")) return false;
    throw error;
  }
}

export async function openRoom(roomId: string): Promise<Room | undefined> {
  const { Item } = await db.send(new GetCommand({
    TableName: env("ROOMS_TABLE"),
    Key: { roomId },
    ConsistentRead: true,
  }));
  const room = Item as Room | undefined;
  if (room?.status === "open" && room.ttl > nowSeconds()) return room;
}

export async function findConnection(connectionId: string): Promise<Connection | undefined> {
  const table = env("CONNECTIONS_TABLE");

  // A client can join before its $connect write has reached the index.
  for (const delay of [0, 50, 150, 300, 500]) {
    if (delay) await setTimeout(delay);
    const { Items } = await db.send(new QueryCommand({
      TableName: table,
      IndexName: env("CONNECTION_ID_INDEX"),
      KeyConditionExpression: "connectionId = :connectionId",
      ExpressionAttributeValues: { ":connectionId": connectionId },
      Limit: 1,
    }));
    const roomId = Items?.[0]?.roomId as string | undefined;
    if (!roomId) continue;

    const { Item } = await db.send(new GetCommand({
      TableName: table,
      Key: { roomId, connectionId },
      ConsistentRead: true,
    }));
    return Item as Connection | undefined;
  }
}

export async function recentTurns(roomId: string): Promise<Array<Caption | TypedReply>> {
  const turns: Array<Caption | TypedReply> = [];
  let cursor: Record<string, unknown> | undefined;
  do {
    const page = await db.send(new QueryCommand({
      TableName: env("TURNS_TABLE"),
      KeyConditionExpression: "roomId = :roomId",
      FilterExpression: "#ttl > :now",
      ExpressionAttributeNames: { "#ttl": "ttl" },
      ExpressionAttributeValues: { ":roomId": roomId, ":now": nowSeconds() },
      ExclusiveStartKey: cursor,
      ScanIndexForward: false,
      ConsistentRead: true,
      Limit: 10 - turns.length,
    }));
    for (const item of page.Items ?? []) {
      const turn = item as Caption | TypedReply;
      const { type, speaker, text, serverMs } = turn;
      if (type === "typed") {
        turns.push({ type, speaker, text, serverMs });
      } else {
        const { segmentId, speakerId, colour, isPartial, startMs, endMs } = turn;
        turns.push({ type, segmentId, speaker, speakerId, colour, isPartial, text, startMs, endMs, serverMs });
      }
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor && turns.length < 10);
  return turns.reverse();
}
