#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { MithaasStack } from "../lib/mithaas-stack";

const app = new cdk.App();

new MithaasStack(app, "MithaasStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? process.env.AWS_REGION ?? "ap-south-1",
  },
});

cdk.Tags.of(app).add("Project", "Mithaas");
