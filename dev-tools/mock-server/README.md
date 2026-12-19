# Local Mock WebSocket Server

TypeScript mock imitating the Mithaas AWS API Gateway WebSocket API on `ws://localhost:8080?code=XXXXXX`.

## Install & Run

```bash
cd dev-tools/mock-server
npm install
npm run mock
```

In a second terminal, join a room and print messages with the CLI client:

```bash
npm run client -- --code ABC123 --name Screen --role screen
```

## Behaviour

- Rejects connections missing `?code=XXXXXX` (HTTP 400).
- In-memory rooms; stores only the last **10 final turns** (`caption` with `isPartial: false` and `reply`/`typed`), never partials.
- Replays the last 10 final turns and current `mode` on `join`, then broadcasts `presence`.
- Handles `join`, `caption`, `reply`, `setMode`, `closeRoom` (per `shared/types.ts`), plus `metric` and `ping`.
- Adds `serverMs` and speaker `colour` on `caption`.
- `closeRoom` broadcasts `roomClosed`, clears all room data, and disconnects all clients.
- Logs only timestamps, IDs, codes, roles, and timings — **never** caption or reply text.
