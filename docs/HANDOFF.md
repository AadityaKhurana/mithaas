# Mithaas — Person A Handoff

## Details others must provide

When real AWS infrastructure is deployed, replace the `MOCK_` placeholders in `frontend/.env.local` (for local testing) and in AWS Amplify Hosting environment variables (for deployed builds).

| Variable | Current placeholder | What it is | Provided by |
| --- | --- | --- | --- |
| `VITE_WS_URL` | `MOCK_wss://REPLACE_ME` | API Gateway WebSocket API base URL (client appends `?code=XXXXXX`) | Person D (with Person C) from `cdk deploy` output |
| `VITE_HTTP_URL` | `MOCK_https://REPLACE_ME` | API Gateway HTTP API base URL serving `POST /rooms` | Person D (with Person C) from `cdk deploy` output |
| `VITE_IDENTITY_POOL_ID` | `MOCK_REGION:REPLACE_ME` | Cognito Identity Pool ID allowing unauthenticated `transcribe:StartStreamTranscriptionWebSocket` only | Person D (with Person C) from `cdk deploy` output |
| `VITE_REGION` | `MOCK_REGION` | AWS region with Amazon Transcribe Streaming (e.g. `ap-south-1` or `us-east-1`) | Person D |
| `VITE_DEV_AWS_ACCESS_KEY_ID` | `MOCK_DEV_KEY_ID` | *(Optional, local dev only)* IAM dev key for testing Transcribe before Cognito exists | Yourself in `.env.local` only — never commit |
| `VITE_DEV_AWS_SECRET_ACCESS_KEY` | `MOCK_DEV_SECRET_KEY` | *(Optional, local dev only)* IAM dev secret for testing Transcribe before Cognito exists | Yourself in `.env.local` only — never commit |

## Notes on `shared/types.ts`

- The mock server handles `metric` and `ping` actions locally without modifying `shared/types.ts`.
- Coordinate adding `metric` (already listed in `backend/README.md`) and `ping` (for the 5-minute API Gateway keep-alive) to `shared/types.ts` with Persons B and C.

## Current repo status

As of 2026-12-18, `AadityaKhurana/mithaas` (`main`) has no deployed backend/infra URLs yet — `backend/` and `infra/` contain only `README.md` placeholders. Until those outputs are available, `frontend/src/config.ts` automatically falls back to mock mode for missing services.
