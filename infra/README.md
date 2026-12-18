# Infrastructure

Person D works with Person C to add the TypeScript CDK app here, with the stack in `lib/mithaas-stack.ts`.

The stack will wire the HTTP and WebSocket APIs to the Lambda handlers in [backend/](../backend/), provision DynamoDB and Cognito, and expose the WebSocket URL, HTTP URL, and identity pool ID for the frontend. Coordinate those outputs with the frontend team for Amplify Hosting.
