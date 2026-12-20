# Infrastructure

The TypeScript CDK app provisions two CloudFormation stacks in the deployment region. `MithaasAssets` creates the private versioned S3 bucket for backend packages. `MithaasBackend` defines the public demo APIs, ten Lambdas, three DynamoDB tables, a Cognito identity pool for guest transcription, and the CloudWatch dashboard. The deployment uses Mumbai (`ap-south-1`). The dashboard reads metrics published by the `metric` handler.

## Build and synthesize

```sh
npm ci
npm run typecheck --workspace @mithaas/backend
npm run build
npm run synth
```

1. Deploy the synthesized `MithaasAssets` template from `infra/cdk.out/`.
2. Zip the files from `backend/dist/` at the archive root. Upload the zip to the bucket named by the `ArtifactBucket` stack output, using a content-hash key.
3. Deploy `MithaasBackend` from `infra/cdk.out/` with `CAPABILITY_IAM`. Pass the bucket, object key, and S3 version ID as `ArtifactBucket`, `BundleKey`, and `BundleVersion`.
4. For backend updates, upload a fresh bundle and update the stack with its new key and version ID.

## Connect the frontend

Set `FrontendOrigin` to your app's HTTPS origin. It controls HTTP API CORS and the invite links returned by `POST /rooms`. For a local development stack, the default is `http://localhost:5173`.

| Backend stack output | Frontend environment variable |
| --- | --- |
| `HttpUrl` | `VITE_HTTP_URL` |
| `WebSocketUrl` | `VITE_WS_URL` |
| `IdentityPoolId` | `VITE_IDENTITY_POOL_ID` |
| `Region` | `VITE_REGION` |

For a Git-connected Amplify app, use `frontend` as the monorepo app root and set these variables before building with [`amplify.yml`](../amplify.yml). For a manual deployment like the submission preview, set the same variables when building and upload the contents of `frontend/dist/`. Configure the SPA rewrite to serve `index.html` for direct visits to `/join/:code` and `/screen/:code`.

Room creation and WebSocket upgrades are public. Guests need a valid room code to connect. The identity pool issues temporary credentials using Cognito's enhanced flow. Its guest role allows only `transcribe:StartStreamTranscriptionWebSocket` in the stack's AWS region.

The [backend README](../backend/) describes the smoke test messages.
