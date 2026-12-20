# Mithaas

Live, speaker-labelled captions for deaf and hard-of-hearing guests at a shared table. Built for AWS Winter Hacks, December 2026.

[**Open the live demo**](https://preview.d2ljfvo0oyymsp.amplifyapp.com) · [CloudWatch dashboard (team AWS access)](https://ap-south-1.console.aws.amazon.com/cloudwatch/home?region=ap-south-1#dashboards:name=Mithaas)

## What Mithaas does

At a busy dinner, overlapping voices and rapid changes of speaker can make it hard for deaf and hard-of-hearing guests to follow the conversation or find a moment to reply. Mithaas gives the table a shared, live transcript so guests can see who said what and take part.

The host creates a room and shares a QR code. Each guest joins from their phone, chooses a display name, and can use that phone as their microphone. Captions appear under that name on a shared display and in each guest's own conversation feed. When overlapping speakers outgrow the available caption columns, both views switch to a responsive grid with an independently scrolling tile for each active speaker. The shared display also offers **Large text**.

Guests who prefer to type or cannot speak can reply directly from their phones. **Send** posts the reply to the conversation, and **Speak & send** also reads it aloud from the sender's device. The host can switch the room to push-to-talk and close it at the end of the conversation.

## Try it

1. Open the demo on a laptop, choose **Create a room**, then select **Open shared screen** for the group display. Keep the original host tab open for room controls.
2. On a phone, scan the QR code from the host tab or open its invite link. Enter a display name and accept the transcription consent.
3. Choose **Start microphone**, allow microphone access, and speak. Live partial captions become final captions on the shared screen and in the guests' conversation feeds.
4. Type a reply and choose **Send** for a quiet reply or **Speak & send** to read it aloud on the sender's device and post it to the room.
5. From the host tab, try **Push-to-talk** or choose **Close room** when finished.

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

See the [frontend setup](frontend/README.md) to run the app against your AWS deployment and the [infrastructure guide](infra/README.md) to provision the backend and connect Amplify Hosting.

| Directory                                           | Contents                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------- |
| [`frontend/`](frontend/)                           | React, TypeScript, microphone capture, and browser speech synthesis |
| [`backend/`](backend/)                             | Room APIs, WebSocket handlers, metric publisher, and room cleanup   |
| [`infra/`](infra/)                                 | CDK stacks and CloudWatch dashboard                                 |
| [`shared/`](shared/)                               | Client and server message types                                     |
| [`dev-tools/mock-server/`](dev-tools/mock-server/) | Local WebSocket test harness                                        |

## Privacy

- Guests give consent before entering the room. Audio streams directly from the guest's device to Amazon Transcribe, and Mithaas stores conversation text only.
- The host's private token authorizes mode changes and closure. Guest and shared-screen links use the room code.
- Closing a room triggers deletion of its saved captions, typed replies, and connection records. Abandoned-room records have a six-hour DynamoDB expiry.
- CloudWatch metric events contain numeric measurements and timestamps.
