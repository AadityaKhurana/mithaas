# Backend

The first Person C milestone covers creating a room, connecting, joining, relaying captions, and disconnecting. Client and server message shapes live in [shared/types.ts](../shared/types.ts).

## Build locally

Use Node.js 22 or later. The Lambda bundles target `nodejs22.x`.

```sh
npm ci
npm run typecheck --workspace @mithaas/backend
npm run build --workspace @mithaas/backend
```

Each bundle in `backend/dist/` includes the AWS SDK modules it uses. Package each function with its bundle at the zip root and set its handler to the corresponding filename followed by `.handler`.

## CDK integration

Use Lambda proxy integrations and set the WebSocket route selection expression to `$request.body.action`. Configure HTTP API CORS for the frontend origin.

| Route | Handler | Environment variables | Data access |
| --- | --- | --- | --- |
| HTTP API `POST /rooms` | `createRoom.handler` | `ROOMS_TABLE`, `FRONTEND_URL` | Put room |
| WebSocket `$connect` | `connect.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE` | Get room, put connection |
| WebSocket `join` | `join.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX`, `TURNS_TABLE` | Get room, query connection index, get/update/query/delete connections, query turns, manage connections |
| WebSocket `caption` | `caption.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX`, `TURNS_TABLE` | Get room, query connection index, get/query/delete connections, put turn, manage connections |
| WebSocket `$disconnect` | `disconnect.handler` | `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX` | Query connection index, get/delete connection |

`FRONTEND_URL` is the browser app's origin. For the API Gateway execute-api hostname, the WebSocket handlers derive the HTTPS callback endpoint from the request domain and stage. If using a custom domain, set `WS_MANAGEMENT_URL` on `join` and `caption` to the HTTPS callback base, including any API mapping path. Scope `execute-api:ManageConnections` to that WebSocket API and stage. [AWS callback endpoint documentation](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-how-to-call-websocket-api-connections.html)

| DynamoDB table | Partition key | Sort key | Index |
| --- | --- | --- | --- |
| Rooms | `roomId` | | |
| Connections | `roomId` | `connectionId` | GSI partitioned by `connectionId`, with `KEYS_ONLY` projection sufficient |
| Turns | `roomId` | `turnKey` | |

Use string keys, on-demand billing, and the numeric `ttl` attribute on all three tables. The six-character room code also serves as `roomId`. A room, its connections, and its final captions share a six-hour expiration. The Turns sort key starts with a padded timestamp and includes both the segment and connection IDs so separate connections can store a final at the same time.

## Basic smoke test after wiring

1. Send `POST /rooms` and expect HTTP 201 with `roomId`, `code`, `mode`, `joinUrl`, and `screenUrl`.
2. Open two WebSocket clients at the stage URL with `?code=ROOM_CODE`. Send `{"action":"join","displayName":"Asha","role":"guest"}` from one and `{"action":"join","displayName":"Screen","role":"screen"}` from the other.
3. Send `{"action":"caption","segmentId":"segment-1","isPartial":true,"text":"Hello","startMs":1797573901123,"endMs":1797573901700,"rms":0.21}` from the guest, then send it with `isPartial` set to `false`. Both clients should receive the messages with Asha's name. DynamoDB should hold one final turn.
4. Reconnect the screen and send its join message again. The server should replay the final caption. Disconnect a client and confirm its connection row is removed.

The first milestone starts rooms in open mode. The role in a join message is a client-declared display role. Host authorization, room closure and immediate deletion, typed replies, mode switching, and metrics are pending.
