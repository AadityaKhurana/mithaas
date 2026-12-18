import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import { MithaasDashboard } from "./mithaas-dashboard";

export class MithaasStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    cdk.Tags.of(this).add("Project", "Mithaas");

    // ------------------------------------------------------------------
    // TODO (Person C): DynamoDB tables — Rooms, Connections, Turns.
    //   All three must have a `ttl` attribute enabled (timeToLiveAttribute: "ttl").
    //   Rooms deleted on closeRoom + 6-hour TTL safety net.
    // TODO (Person C): Cognito Identity Pool (unauthenticated identities) with an IAM role
    //   allowing only transcribe:StartStreamTranscriptionWebSocket.
    // TODO (Person C): HTTP API (POST /rooms -> createRoom Lambda).
    // TODO (Person C): WebSocket API ($connect, $disconnect, join, caption, reply,
    //   setMode, closeRoom, metric) and Lambda handlers from ../backend/src.
    //   Grant cloudwatch:PutMetricData (namespace "Mithaas") to the metric handler.
    // ------------------------------------------------------------------

    // Person D: observability
    new MithaasDashboard(this, "MithaasDashboard");

    // Outputs — replace the placeholder values with real ones once Person C wires the resources.
    new cdk.CfnOutput(this, "WebSocketUrl", { value: "TODO-person-c-websocket-url" });
    new cdk.CfnOutput(this, "HttpUrl", { value: "TODO-person-c-http-url" });
    new cdk.CfnOutput(this, "IdentityPoolId", { value: "TODO-person-c-identity-pool-id" });
    new cdk.CfnOutput(this, "Region", { value: this.region });
  }
}
