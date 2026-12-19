# Mithaas

Live, named captions so deaf and hard-of-hearing guests can follow a festive dinner. Built for AWS Winter Hacks (17–20 Dec 2026).

## The problem
At a busy table, conversation moves fast and lip-reading or a single transcript can't tell you *who* said *what*. Mithaas puts a shared caption feed on a screen, labelled by speaker, and lets guests type replies.

## How it works
1. The host creates a room and a QR code appears on the shared screen.
2. Guests scan it, pick a display name, and their phone streams microphone audio straight to **Amazon Transcribe** using temporary Cognito credentials.
3. Each phone sends its named captions over an **API Gateway WebSocket**; Lambda relays them to every connection in the room.
4. The shared screen shows who said what. Guests can also type replies.
5. The host can switch between *open* and *push-to-talk* modes, and closes the room when done.

## AWS services
| Service | Use |
| --- | --- |
| Amazon Transcribe Streaming | Speech-to-text from each phone |
| Amazon Cognito Identity Pool | Temporary, scoped credentials for the browser |
| API Gateway WebSocket + HTTP | Real-time caption relay; room creation |
| AWS Lambda | WebSocket and HTTP handlers |
| Amazon DynamoDB (with TTL) | Rooms, connections, recent turns |
| Amazon CloudWatch | Latency and accuracy metrics dashboard |
| AWS Amplify Hosting | Frontend hosting |
| AWS CDK | Infrastructure as code |
| AWS IAM | Least-privilege roles |

## Repo layout
```
frontend/   React + Vite + TypeScript (host, guest, screen pages)
backend/    Lambda handlers (src/)
infra/      AWS CDK app (MithaasStack, MithaasDashboard)
shared/     types.ts — WebSocket message contract
docs/       setup, test plan, consent, demo script
amplify.yml Amplify Hosting build spec
```

## Docs
- [Setup](docs/SETUP.md)
- [Test plan](docs/TEST-PLAN.md)
- [Consent script](docs/CONSENT.md)
- [Demo script](docs/DEMO-SCRIPT.md)

## Development
```
npm ci
npm run build
npm run synth
```
Coordinate changes to [shared/types.ts](shared/types.ts) with the frontend and backend owners.

## Test results
See the [test plan](docs/TEST-PLAN.md) for targets and method.

| Mode | Median caption delay | Wrong-speaker taps | Duplicates | Could you tell who spoke? | Could you reply in time? |
| --- | --- | --- | --- | --- | --- |
| Open | | | | | |
| Push-to-talk | | | | | |

## Privacy
- **No audio is stored.** Audio goes from the phone to Transcribe only.
- **No caption text in logs.** Backend logs never contain what was said.
- Closing a room deletes its saved captions, typed replies, and connection records. DynamoDB TTL expires records after six hours if the host leaves a room open.
