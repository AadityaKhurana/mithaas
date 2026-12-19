import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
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
}

export interface Connection {
  roomId: string;
  connectionId: string;
  ttl: number;
  displayName?: string;
  role?: ConnectionRole;
  colour?: string;
}

export type Caption = Extract<ServerMessage, { type: "caption" }>;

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

export async function recentCaptions(roomId: string): Promise<Caption[]> {
  const captions: Caption[] = [];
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
      Limit: 10 - captions.length,
    }));
    for (const item of page.Items ?? []) {
      const { type, segmentId, speaker, colour, isPartial, text, startMs, serverMs } = item as Caption;
      captions.push({ type, segmentId, speaker, colour, isPartial, text, startMs, serverMs });
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor && captions.length < 10);
  return captions.reverse();
}
