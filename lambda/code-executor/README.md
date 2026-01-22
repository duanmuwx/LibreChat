# LibreChat Code Executor - AWS Lambda Function

This Lambda function executes Python code in a secure, sandboxed environment.

## Features

- **Python 3.12** with pre-installed data science packages (numpy, pandas, matplotlib, etc.)
- **S3 Integration** for file input/output
- **Security**: Isolated execution, no network access, resource limits
- **Timeout**: Configurable up to 5 minutes (300 seconds)

## Pre-installed Packages

### Python
- numpy, pandas, matplotlib, seaborn
- scipy, scikit-learn
- Pillow (image processing)
- boto3 (AWS SDK)

## Architecture

```
User Request
  ↓
LibreChat Backend
  ↓
Lambda Invocation (synchronous)
  ↓
Download input files from S3
  ↓
Execute code in /tmp
  ↓
Upload output files to S3
  ↓
Return results
```

## Input Event Format

```json
{
  "code": "import pandas as pd\nprint('Hello')",
  "language": "python",
  "session_id": "conv-123",
  "files": [
    {"id": "file-abc", "name": "data.csv"}
  ],
  "timeout": 290,
  "env": {
    "CUSTOM_VAR": "value"
  }
}
```

## Output Format

```json
{
  "success": true,
  "stdout": "Hello\n",
  "stderr": "",
  "exitCode": 0,
  "duration": 1234,
  "files": [
    {"id": "output-xyz", "name": "plot.png", "size": 12345}
  ],
  "session_id": "conv-123"
}
```

## Error Handling

Errors are returned with:
```json
{
  "success": false,
  "error": {
    "message": "Code execution timeout after 290 seconds",
    "type": "TIMEOUT"
  },
  "session_id": "conv-123"
}
```

Error types:
- `INVALID_INPUT` - Missing or invalid parameters
- `UNSUPPORTED_LANGUAGE` - Language not supported
- `FILE_NOT_FOUND` - Input file not found in S3
- `TIMEOUT` - Execution exceeded time limit
- `EXECUTION_FAILED` - Code execution error
- `INTERNAL_ERROR` - Lambda internal error

## Building and Deploying

### Prerequisites
- AWS CLI configured
- Docker installed
- ECR repository created

### Build Docker Image

```bash
cd lambda/code-executor
docker build -t librechat-code-executor:latest .
```

### Test Locally

```bash
# Install AWS Lambda Runtime Interface Emulator
pip install awslambdaric

# Run container
docker run -p 9000:8080 \
  -e S3_BUCKET=your-bucket \
  -e AWS_ACCESS_KEY_ID=your-key \
  -e AWS_SECRET_ACCESS_KEY=your-secret \
  librechat-code-executor:latest

# Test with curl
curl -XPOST "http://localhost:9000/2015-03-31/functions/function/invocations" \
  -d '{"code": "print(\"Hello from Lambda\")", "language": "python", "session_id": "test"}'
```

### Deploy to AWS

```bash
# Authenticate to ECR
aws ecr get-login-password --region us-east-1 | \
  docker login --username AWS --password-stdin \
  <account-id>.dkr.ecr.us-east-1.amazonaws.com

# Tag image
docker tag librechat-code-executor:latest \
  <account-id>.dkr.ecr.us-east-1.amazonaws.com/librechat-code-executor:latest

# Push to ECR
docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/librechat-code-executor:latest

# Update Lambda function (or use CloudFormation)
aws lambda update-function-code \
  --function-name librechat-code-executor \
  --image-uri <account-id>.dkr.ecr.us-east-1.amazonaws.com/librechat-code-executor:latest
```

## Security Considerations

1. **No Network Access**: Lambda should be deployed without VPC or with VPC that blocks internet
2. **Read-only Filesystem**: Only /tmp is writable (enforced by Lambda)
3. **Resource Limits**: Memory and timeout configured at Lambda level
4. **IAM Permissions**: Lambda role should only have S3 read/write to specific bucket
5. **Input Validation**: Code is not validated - relies on sandboxing

## Monitoring

CloudWatch Logs are automatically created:
- `/aws/lambda/librechat-code-executor`

Key metrics to monitor:
- Invocation count
- Error rate
- Duration (P50, P95, P99)
- Throttles
- Memory usage

## Cost Estimation

Assuming:
- 1000 executions/month
- Average 3 seconds per execution
- 2048 MB memory

**Monthly cost**: ~$5-10 USD

## Troubleshooting

### "Task timed out after 300.00 seconds"
- Increase Lambda timeout (max 15 minutes)
- Optimize code to run faster
- Check if code has infinite loops

### "No module named 'xyz'"
- Add package to requirements.txt
- Rebuild Docker image
- Redeploy Lambda

### "File not found in S3"
- Check S3 bucket name in environment variable
- Verify file was uploaded correctly
- Check IAM permissions

### "Memory limit exceeded"
- Increase Lambda memory allocation
- Optimize code to use less memory
- Process data in chunks
