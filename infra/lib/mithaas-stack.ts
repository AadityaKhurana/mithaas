import { Aws, CfnOutput, CfnParameter, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import {
  CfnStage,
  CorsHttpMethod,
  HttpApi,
  HttpMethod,
  WebSocketApi,
  WebSocketStage,
} from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration, WebSocketLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { CfnIdentityPool, CfnIdentityPoolRoleAttachment } from "aws-cdk-lib/aws-cognito";
import { AttributeType, BillingMode, ProjectionType, StreamViewType, Table } from "aws-cdk-lib/aws-dynamodb";
import { FederatedPrincipal, PolicyDocument, PolicyStatement, Role } from "aws-cdk-lib/aws-iam";
import { Code, FilterCriteria, FilterRule, Function, Runtime, StartingPosition } from "aws-cdk-lib/aws-lambda";
import { DynamoEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { Bucket } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { MithaasDashboard } from "./mithaas-dashboard";

export class MithaasStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const bucketName = new CfnParameter(this, "ArtifactBucket", { type: "String" });
    const bundleKey = new CfnParameter(this, "BundleKey", { type: "String" });
    const bundleVersion = new CfnParameter(this, "BundleVersion", { type: "String" });
    const frontendOrigin = new CfnParameter(this, "FrontendOrigin", {
      type: "String",
      default: "http://localhost:5173",
      allowedPattern: "https?://[^/?#]+",
    });
    const artifactBucket = Bucket.fromBucketName(this, "ImportedArtifacts", bucketName.valueAsString);
    const table = (name: string, sortKey?: string, stream?: StreamViewType) => new Table(this, name, {
      partitionKey: { name: "roomId", type: AttributeType.STRING },
      sortKey: sortKey ? { name: sortKey, type: AttributeType.STRING } : undefined,
      billingMode: BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
      stream,
    });
    const rooms = table("Rooms", undefined, StreamViewType.NEW_IMAGE);
    const connections = table("Connections", "connectionId");
    const turns = table("Turns", "turnKey");
    const connectionIndex = "byConnectionId";
    connections.addGlobalSecondaryIndex({
      indexName: connectionIndex,
      partitionKey: { name: "connectionId", type: AttributeType.STRING },
      projectionType: ProjectionType.KEYS_ONLY,
    });
    const roomEnv = { ROOMS_TABLE: rooms.tableName };
    const connectionEnv = { CONNECTIONS_TABLE: connections.tableName };
    const lookupEnv = { ...connectionEnv, CONNECTION_ID_INDEX: connectionIndex };
    const relayEnv = { ...roomEnv, ...lookupEnv, TURNS_TABLE: turns.tableName };
    const lambda = (name: string, environment: Record<string, string>, timeout = Duration.seconds(10)) => new Function(this, name, {
      runtime: Runtime.NODEJS_22_X,
      handler: `${name}.handler`,
      code: Code.fromBucketV2(artifactBucket, bundleKey.valueAsString, {
        objectVersion: bundleVersion.valueAsString,
      }),
      environment,
      timeout,
      logGroup: new LogGroup(this, `${name}Logs`, {
        retention: RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    const createRoom = lambda("createRoom", { ...roomEnv, FRONTEND_URL: frontendOrigin.valueAsString });
    const connect = lambda("connect", { ...roomEnv, ...connectionEnv });
    const disconnect = lambda("disconnect", lookupEnv);
    const join = lambda("join", relayEnv);
    const caption = lambda("caption", relayEnv);
    const metric = lambda("metric", { ...roomEnv, ...lookupEnv });
    const reply = lambda("reply", relayEnv);
    const setMode = lambda("setMode", { ...roomEnv, ...lookupEnv });
    const closeRoom = lambda("closeRoom", { ...roomEnv, ...lookupEnv });

    const http = new HttpApi(this, "Http", {
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: [frontendOrigin.valueAsString],
        allowMethods: [CorsHttpMethod.POST],
        allowHeaders: ["content-type"],
      },
    });
    http.addRoutes({
      path: "/rooms",
      methods: [HttpMethod.POST],
      integration: new HttpLambdaIntegration("CreateRoomIntegration", createRoom),
    });
    new CfnStage(this, "HttpStage", {
      apiId: http.apiId,
      stageName: "$default",
      autoDeploy: true,
      defaultRouteSettings: { throttlingRateLimit: 5, throttlingBurstLimit: 10 },
    });

    const webSocket = new WebSocketApi(this, "WebSocket", {
      routeSelectionExpression: "$request.body.action",
      connectRouteOptions: { integration: new WebSocketLambdaIntegration("ConnectIntegration", connect) },
      disconnectRouteOptions: { integration: new WebSocketLambdaIntegration("DisconnectIntegration", disconnect) },
    });
    webSocket.addRoute("join", { integration: new WebSocketLambdaIntegration("JoinIntegration", join) });
    webSocket.addRoute("caption", { integration: new WebSocketLambdaIntegration("CaptionIntegration", caption) });
    webSocket.addRoute("metric", { integration: new WebSocketLambdaIntegration("MetricIntegration", metric) });
    webSocket.addRoute("reply", { integration: new WebSocketLambdaIntegration("ReplyIntegration", reply) });
    webSocket.addRoute("setMode", { integration: new WebSocketLambdaIntegration("SetModeIntegration", setMode) });
    webSocket.addRoute("closeRoom", { integration: new WebSocketLambdaIntegration("CloseRoomIntegration", closeRoom) });
    const stage = new WebSocketStage(this, "WebSocketStage", {
      webSocketApi: webSocket,
      stageName: "live",
      autoDeploy: true,
      throttle: { rateLimit: 50, burstLimit: 100 },
    });
    const purgeRoom = lambda("purgeRoom", {
      ...roomEnv,
      ...connectionEnv,
      TURNS_TABLE: turns.tableName,
      WS_MANAGEMENT_URL: stage.callbackUrl,
    }, Duration.seconds(60));
    purgeRoom.addEventSource(new DynamoEventSource(rooms, {
      startingPosition: StartingPosition.TRIM_HORIZON,
      batchSize: 1,
      filters: [FilterCriteria.filter({
        dynamodb: { NewImage: { status: { S: FilterRule.isEqual("closed") } } },
      })],
    }));

    rooms.grant(createRoom, "dynamodb:PutItem");
    rooms.grant(connect, "dynamodb:GetItem", "dynamodb:ConditionCheckItem");
    connections.grant(connect, "dynamodb:PutItem");
    for (const handler of [join, caption, disconnect, metric, reply, setMode, closeRoom]) {
      connections.grant(handler, "dynamodb:GetItem");
      handler.addToRolePolicy(new PolicyStatement({
        actions: ["dynamodb:Query"],
        resources: [`${connections.tableArn}/index/${connectionIndex}`],
      }));
    }
    connections.grant(disconnect, "dynamodb:DeleteItem");
    for (const handler of [join, caption]) {
      rooms.grant(handler, "dynamodb:GetItem", "dynamodb:ConditionCheckItem");
    }
    for (const handler of [join, caption, reply, setMode]) {
      connections.grant(handler, "dynamodb:Query", "dynamodb:DeleteItem");
      handler.addToRolePolicy(new PolicyStatement({
        actions: ["execute-api:ManageConnections"],
        resources: [this.formatArn({
          service: "execute-api",
          resource: webSocket.apiId,
          resourceName: `${stage.stageName}/POST/@connections/*`,
        })],
      }));
    }
    connections.grant(join, "dynamodb:UpdateItem");
    rooms.grant(metric, "dynamodb:GetItem");
    rooms.grant(reply, "dynamodb:ConditionCheckItem");
    rooms.grant(setMode, "dynamodb:UpdateItem");
    rooms.grant(closeRoom, "dynamodb:UpdateItem");
    rooms.grant(purgeRoom, "dynamodb:DeleteItem");
    connections.grant(purgeRoom, "dynamodb:Query", "dynamodb:DeleteItem");
    turns.grant(join, "dynamodb:Query");
    turns.grant(caption, "dynamodb:PutItem");
    turns.grant(reply, "dynamodb:PutItem");
    turns.grant(purgeRoom, "dynamodb:Query", "dynamodb:DeleteItem");
    purgeRoom.addToRolePolicy(new PolicyStatement({
      actions: ["execute-api:ManageConnections"],
      resources: ["POST", "DELETE"].map((method) => this.formatArn({
        service: "execute-api",
        resource: webSocket.apiId,
        resourceName: `${stage.stageName}/${method}/@connections/*`,
      })),
    }));

    const identityPool = new CfnIdentityPool(this, "GuestIdentityPool", {
      allowUnauthenticatedIdentities: true,
      allowClassicFlow: false,
    });
    const guestRole = new Role(this, "GuestTranscribeRole", {
      assumedBy: new FederatedPrincipal("cognito-identity.amazonaws.com", {
        StringEquals: { "cognito-identity.amazonaws.com:aud": identityPool.ref },
        "ForAnyValue:StringEquals": { "cognito-identity.amazonaws.com:amr": "unauthenticated" },
      }, "sts:AssumeRoleWithWebIdentity"),
      inlinePolicies: {
        TranscribeStreaming: new PolicyDocument({
          statements: [new PolicyStatement({
            actions: ["transcribe:StartStreamTranscriptionWebSocket"],
            resources: ["*"],
            conditions: { StringEquals: { "aws:RequestedRegion": Aws.REGION } },
          })],
        }),
      },
    });
    new CfnIdentityPoolRoleAttachment(this, "GuestIdentityRoleAttachment", {
      identityPoolId: identityPool.ref,
      roles: { unauthenticated: guestRole.roleArn },
    });

    new MithaasDashboard(this, "MithaasDashboard");

    new CfnOutput(this, "HttpUrl", { value: http.apiEndpoint });
    new CfnOutput(this, "WebSocketUrl", { value: stage.url });
    new CfnOutput(this, "IdentityPoolId", { value: identityPool.ref });
    new CfnOutput(this, "Region", { value: Aws.REGION });
  }
}
