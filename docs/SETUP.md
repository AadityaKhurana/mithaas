# Setup guide

For teammates. Only **Person D** runs `cdk bootstrap`, and only once per account/region.

## 1. Install tools
1. **Node.js 20** — install via [nvm](https://github.com/nvm-sh/nvm): `nvm install 20 && nvm use` (the repo has an `.nvmrc`).
2. **AWS CLI v2** — https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html. Check with `aws --version`.
3. **AWS CDK** — comes with the repo (`npx cdk`). To install globally: `npm install -g aws-cdk`.

## 2. Get your own AWS access
Ask Person D to create an **IAM user** for you (never share one user or commit keys). In the AWS console, create an access key for your own user.

```
aws configure
```
Enter your access key ID, secret key, region `ap-south-1`, and output `json`. Verify with `aws sts get-caller-identity`. Never paste keys into the repo, chat, or `.env` files that get committed.

## 3. Install and build
```
git clone <repo-url> && cd mithaas
npm ci
npm run build
npm run synth      # checks the CDK stack compiles, no AWS calls
```

## 4. Bootstrap (Person D, once)
```
cd infra
npx cdk bootstrap aws://<ACCOUNT_ID>/ap-south-1
```

## 5. Deploy
```
cd infra
npx cdk diff
npx cdk deploy
```
Note the **Outputs**: `WebSocketUrl`, `HttpUrl`, `IdentityPoolId`, `Region`.

## 6. Connect the frontend (Amplify Hosting)
1. In the Amplify console, create an app from the GitHub repo; it picks up `amplify.yml` at the repo root.
2. App settings → Environment variables, add:

| CDK output | Amplify variable |
| --- | --- |
| WebSocketUrl | `VITE_WS_URL` |
| HttpUrl | `VITE_HTTP_URL` |
| IdentityPoolId | `VITE_IDENTITY_POOL_ID` |
| Region | `VITE_REGION` |

3. Redeploy the Amplify app.

For local development, copy `frontend/.env.example` to `frontend/.env.local` and fill in the same values. `.env*` files are git-ignored.

## Tear down
After the event, Person D runs `cd infra && npx cdk destroy`.

## For teammates
1. Sign in to the AWS console with the **IAM user** Person D sent you. Never use root credentials or root access keys.
2. In the console, create an access key for your own user, then run `aws configure` with your own key, region `ap-south-1`, output `json`. Never commit keys or `.env` files.
3. Wait until PR #1 is merged, then `git checkout main && git pull`. Create your own branch from `main` (e.g. `person-c/backend`); never commit to `main`.
4. Install and check: `npm ci && npm run build`.
5. Deploy infrastructure changes (bootstrap is already done):
   ```
   cd infra
   npx cdk diff
   npx cdk deploy
   ```
6. Copy the printed outputs to Person D for the Amplify environment variables.
