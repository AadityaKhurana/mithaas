# Frontend

Person A owns microphone capture, the AudioWorklet, the Transcribe client, and the WebSocket client. Person B owns the React pages and caption readability.

Scaffold the React and TypeScript Vite app in this directory. The planned routes are `/` for the host, `/join/:code` for the guest, and `/screen/:code` for the shared display. Import WebSocket types from [shared/types.ts](../shared/types.ts).

Set `VITE_WS_URL`, `VITE_HTTP_URL`, `VITE_IDENTITY_POOL_ID`, and `VITE_REGION` in a local environment file when the infrastructure outputs are available.

## Testing on a real phone (HTTPS required)

Phone browsers only allow the microphone on HTTPS (or localhost), and `npm run dev -- --host` serves plain HTTP. Options:

1. **Amplify preview (easiest, real certificate):** push a branch, enable branch/PR previews in Amplify Hosting, open the preview URL on the phone, and append `?debug=1`.
2. **Vite with a self-signed cert:** `npm i -D @vitejs/plugin-basic-ssl`, add `basicSsl()` to `plugins` in `vite.config.ts` (don't commit that change unless the team agrees), run `npm run dev -- --host`, and open `https://<laptop-ip>:5173/?debug=1` on the phone. Accept the certificate warning. iOS Safari may require installing the cert profile for AudioWorklet/mic to work; if it doesn't, use option 1.

Add `?debug=1&code=ROOM1` to any page to show the debug panel (mic level, connection state, mode, last partial/final caption). The panel uses the same `useRoomSocket` and `useTranscribe` hooks that the real pages should use.
