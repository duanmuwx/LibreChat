# AWS Lambda Code Execution - Deployment Guide

This guide walks you through deploying the AWS Lambda-based code execution backend for LibreChat.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Architecture Overview](#architecture-overview)
3. [Deployment Steps](#deployment-steps)
4. [Configuration](#configuration)
5. [Testing](#testing)
6. [Monitoring](#monitoring)
7. [Troubleshooting](#troubleshooting)
8. [Cost Estimation](#cost-estimation)

## Prerequisites

### Required Tools

- **AWS CLI** (v2.x or later)
  ```bash
  aws --version
  ```
  Install: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html

- **Docker** (v20.x or later)
  ```bash
  docker --version
  ```
  Install: https://docs.docker.com/get-docker/

- **jq** (for JSON parsing in scripts)
  ```bash
  jq --version
  ```
  Install: `sudo apt-get install jq` (Ubuntu) or `brew install jq` (macOS)

### AWS Account Setup

1. **AWS Account**: You need an AWS account with appropriate permissions

2. **IAM Permissions**: Your AWS user/role needs the following permissions:
   - CloudFormation: Full access
   - Lambda: Full access
   - S3: Full access
   - ECR: Full access
   - IAM: Create/manage roles and policies
   - CloudWatch: Create/manage log groups and alarms

3. **Configure AWS CLI**:
   ```bash
   aws configure
   ```
   Enter your:
   - AWS Access Key ID
   - AWS Secret Access Key
   - Default region (e.g., `us-east-1`)
   - Default output format (e.g., `json`)

4. **Verify AWS Configuration**:
   ```bash
   aws sts get-caller-identity
   ```
   This should display your AWS account ID and user ARN.

## Architecture Overview

The deployment creates the following AWS resources:

```
┌─────────────────────────────────────────────────────────┐
│                     LibreChat Server                     │
│                                                          │
│  ┌────────────────┐         ┌──────────────────┐       │
│  │  Orchestrator  │────────▶│  Lambda Adapter  │       │
│  └────────────────┘         └──────────────────┘       │
└─────────────────────────────────────┬───────────────────┘
                                      │
                    ┌─────────────────┴─────────────────┐
                    │                                   │
                    ▼                                   ▼
         ┌──────────────────┐              ┌──────────────────┐
         │   AWS Lambda     │              │   Amazon S3      │
         │                  │              │                  │
         │  Python 3.12     │◀────────────▶│  File Storage    │
         │                  │              │  (24h lifecycle) │
         │                  │              │                  │
         │  - numpy         │              │  sessions/       │
         │  - pandas        │              │  ├─ inputs/      │
         │  - matplotlib    │              │  └─ outputs/     │
         │  - scikit-learn  │              │                  │
         └──────────────────┘              └──────────────────┘
                │
                ▼
         ┌──────────────────┐
         │  CloudWatch      │
         │  Logs & Alarms   │
         └──────────────────┘
```

### Resources Created

1. **S3 Bucket**: `librechat-code-exec-{environment}-{account-id}`
   - Stores input/output files
   - 24-hour lifecycle policy for automatic cleanup
   - Server-side encryption enabled

2. **ECR Repository**: `librechat-code-executor-{environment}`
   - Stores Lambda container images
   - Keeps last 5 images
   - Automatic vulnerability scanning

3. **Lambda Function**: `librechat-code-executor-{environment}`
   - 2GB memory (configurable)
   - 5-minute timeout (configurable)
   - 2GB ephemeral storage
   - Container image deployment

4. **IAM Role**: `librechat-code-executor-role-{environment}`
   - Lambda execution permissions
   - S3 read/write access
   - CloudWatch logging

5. **CloudWatch Log Group**: `/aws/lambda/librechat-code-executor-{environment}`
   - 7-day retention
   - Structured logging

6. **CloudWatch Alarms**:
   - Error rate monitoring
   - Throttle detection

## Deployment Steps

### Step 1: Clone and Navigate

```bash
cd /path/to/LibreChat
```

### Step 2: Review Configuration

Edit CloudFormation parameters if needed:

```bash
# Optional: Customize Lambda configuration
export LAMBDA_MEMORY_SIZE=2048    # MB (512-10240)
export LAMBDA_TIMEOUT=300         # seconds (60-900)
```

### Step 3: Deploy Infrastructure

Run the deployment script:

```bash
# Deploy to production environment
./infrastructure/scripts/deploy.sh production

# Or deploy to staging
./infrastructure/scripts/deploy.sh staging
```

The script will:
1. Create/update CloudFormation stack (~3-5 minutes)
2. Build Docker image for Lambda
3. Push image to ECR
4. Update Lambda function with new image
5. Display configuration values

### Step 4: Save Configuration

The deployment script outputs environment variables. Add them to your `.env` file:

```bash
# Code Execution Backend
CODE_EXECUTION_BACKEND=lambda
AWS_LAMBDA_FUNCTION_NAME=librechat-code-executor-production
AWS_CODE_EXEC_BUCKET=librechat-code-exec-production-123456789012
AWS_CODE_EXEC_REGION=us-east-1

# Optional: If not using IAM roles
# AWS_ACCESS_KEY_ID=your_access_key
# AWS_SECRET_ACCESS_KEY=your_secret_key
```

### Step 5: Install Dependencies

Install the AWS SDK packages:

```bash
cd api
npm install
```

### Step 6: Restart LibreChat

```bash
# From root directory
npm run backend
```

## Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `CODE_EXECUTION_BACKEND` | Yes | `lambda` | Backend type: `lambda`, `external`, or `both` |
| `AWS_LAMBDA_FUNCTION_NAME` | Yes | - | Lambda function name from CloudFormation output |
| `AWS_CODE_EXEC_BUCKET` | Yes | - | S3 bucket name from CloudFormation output |
| `AWS_CODE_EXEC_REGION` | Yes | `us-east-1` | AWS region where Lambda is deployed |
| `CODE_EXEC_TIMEOUT` | No | `300000` | Execution timeout in milliseconds (max 900000) |
| `AWS_LAMBDA_MAX_CONCURRENT` | No | `10` | Max concurrent executions per user |
| `CODE_EXEC_RATE_LIMIT` | No | `100` | Max executions per user per hour |
| `AWS_ACCESS_KEY_ID` | No* | - | AWS access key (if not using IAM roles) |
| `AWS_SECRET_ACCESS_KEY` | No* | - | AWS secret key (if not using IAM roles) |

\* Required if not running on EC2/ECS with IAM instance profile

### CloudFormation Parameters

Customize during deployment:

```bash
# Edit infrastructure/cloudformation/code-executor.yaml
Parameters:
  EnvironmentName:
    Default: production
  LambdaMemorySize:
    Default: 2048  # Increase for heavy workloads
  LambdaTimeout:
    Default: 300   # Increase for long-running code
```

### IAM Roles vs Access Keys

**Option 1: IAM Roles (Recommended for EC2/ECS)**

If running LibreChat on EC2 or ECS, attach an IAM role with these permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "lambda:InvokeFunction"
      ],
      "Resource": "arn:aws:lambda:*:*:function:librechat-code-executor-*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:ListBucket",
        "s3:HeadObject"
      ],
      "Resource": [
        "arn:aws:s3:::librechat-code-exec-*",
        "arn:aws:s3:::librechat-code-exec-*/*"
      ]
    }
  ]
}
```

**Option 2: Access Keys (For local/non-AWS environments)**

Create an IAM user with the above permissions and use access keys in `.env`.

## Testing

### 1. Health Check

Test the backend connectivity:

```bash
curl -X POST http://localhost:3080/api/code-execution/health
```

Expected response:
```json
{
  "status": "healthy",
  "backend": "lambda",
  "s3Connected": true
}
```

### 2. Simple Python Execution

Create a new conversation in LibreChat and send:

```
Execute this Python code:
print("Hello from Lambda!")
```

### 3. File Upload Test

Upload a CSV file and ask:

```
Read the uploaded CSV file and show me the first 5 rows
```

### 4. Plot Generation Test

```
Create a simple line plot using matplotlib and save it as plot.png
```

### 5. Run Unit Tests

```bash
cd api
npm test -- server/services/Code
```

## Monitoring

### CloudWatch Logs

View Lambda execution logs:

```bash
aws logs tail /aws/lambda/librechat-code-executor-production --follow
```

### CloudWatch Metrics

Monitor in AWS Console:
1. Go to CloudWatch → Metrics
2. Select Lambda namespace
3. View metrics for `librechat-code-executor-production`:
   - Invocations
   - Duration
   - Errors
   - Throttles
   - Concurrent Executions

### CloudWatch Alarms

Two alarms are automatically created:

1. **Error Alarm**: Triggers when error count > 10 in 5 minutes
2. **Throttle Alarm**: Triggers when throttle count > 5 in 5 minutes

Configure SNS notifications:

```bash
# Create SNS topic
aws sns create-topic --name librechat-code-exec-alerts

# Subscribe your email
aws sns subscribe \
  --topic-arn arn:aws:sns:us-east-1:123456789012:librechat-code-exec-alerts \
  --protocol email \
  --notification-endpoint your-email@example.com

# Update alarms to use SNS topic
aws cloudwatch put-metric-alarm \
  --alarm-name librechat-code-executor-errors-production \
  --alarm-actions arn:aws:sns:us-east-1:123456789012:librechat-code-exec-alerts
```

### S3 Storage Monitoring

Check S3 bucket size:

```bash
aws s3 ls s3://librechat-code-exec-production-123456789012 --recursive --summarize
```

## Troubleshooting

### Issue: "AWS credentials not configured"

**Solution**: Configure AWS CLI or set environment variables:
```bash
export AWS_ACCESS_KEY_ID=your_key
export AWS_SECRET_ACCESS_KEY=your_secret
export AWS_REGION=us-east-1
```

### Issue: "Lambda invocation failed"

**Possible causes**:
1. Lambda function not deployed
2. Incorrect function name in `.env`
3. IAM permissions missing

**Debug**:
```bash
# Test Lambda directly
aws lambda invoke \
  --function-name librechat-code-executor-production \
  --payload '{"code":"print(1+1)","language":"python"}' \
  response.json

cat response.json
```

### Issue: "File not found" errors

**Possible causes**:
1. S3 bucket name incorrect
2. Files expired (>24 hours old)
3. S3 permissions missing

**Debug**:
```bash
# List files in session
aws s3 ls s3://librechat-code-exec-production-123456789012/sessions/
```

### Issue: "Execution timeout"

**Solutions**:
1. Increase `CODE_EXEC_TIMEOUT` in `.env`
2. Increase Lambda timeout in CloudFormation
3. Optimize code to run faster

### Issue: "Memory limit exceeded"

**Solutions**:
1. Increase `LambdaMemorySize` in CloudFormation
2. Process less data
3. Use more efficient algorithms

### Issue: Docker build fails

**Common causes**:
1. Docker not running
2. Insufficient disk space
3. Network issues downloading packages

**Solution**:
```bash
# Clean Docker cache
docker system prune -a

# Retry build
./infrastructure/scripts/build-lambda.sh production
```

## Cost Estimation

### Monthly Cost Breakdown (Typical Usage)

Assumptions:
- 1,000 code executions per month
- Average execution time: 2 seconds
- Average memory: 2GB
- 100MB file storage

| Service | Usage | Cost |
|---------|-------|------|
| Lambda Invocations | 1,000 requests | $0.20 |
| Lambda Compute | 2,000 GB-seconds | $0.03 |
| S3 Storage | 100MB average | $0.002 |
| S3 Requests | 2,000 PUT/GET | $0.01 |
| ECR Storage | 2GB images | $0.20 |
| CloudWatch Logs | 1GB logs | $0.50 |
| **Total** | | **~$1.00/month** |

### Cost Optimization Tips

1. **Reduce Lambda memory** if workloads are light:
   ```yaml
   LambdaMemorySize: 1024  # Instead of 2048
   ```

2. **Reduce log retention**:
   ```yaml
   RetentionInDays: 3  # Instead of 7
   ```

3. **Use S3 Intelligent-Tiering** for long-term file storage

4. **Monitor and set budget alerts**:
   ```bash
   aws budgets create-budget \
     --account-id 123456789012 \
     --budget file://budget.json
   ```

## Updating the Deployment

### Update Lambda Code

After modifying Lambda code:

```bash
./infrastructure/scripts/build-lambda.sh production
```

### Update Infrastructure

After modifying CloudFormation template:

```bash
./infrastructure/scripts/deploy.sh production
```

### Rollback

If deployment fails:

```bash
aws cloudformation cancel-update-stack \
  --stack-name librechat-code-executor-production
```

## Cleanup

To remove all resources:

```bash
# Delete CloudFormation stack
aws cloudformation delete-stack \
  --stack-name librechat-code-executor-production

# Wait for deletion
aws cloudformation wait stack-delete-complete \
  --stack-name librechat-code-executor-production

# Manually delete S3 bucket (if not empty)
aws s3 rm s3://librechat-code-exec-production-123456789012 --recursive
aws s3 rb s3://librechat-code-exec-production-123456789012

# Delete ECR images
aws ecr batch-delete-image \
  --repository-name librechat-code-executor-production \
  --image-ids imageTag=latest
```

## Next Steps

- [Migration Guide](./migration-guide.md) - Migrate from external Code Interpreter API
- [Security Best Practices](./security.md) - Harden your deployment
- [Advanced Configuration](./advanced-config.md) - Custom packages, environment variables

## Support

For issues and questions:
- GitHub Issues: https://github.com/danny-avila/LibreChat/issues
- Discord: https://discord.librechat.ai
