# Local Mock WebSocket Server

Relays Mithaas WebSocket messages matching `shared/types.ts` locally for Person A testing without AWS API Gateway / Lambda.

## Run

```bash
cd dev-tools/mock-server
npm install
npm start
```

Listens on `ws://localhost:8080?code=XXXXXX` (override port with `PORT=9090 npm start`).
Never logs caption or reply text.
