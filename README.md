# Mithaas

Live, speaker-labelled captions for deaf and hard-of-hearing guests at a shared table. Built for AWS Winter Hacks, December 2026.

[**Open the live demo**](https://preview.d2ljfvo0oyymsp.amplifyapp.com) · [CloudWatch dashboard (team AWS access)](https://ap-south-1.console.aws.amazon.com/cloudwatch/home?region=ap-south-1#dashboards:name=Mithaas)

Conversation at a busy dinner can move faster than someone can follow, especially when several people talk at once. Mithaas uses each guest's phone as their microphone, labels the resulting captions with their name, and gives guests who cannot speak a way to reply in writing or aloud through their browser.

## Try it

1. Open the demo on a laptop, choose **Create a room**, then select **Open shared screen** for the group display. Keep the original host tab open for room controls.
2. On a phone, scan the QR code from the host tab or open its invite link. Enter a display name and accept the transcription consent.
3. Choose **Start microphone**, allow microphone access, and speak. Live partial captions become final captions on the shared screen and in the guests' conversation feeds.
4. Type a reply and choose **Send** for a quiet reply or **Speak & send** to read it aloud on the sender's device and post it to the room.
5. From the host tab, try **Push-to-talk** or choose **Close room** when finished.

When overlapping speakers outgrow the available caption columns, both views change to a responsive grid with independently scrolling speaker tiles. The shared screen also offers **Large text**.

## Architecture

```mermaid
flowchart LR
    subgraph Browsers["Browser clients"]
        Host["Host dashboard"]
        Guest["Guest phones"]
        Screen["Shared caption screen"]
    end

    Hosting["AWS Amplify Hosting<br/>React and Vite"]
    Credentials["Amazon Cognito Identity Pool<br/>Scoped guest credentials"]
    Transcribe["Amazon Transcribe Streaming"]
    HTTP["Amazon API Gateway<br/>HTTP API"]
    WS["Amazon API Gateway<br/>WebSocket API"]
    Handlers["AWS Lambda<br/>Room, caption, reply, and metric handlers"]
    State[("Amazon DynamoDB<br/>Rooms, Connections, and Turns")]
    Cleanup["AWS Lambda<br/>Room cleanup"]
    Metrics["Amazon CloudWatch<br/>Mithaas dashboard"]

    Hosting --> Host
    Hosting --> Guest
    Hosting --> Screen
    Guest -->|Request temporary credentials| Credentials
    Credentials -->|Streaming-only access| Guest
    Guest -->|Microphone audio| Transcribe
    Transcribe -->|Partial and final text| Guest
    Host -->|Create a room| HTTP
    HTTP --> Handlers
    Host <-->|Join and room controls| WS
    Guest <-->|Captions and replies| WS
    Screen <-->|Conversation and display metrics| WS
    WS <-->|Route actions and broadcast| Handlers
    Handlers <-->|Room state and saved turns| State
    Handlers -->|Numeric metrics via EMF| Metrics
    State -->|Room-closure stream event| Cleanup
    Cleanup -->|Delete room records| State
    Cleanup -->|Notify and disconnect clients| WS
```

Cognito gives guest browsers temporary credentials scoped to the Transcribe streaming WebSocket action in the deployment region. Guest phones send audio directly to Transcribe. The room backend relays text, saves final captions and typed replies for late joiners, and uses the DynamoDB Streams event to clean up after the host closes the room.

AWS CDK defines the backend and dashboard in CloudFormation. A private Amazon S3 bucket holds versioned Lambda deployment bundles. The live preview uses AWS Amplify Hosting, with backend resources in Mumbai (`ap-south-1`).

## Run from source

Use Node.js 22 and npm. From the repository root:

```sh
npm ci
npm run typecheck --workspace @mithaas/backend
npm run test --workspace frontend
npm run lint
npm run build
npm run synth
```

For a local frontend against an AWS deployment, copy [frontend/.env.example](frontend/.env.example) to `frontend/.env.local`, fill in the URLs, Cognito identity pool ID, and region from your backend outputs, then run `npm run dev --workspace frontend`. Set the backend's `FrontendOrigin` to the origin serving that frontend so CORS and invite URLs match. See the [setup guide](docs/SETUP.md) and [infrastructure deployment instructions](infra/README.md) for a fresh deployment.

| Directory | Contents |
| --- | --- |
| [`frontend/`](frontend/) | React, TypeScript, microphone capture, and browser speech synthesis |
| [`backend/`](backend/) | Room APIs, WebSocket handlers, metric publisher, and room cleanup |
| [`infra/`](infra/) | CDK stacks and CloudWatch dashboard |
| [`shared/`](shared/) | Client and server message types |
| [`docs/`](docs/) | Setup, demo, consent, and test material |

## Verification

- Hosted checks cover room creation, QR and invite links, host reconnect, microphone mode switching, caption delivery, typed replies, browser speech synthesis, responsive speaker tiles, and room closure.
- The shared screen measures first-partial and final-caption delays and counts duplicate captions. Wrong-speaker reports come from the viewer's **Wrong speaker?** button. A hosted smoke test using synthetic captions produced fresh data in all four CloudWatch widgets.
- The [real-room test plan](docs/TEST-PLAN.md) defines the three-person trial and its latency and accuracy targets. Formal trial results have yet to be recorded in the repository.

See the [demo script](docs/DEMO-SCRIPT.md) and [consent script](docs/CONSENT.md) for running the demo with guests.

## Privacy

- Guests give consent before entering the room. Audio streams directly from the guest's device to Amazon Transcribe, and Mithaas stores conversation text only.
- The host's private token authorizes mode changes and closure. Guest and shared-screen links use the room code.
- Closing a room triggers deletion of its saved captions, typed replies, and connection records. Abandoned-room records have a six-hour DynamoDB expiry.
- CloudWatch metric events contain numeric measurements and timestamps.
