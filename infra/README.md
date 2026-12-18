# Infrastructure

CDK app (TypeScript). `lib/mithaas-stack.ts` holds `MithaasStack`; `lib/mithaas-dashboard.ts` is the CloudWatch dashboard (Person D). Person C fills the marked TODO sections in the stack.

Region comes from `CDK_DEFAULT_REGION` / `AWS_REGION`, defaulting to `ap-south-1`.

```
npm run synth      # from repo root
```
