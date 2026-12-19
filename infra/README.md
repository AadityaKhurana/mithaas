# Infrastructure

The TypeScript CDK app provisions two CloudFormation stacks in the deployment region. `MithaasAssets` creates the private versioned S3 bucket for backend packages. `MithaasBackend` defines the public demo APIs, five Lambdas, three DynamoDB tables, a Cognito identity pool for guest transcription, and the CloudWatch dashboard. The deployment uses Mumbai (`ap-south-1`). The dashboard reads metrics from the planned `metric` handler.

## Build and synthesize

```sh
npm ci
npm run typecheck --workspace @mithaas/backend
npm run build
npm run synth
```

Deploy the synthesized `MithaasAssets` template first. Zip the five handler files from `backend/dist/` at the archive root. Upload the zip to the `ArtifactBucket` stack output using a content-hash key. Deploy the synthesized `MithaasBackend` template with `CAPABILITY_IAM` and set `ArtifactBucket`, `BundleKey`, and `BundleVersion` from that upload. For backend updates, upload a fresh bundle and update the stack with the new key and S3 version ID. This setup uses CloudFormation directly and requires no CDK bootstrap stack.

Set `FrontendOrigin` to the deployed browser app's origin when Amplify Hosting is available. The parameter defaults to `http://localhost:5173` for local Vite development, and controls both HTTP API CORS and the links returned by `POST /rooms`.

| Backend stack output | Frontend environment variable |
| --- | --- |
| `HttpUrl` | `VITE_HTTP_URL` |
| `WebSocketUrl` | `VITE_WS_URL` |
| `IdentityPoolId` | `VITE_IDENTITY_POOL_ID` |
| `Region` | `VITE_REGION` |

Room creation and WebSocket upgrades are public. Guests need a valid room code to connect. The identity pool issues temporary credentials using Cognito's enhanced flow. Its guest role allows only `transcribe:StartStreamTranscriptionWebSocket` in the stack's AWS region.

The [backend README](../backend/) describes the smoke test messages.
