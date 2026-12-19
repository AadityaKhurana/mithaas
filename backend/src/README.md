# Lambda handlers

The Node.js 22 handlers cover room creation, WebSocket connection and disconnection, joining, and caption relay. See the [backend README](../README.md) for the deployed routes and packaging steps.

Import message types from `../../shared/types.ts`. Keep caption text out of logs. When adding the `metric` handler, publish to CloudWatch namespace `Mithaas` using the metric names in `shared/types.ts`.
