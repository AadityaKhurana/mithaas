import { App, BootstraplessSynthesizer, CfnOutput, Duration, Stack } from "aws-cdk-lib";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { MithaasStack } from "../lib/mithaas-stack";

const app = new App({ analyticsReporting: false });
const assets = new Stack(app, "MithaasAssets", {
  synthesizer: new BootstraplessSynthesizer(),
});
const bucket = new Bucket(assets, "Artifacts", {
  blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
  encryption: BucketEncryption.S3_MANAGED,
  enforceSSL: true,
  versioned: true,
  lifecycleRules: [{ abortIncompleteMultipartUploadAfter: Duration.days(7) }],
});
new CfnOutput(assets, "ArtifactBucket", { value: bucket.bucketName });

new MithaasStack(app, "MithaasBackend", {
  synthesizer: new BootstraplessSynthesizer(),
});
