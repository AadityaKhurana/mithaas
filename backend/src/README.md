# Lambda handlers

The Node.js 22 handlers cover the WebSocket room lifecycle, captions and typed replies, mode switching, metric publishing, and room cleanup. See the [backend README](../README.md) for the routes and packaging steps.

Import message types from `../../shared/types.ts`. Keep caption text out of logs.
