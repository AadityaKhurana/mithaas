# Frontend

Person A owns microphone capture, the AudioWorklet, the Transcribe client, and the WebSocket client. Person B owns the React pages and caption readability.

Scaffold the React and TypeScript Vite app in this directory. The planned routes are `/` for the host, `/join/:code` for the guest, and `/screen/:code` for the shared display. Import WebSocket types from [shared/types.ts](../shared/types.ts).

Set `VITE_WS_URL`, `VITE_HTTP_URL`, `VITE_IDENTITY_POOL_ID`, and `VITE_REGION` in a local environment file when the infrastructure outputs are available.
