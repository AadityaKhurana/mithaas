# Frontend

Mithaas uses React, TypeScript, and Vite. The host dashboard lives at `/`, the guest page at `/join/:code`, and the shared caption display at `/screen/:code`. The browser captures microphone audio through an AudioWorklet, streams it to Amazon Transcribe, and sends captions to the room WebSocket. **Speak & send** reads typed replies aloud using browser speech synthesis.

## Run against AWS

Use Node.js 22 and run these commands from the repository root:

```sh
npm ci
cp frontend/.env.example frontend/.env.local
```

Fill in the four `VITE_*` deployment values using the [backend stack outputs](../infra/README.md#connect-the-frontend). Set the stack's `FrontendOrigin` to `http://localhost:5173` for a backend dedicated to local development, then start Vite:

```sh
npm run dev --workspace frontend
```

Use the [hosted HTTPS preview](https://preview.d2ljfvo0oyymsp.amplifyapp.com) to try the microphone on a phone. Use the [local WebSocket test harness](../dev-tools/mock-server/README.md) for protocol testing.

## Checks

```sh
npm run test --workspace frontend
npm run lint --workspace frontend
npm run build --workspace frontend
```
