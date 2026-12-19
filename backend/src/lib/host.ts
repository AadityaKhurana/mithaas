import { createHash, timingSafeEqual } from "node:crypto";
import { findConnection, nowSeconds } from "./store";

export function hashHostToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export function ownsRoom(token: string | undefined, storedHash: string | undefined): boolean {
  if (!token || !storedHash) return false;
  const expected = Buffer.from(storedHash, "hex");
  const actual = hashHostToken(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function findHost(connectionId: string) {
  const connection = await findConnection(connectionId);
  if (connection?.role === "host" && connection.hostAuthorized && connection.ttl > nowSeconds()) {
    return connection;
  }
}
