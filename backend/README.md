# Backend

The backend covers room creation and closure, connection and join, captions and typed replies, mode changes, and demo metrics. Client and server message shapes live in [shared/types.ts](../shared/types.ts).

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
| WebSocket `metric` | `metric.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX` | Get room, query connection index, get connection, write function logs |
| WebSocket `reply` | `reply.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX`, `TURNS_TABLE` | Check room, resolve sender, store and relay reply |
| WebSocket `setMode` | `setMode.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX` | Resolve host, update mode, relay to room |
| WebSocket `closeRoom` | `closeRoom.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX` | Resolve host and atomically mark the room closed |
| Rooms DynamoDB stream | `purgeRoom.handler` | `ROOMS_TABLE`, `CONNECTIONS_TABLE`, `TURNS_TABLE`, `WS_MANAGEMENT_URL` | Delete turns, notify and disconnect sockets, then delete connection and room records |
| WebSocket `$disconnect` | `disconnect.handler` | `CONNECTIONS_TABLE`, `CONNECTION_ID_INDEX` | Query connection index, get/delete connection |

`FRONTEND_URL` is the browser app's origin. For the API Gateway execute-api hostname, the WebSocket handlers derive the HTTPS callback endpoint from the request domain and stage. If using a custom domain, set `WS_MANAGEMENT_URL` on `join` and `caption` to the HTTPS callback base, including any API mapping path. Scope `execute-api:ManageConnections` to that WebSocket API and stage. [AWS callback endpoint documentation](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-how-to-call-websocket-api-connections.html)

| DynamoDB table | Partition key | Sort key | Index |
| --- | --- | --- | --- |
| Rooms | `roomId` | | |
| Connections | `roomId` | `connectionId` | GSI partitioned by `connectionId`, with `KEYS_ONLY` projection sufficient |
| Turns | `roomId` | `turnKey` | |

Use string keys, on-demand billing, and the numeric `ttl` attribute on all three tables. The six-character room code also serves as `roomId`. A room, its connections, and its final captions share a six-hour expiration. The Turns sort key starts with a padded timestamp and includes both the segment and connection IDs so separate connections can store a final at the same time.

Enable a `NEW_IMAGE` stream on Rooms. The purge handler consumes the transition to `closed` and retries interrupted cleanup. Connect, join, and turn writes condition their transactions on the room still being open. The purge handler deletes saved turns before sending `roomClosed`, then disconnects clients and removes the connection and room records.

## Basic smoke test after wiring

1. Send `POST /rooms` and expect HTTP 201 with `roomId`, `code`, `mode`, `joinUrl`, and `screenUrl`.
2. Open two WebSocket clients at the stage URL with `?code=ROOM_CODE`. Send `{"action":"join","displayName":"Asha","role":"guest"}` from one and `{"action":"join","displayName":"Screen","role":"screen"}` from the other.
3. Send `{"action":"caption","segmentId":"segment-1","isPartial":true,"text":"Hello","startMs":1797573901123,"endMs":1797573901700,"rms":0.21}` from the guest, then send it with `isPartial` set to `false`. Both clients should receive the messages with Asha's name. DynamoDB should hold one final turn.
4. Reconnect the screen and send its join message again. The server should replay the final caption. Disconnect a client and confirm its connection row is removed.

Once joined, a client can send `{"action":"metric","name":"CaptionDelayMs","value":180}`. The handler emits dimensionless CloudWatch EMF under `Mithaas`. `CaptionDelayMs` and `PartialDelayMs` accept nonnegative milliseconds up to the six-hour room lifetime. `WrongSpeaker` and `DuplicateCaption` accept a single event count of 0 or 1. The log contains the metric and timestamp.

Rooms start in open mode. The creator receives a private `hostToken` from `POST /rooms`. Keep it in the host session and send it with `{"action":"join","role":"host","displayName":"Host","hostToken":"…"}`, including after reconnecting. The join and screen URLs contain only the room code. This verified host connection can send `{"action":"setMode","mode":"push-to-talk"}` and `{"action":"closeRoom"}`. Rooms created before host tokens were introduced expire through their existing TTL.

Joined participants can send `{"action":"reply","text":"Hello"}`. The backend stores it as a typed turn, relays it to the room, and includes it when replaying the last ten final turns. The join handler also sends the current room mode.
