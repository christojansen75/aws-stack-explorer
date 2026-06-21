# 03 · Batch (containerised, off the request path)

Goal: run a heavier job in a container, triggered from the app but not blocking
the user. This is the pattern for anything too slow for a 30-second Lambda.

### 1. Find a VPC subnet + security group

Fargate Batch needs somewhere to run. The simplest source is your account's
**default VPC**:

```bash
# default VPC id
aws ec2 describe-vpcs --filters Name=isDefault,Values=true \
  --query 'Vpcs[0].VpcId' --output text

# subnets in that VPC
aws ec2 describe-subnets --filters Name=vpc-id,Values=<VPC_ID> \
  --query 'Subnets[].SubnetId' --output text

# default security group
aws ec2 describe-security-groups --filters Name=vpc-id,Values=<VPC_ID> \
  Name=group-name,Values=default --query 'SecurityGroups[0].GroupId' --output text
```

### 2. Build and push the image to ECR

```bash
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGION=$(aws configure get region)
REPO=aws-stack-explorer-batch

aws ecr create-repository --repository-name $REPO 2>/dev/null || true
aws ecr get-login-password | docker login --username AWS \
  --password-stdin $ACCOUNT.dkr.ecr.$REGION.amazonaws.com

cd ../backend/batch
docker build -t $REPO .
docker tag $REPO:latest $ACCOUNT.dkr.ecr.$REGION.amazonaws.com/$REPO:latest
docker push $ACCOUNT.dkr.ecr.$REGION.amazonaws.com/$REPO:latest
```

Note the full image URI it printed — you need it next.

### 3. Redeploy the stack with Batch enabled

Edit `infrastructure/template.yaml`: set the Batch job definition's
`Image:` to the ECR URI from step 2 (replace `PLACEHOLDER_ECR_IMAGE_URI`).
Then redeploy, passing the subnets and security group:

```bash
cd ../../infrastructure
sam build
sam deploy \
  --parameter-overrides \
    "BatchSubnetIds=<subnet-aaa>,<subnet-bbb>" \
    "BatchSecurityGroupId=<sg-xxxx>"
```

Supplying subnets flips the `EnableBatch` condition, so the compute environment,
queue, and job definition now get created, and the `query_athena` Lambda receives
the queue/definition names as env vars.

### 4. Trigger it from the app

Upload a CSV in panel 02, then click **Run Batch job**. Under the hood:

```
Angular ──POST /query {action:run_batch, objectKey}──▶ Lambda ──submit_job──▶ Batch queue
                                                                                  │
                                                              Fargate task runs process_job.py
                                                                                  │
                                                  reads S3 raw CSV ──▶ writes summary JSON to curated
```

Check the result:

```bash
aws s3 ls s3://<CuratedBucketName>/batch-summaries/
```

### When to reach for Batch vs Lambda vs Glue
- **Lambda** — short, event-driven, < a few minutes. The API request path.
- **Batch** — arbitrary containers, minutes to hours, your own code/deps.
- **Glue** — specifically Spark-based ETL over large datasets with the catalog.
