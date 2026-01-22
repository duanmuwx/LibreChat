# Lambda Deployment Quick Checklist

## Pre-Deployment

- [ ] AWS CLI configured: `aws sts get-caller-identity`
- [ ] Docker running: `docker info`
- [ ] Environment variables set:
  ```bash
  export AWS_CODE_EXEC_REGION=us-east-1
  export AWS_ACCESS_KEY_ID=<your-key>
  export AWS_SECRET_ACCESS_KEY=<your-secret>
  ```

## Deployment

```bash
# From repository root
./infrastructure/scripts/deploy.sh production
```

**Expected Duration:** 8-15 minutes

## Post-Deployment

1. **Copy outputs to `.env`:**
   ```bash
   CODE_EXECUTION_BACKEND=lambda
   AWS_LAMBDA_FUNCTION_NAME=<from-output>
   AWS_CODE_EXEC_BUCKET=<from-output>
   AWS_CODE_EXEC_REGION=us-east-1
   ```

2. **Test Lambda function:**
   ```bash
   aws lambda invoke \
     --function-name librechat-code-executor-production \
     --region us-east-1 \
     --payload '{"code":"print(42)","language":"python","session_id":"test"}' \
     response.json

   cat response.json
   ```

3. **Test LibreChat integration:**
   ```bash
   npm run backend
   # In another terminal:
   curl -X POST http://localhost:3080/api/code-execution/health
   ```

## Troubleshooting

### Build fails
```bash
# Check build logs
docker build --platform linux/amd64 -t test lambda/code-executor/
```

### Lambda not updating
```bash
# Force update
aws lambda update-function-code \
  --function-name librechat-code-executor-production \
  --image-uri $(aws cloudformation describe-stacks \
    --stack-name librechat-code-executor-production \
    --query 'Stacks[0].Outputs[?OutputKey==`ECRRepositoryUri`].OutputValue' \
    --output text):latest \
  --region us-east-1
```

### Monitor logs
```bash
aws logs tail /aws/lambda/librechat-code-executor-production --follow
```

## Files Changed

- ✅ `lambda/code-executor/Dockerfile` - Python 3.12 only (R support removed)
- 📝 `docs/DEPLOYMENT_AUDIT.md` - Comprehensive audit report
- 📝 `docs/lambda-build-fix.md` - Original fix documentation
- 📝 `docs/DEPLOYMENT_CHECKLIST.md` - This file

## Cost Estimate

**~$3.50/month** for typical usage (10K executions/month)

See [DEPLOYMENT_AUDIT.md](DEPLOYMENT_AUDIT.md) for detailed breakdown.
