# Setup guide

## Install and build

Use Node.js 22. From the repo root, run:

```sh
nvm install
nvm use
npm ci
npm run typecheck --workspace @mithaas/backend
npm run build
npm run synth
```

## Deploy

Ask Person D for access through the team's AWS sign-in. Use your own AWS profile and verify the account before updating resources in Mumbai (`ap-south-1`).

Follow the [infrastructure handoff](../infra/README.md) to package the Lambda bundle and update the existing `MithaasBackend` CloudFormation stack.

## Connect the frontend

1. In Amplify Hosting, connect the GitHub branch containing the integrated frontend. Set the monorepo app root to `frontend`. Amplify reads `amplify.yml` from the repo root.
2. Copy the backend stack outputs to the Amplify environment variables below.
3. Set the backend stack's `FrontendOrigin` parameter to the hosted HTTPS origin so room links and CORS use that domain.
4. Configure Amplify's SPA rewrite to serve `index.html` for frontend routes, including direct visits to `/join/:code` and `/screen/:code`, then redeploy.

| CDK output | Amplify variable |
| --- | --- |
| WebSocketUrl | `VITE_WS_URL` |
| HttpUrl | `VITE_HTTP_URL` |
| IdentityPoolId | `VITE_IDENTITY_POOL_ID` |
| Region | `VITE_REGION` |

For local development, copy `frontend/.env.example` to `frontend/.env.local` and fill in the same values.
