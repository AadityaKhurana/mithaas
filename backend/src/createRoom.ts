import { randomBytes, randomInt } from "node:crypto";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyResultV2 } from "aws-lambda";
import type { CreateRoomResponse } from "../../shared/types";
import { hashHostToken } from "./lib/host";
import { db, env, type Room } from "./lib/store";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const roomLifetimeSeconds = 6 * 60 * 60;

export async function handler(): Promise<APIGatewayProxyResultV2> {
  const frontend = new URL(env("FRONTEND_URL"));
  const table = env("ROOMS_TABLE");
  const hostToken = randomBytes(32).toString("base64url");

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const createdAt = Date.now();
    const room: Room = {
      roomId: code,
      code,
      status: "open",
      mode: "open",
      createdAt,
      ttl: Math.floor(createdAt / 1000) + roomLifetimeSeconds,
      hostTokenHash: hashHostToken(hostToken).toString("hex"),
    };
    try {
      await db.send(new PutCommand({
        TableName: table,
        Item: room,
        ConditionExpression: "attribute_not_exists(roomId)",
      }));
      const response: CreateRoomResponse = {
        roomId: room.roomId,
        code,
        mode: room.mode,
        joinUrl: new URL(`/join/${code}`, frontend).href,
        screenUrl: new URL(`/screen/${code}`, frontend).href,
        hostToken,
      };
      return {
        statusCode: 201,
        headers: { "content-type": "application/json", "cache-control": "no-store" },
        body: JSON.stringify(response),
      };
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
  }
  return { statusCode: 503, body: "Could not allocate a room code. Try again." };
}
