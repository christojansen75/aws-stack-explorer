# 00 · Prerequisites & one-time setup

## What you need installed

- **AWS account** with the free tier still active.
- **AWS CLI v2** — `aws --version`. Configure it with `aws configure`
  (set your region, e.g. `af-south-1` for Cape Town or `eu-west-1`).
- **AWS SAM CLI** — `sam --version`. This deploys the whole AWS side from
  `infrastructure/template.yaml`.
- **Node.js 18+** and **npm** — for the Angular frontend.
- **Docker** — only needed for the Batch step (building the container image).
- **Python 3.12** — handy for testing the Lambda code locally.

## IAM — the part people get stuck on

Your CLI user needs permission to create the resources in the template
(S3, Lambda, API Gateway, Athena, Glue, Batch, IAM roles). While **learning**,
the simplest path is an admin-capable user; for anything real, scope it down.

The Lambda/Glue/Batch roles themselves are created *by the template* with
least-privilege policies — you don't wire those by hand. That's the payoff of
infrastructure-as-code: the permissions are version-controlled and repeatable.

## Deploy the AWS side

```bash
cd infrastructure
sam build
sam deploy --guided        # first time: answer the prompts, save to samconfig.toml
```

When prompted for `BatchSubnetIds` and `BatchSecurityGroupId`, you can leave
them empty for now — Batch only gets created once you supply them (step 3).

After deploy, note the **Outputs**:

```
ApiBaseUrl         -> goes into frontend/src/environments/environment.ts
RawBucketName      -> where you upload CSVs
CuratedBucketName  -> Athena results + Glue output land here
GlueDatabaseName   -> the catalog database
```

## Wire up the frontend

```bash
cd ../frontend
npm install
# edit src/environments/environment.ts -> paste the ApiBaseUrl
npm start          # http://localhost:4200
```

## Tear it down when you're done (avoid surprise charges)

S3 buckets must be emptied before the stack will delete:

```bash
aws s3 rm s3://<RawBucketName> --recursive
aws s3 rm s3://<CuratedBucketName> --recursive
sam delete
```

> Tip: do steps 1 → 2 → 3 in order. Each guide assumes the previous one worked.
