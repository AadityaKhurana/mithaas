# Handoff checklist

Based on the TODOs in the code. Tick items off in PRs.

## Person C — backend and infra resources
- [x] DynamoDB tables **Rooms**, **Connections**, and **Turns** with a six-hour TTL.
- [x] Cognito guest role scoped to `transcribe:StartStreamTranscriptionWebSocket` in Mumbai.
- [x] HTTP `POST /rooms` and WebSocket `$connect`, `$disconnect`, `join`, and `caption`.
- [x] Node.js 22 build and real stack outputs for the deployed backend.
- [x] Add `reply`, host-authorized `setMode` and `closeRoom`, and stream-driven room deletion.
- [x] The `metric` handler emits CloudWatch Embedded Metric Format in the `Mithaas` namespace.
- [ ] No caption text in logs
- [ ] Align the frontend and backend response fields for `POST /rooms`.
- [ ] Pass the private `hostToken` in the host's WebSocket join and reconnect messages.
- [ ] Resolve the AWS account's Transcribe subscription error and verify a live microphone stream.

## Person A — frontend audio (`feat/frontend-setup`)
- [ ] Open a PR into `main`; replaces the stub `frontend/package.json` from PR #1 (keep `build`, `lint`, and `dist` output)
- [ ] Switch from mock mode to real Transcribe + WebSocket using the `VITE_*` variables in `frontend/.env.example`
- [ ] Emit `metric` messages (`CaptionDelayMs`, `PartialDelayMs`, `WrongSpeaker`, `DuplicateCaption`)
- [ ] Use `shared/types.ts` (now includes `metric` and `presence.left`)

## Person B — frontend UI
- [ ] Host `/`, guest `/join/:code`, screen `/screen/:code` pages
- [ ] QR code, named/coloured captions with partials firming into finals, typed replies, mode toggle, room closed state
- [ ] Wrong-speaker tap control that sends the `WrongSpeaker` metric

## Person D — remaining
- [ ] Connect Amplify Hosting, set `VITE_*` variables, and update the backend stack's `FrontendOrigin`.
- [ ] Run the tests in `docs/TEST-PLAN.md`, fill results in `README.md`
- [ ] Architecture diagram; backup demo take on 20 Dec morning
