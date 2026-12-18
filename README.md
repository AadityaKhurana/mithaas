# Mithaas

Mithaas gives deaf and hard-of-hearing guests a shared live caption feed at a dinner table. Guests scan a QR code, choose a display name, and can speak or type a reply. The shared screen labels captions and replies by speaker.

## Where to contribute

| Folder | Owners | Work |
| --- | --- | --- |
| [frontend/](frontend/) | Persons A and B | React app, microphone and Transcribe streaming, WebSocket client, and the host, guest, and screen pages |
| [backend/](backend/) | Person C | TypeScript Lambda handlers for room management and real-time text relay |
| [infra/](infra/) | Person D with Person C | AWS CDK stack and deployment setup |
| [shared/](shared/) | Frontend and backend contributors | Shared TypeScript message contract |

Create a branch from `main`, add your work in the appropriate folder, and open a pull request. Coordinate changes to [shared/types.ts](shared/types.ts) with both the frontend and backend before merging.

## Data flow

Guest browsers stream microphone audio directly to Amazon Transcribe using temporary Cognito credentials. The WebSocket API relays captions and typed replies through Lambda. DynamoDB holds room state, connections, and recent final turns. The design keeps audio out of storage and clears room text when the host closes the room.
