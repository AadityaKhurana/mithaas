# backend/src — placeholder for Person C

Add Node.js 20 TypeScript Lambda handlers here (createRoom, $connect, $disconnect, join, caption, reply, setMode, closeRoom, metric) and `lib/broadcast.ts`.

Import message types from `../../shared/types.ts`. Do not log caption text. The `metric` handler publishes to CloudWatch namespace `Mithaas` using the metric names in `shared/types.ts`.
