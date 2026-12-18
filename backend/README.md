# Backend

Person C adds Node.js 20 TypeScript Lambda handlers under `src/` and the shared broadcast helper at `src/lib/broadcast.ts`.

- HTTP API — `POST /rooms` calls `createRoom`.
- WebSocket lifecycle — `$connect` and `$disconnect` manage connections.
- WebSocket actions — `join`, `caption`, `reply`, `setMode`, `closeRoom`, and `metric`.

Use [shared/types.ts](../shared/types.ts) for the WebSocket message shapes. Coordinate Lambda entry points, DynamoDB keys, and IAM permissions with the infrastructure owner.
