# Handoff checklist

Based on the TODOs in the code. Tick items off in PRs.

## Person C — backend and infra resources
- [ ] DynamoDB tables **Rooms**, **Connections**, **Turns**, each with `timeToLiveAttribute: "ttl"` (6-hour TTL, plus delete on closeRoom) — `infra/lib/mithaas-stack.ts`
- [ ] Cognito Identity Pool (unauthenticated) whose role allows only `transcribe:StartStreamTranscriptionWebSocket`
- [ ] HTTP API: `POST /rooms` → `createRoom` Lambda
- [ ] WebSocket API: `$connect`, `$disconnect`, `join`, `caption`, `reply`, `setMode`, `closeRoom`, `metric`
- [ ] Lambda handlers in `backend/src/` (Node.js 20, TypeScript), plus `lib/broadcast.ts`; real `backend/package.json` build script
- [ ] `metric` handler publishes to CloudWatch namespace `Mithaas` (`cloudwatch:PutMetricData`); names from `shared/types.ts`
- [ ] No caption text in logs
- [ ] Replace placeholder `WebSocketUrl`, `HttpUrl`, `IdentityPoolId` CfnOutputs with real values
- [ ] Deploy, send outputs to Person D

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
- [ ] Connect Amplify Hosting, set `VITE_*` variables
- [ ] Run the tests in `docs/TEST-PLAN.md`, fill results in `README.md`
- [ ] Architecture diagram; backup demo take on 20 Dec morning
