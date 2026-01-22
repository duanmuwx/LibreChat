# Migration Guide: External Code Interpreter API to AWS Lambda

This guide helps you migrate from the external LibreChat Code Interpreter API (code.librechat.ai) to the self-hosted AWS Lambda backend.

## Table of Contents

1. [Overview](#overview)
2. [Pre-Migration Checklist](#pre-migration-checklist)
3. [Migration Strategies](#migration-strategies)
4. [Step-by-Step Migration](#step-by-step-migration)
5. [Backward Compatibility](#backward-compatibility)
6. [Rollback Plan](#rollback-plan)
7. [Post-Migration Validation](#post-migration-validation)

## Overview

### Why Migrate?

**Benefits of AWS Lambda Backend:**
- ✅ No API key required
- ✅ Full control over execution environment
- ✅ Lower cost at scale
- ✅ Customizable packages and dependencies
- ✅ Better privacy (data stays in your AWS account)
- ✅ Configurable resource limits

**Trade-offs:**
- ⚠️ Requires AWS account and setup
- ⚠️ Need to manage infrastructure
- ⚠️ Cold start latency (~2-3 seconds)

### What Changes?

| Aspect | Before (External API) | After (Lambda) |
|--------|----------------------|----------------|
| **Backend** | code.librechat.ai | Your AWS Lambda |
| **Authentication** | API key | AWS credentials |
| **File Storage** | External service | Your S3 bucket |
| **Configuration** | `LIBRECHAT_CODE_API_KEY` | `AWS_LAMBDA_FUNCTION_NAME`, `AWS_CODE_EXEC_BUCKET` |
| **Old Conversations** | Continue working | Show error message |

## Pre-Migration Checklist

### 1. Verify Current Setup

Check your current configuration:

```bash
# Check if Code Interpreter is configured
grep LIBRECHAT_CODE_API_KEY .env
```

### 2. Test Current Functionality

Before migrating, test that code execution works:

1. Create a new conversation
2. Execute simple Python code
3. Upload a file and process it
4. Generate a plot

Document any issues or special requirements.

### 3. Review AWS Prerequisites

Ensure you have:
- [ ] AWS account with appropriate permissions
- [ ] AWS CLI installed and configured
- [ ] Docker installed
- [ ] Sufficient AWS service limits (Lambda, S3)

### 4. Estimate Costs

Use the [cost calculator](./lambda-code-execution.md#cost-estimation) to estimate monthly AWS costs based on your usage.

### 5. Plan Downtime

Decide on migration strategy:
- **Zero-downtime**: Use fallback mode during migration
- **Maintenance window**: Brief downtime for clean cutover

## Migration Strategies

### Strategy 1: Clean Cutover (Recommended)

**Best for**: Small deployments, can tolerate brief downtime

**Steps**:
1. Deploy Lambda infrastructure
2. Update `.env` to use Lambda
3. Restart LibreChat
4. Old conversations show error, new ones use Lambda

**Downtime**: ~5-10 minutes

**Pros**: Simple, clean separation
**Cons**: Old conversations stop working

### Strategy 2: Gradual Migration with Fallback

**Best for**: Large deployments, zero-downtime requirement

**Steps**:
1. Deploy Lambda infrastructure
2. Configure `CODE_EXECUTION_BACKEND=both`
3. Lambda is primary, external API is fallback
4. Monitor and validate
5. Switch to `CODE_EXECUTION_BACKEND=lambda`

**Downtime**: None

**Pros**: Zero downtime, can rollback easily
**Cons**: More complex, uses both services temporarily

### Strategy 3: Parallel Testing

**Best for**: Risk-averse deployments, want extensive testing

**Steps**:
1. Deploy Lambda to staging environment
2. Test thoroughly with staging data
3. Deploy to production
4. Run both backends in parallel (`both` mode)
5. Compare results and monitor
6. Switch to Lambda only

**Downtime**: None

**Pros**: Lowest risk, extensive validation
**Cons**: Requires staging environment, longer timeline

## Step-by-Step Migration

### Phase 1: Deploy Lambda Infrastructure

Follow the [deployment guide](./lambda-code-execution.md#deployment-steps):

```bash
# Deploy to production
./infrastructure/scripts/deploy.sh production
```

Save the output values - you'll need them for configuration.

### Phase 2: Update Configuration

#### Option A: Clean Cutover

Update your `.env` file:

```bash
# Comment out old configuration
# LIBRECHAT_CODE_API_KEY=your-old-key

# Add new Lambda configuration
CODE_EXECUTION_BACKEND=lambda
AWS_LAMBDA_FUNCTION_NAME=librechat-code-executor-production
AWS_CODE_EXEC_BUCKET=librechat-code-exec-production-123456789012
AWS_CODE_EXEC_REGION=us-east-1

# Optional: AWS credentials if not using IAM roles
# AWS_ACCESS_KEY_ID=your_access_key
# AWS_SECRET_ACCESS_KEY=your_secret_key
```

#### Option B: Fallback Mode

For zero-downtime migration:

```bash
# Keep old configuration as fallback
LIBRECHAT_CODE_API_KEY=your-old-key

# Add new Lambda configuration
CODE_EXECUTION_BACKEND=both  # Try Lambda first, fallback to external
AWS_LAMBDA_FUNCTION_NAME=librechat-code-executor-production
AWS_CODE_EXEC_BUCKET=librechat-code-exec-production-123456789012
AWS_CODE_EXEC_REGION=us-east-1
```

### Phase 3: Install Dependencies

```bash
cd api
npm install
```

This installs the new AWS SDK packages.

### Phase 4: Restart LibreChat

```bash
# Stop current instance
# (method depends on your deployment)

# Start with new configuration
npm run backend
```

### Phase 5: Validate

Run validation tests (see [Post-Migration Validation](#post-migration-validation)).

### Phase 6: Monitor

Monitor for 24-48 hours:

```bash
# Watch Lambda logs
aws logs tail /aws/lambda/librechat-code-executor-production --follow

# Check error rates
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Errors \
  --dimensions Name=FunctionName,Value=librechat-code-executor-production \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum
```

### Phase 7: Finalize (If using fallback mode)

After validation, switch to Lambda-only:

```bash
# Update .env
CODE_EXECUTION_BACKEND=lambda

# Remove old API key
# LIBRECHAT_CODE_API_KEY=your-old-key

# Restart
npm run backend
```

## Backward Compatibility

### How Old Conversations Are Handled

**Important**: Old conversations that used the external API will **not** automatically work with Lambda.

When a user tries to use code execution in an old conversation:

1. System detects files with external API identifiers
2. Attempts to download from external API (if `both` mode)
3. If fails or Lambda-only mode, shows error message:

```
⚠️ Code execution is not available for this conversation.
This conversation was created with a different code execution backend.
Please start a new conversation to use code execution.
```

### Migration Options for Old Conversations

**Option 1: Accept the limitation (Recommended)**
- Old conversations show error message
- Users start new conversations for code execution
- Simplest approach

**Option 2: Manual file re-upload**
- Users can re-upload files in new conversations
- Previous code execution history is preserved as text
- Files need to be re-uploaded

**Option 3: Data migration script (Advanced)**

If you need to migrate file references, create a custom script:

```javascript
// Example migration script (not included)
const { updateConversation } = require('~/models');

async function migrateConversation(conversationId) {
  // 1. Find conversation with code execution
  // 2. Download files from external API
  // 3. Upload to Lambda S3
  // 4. Update file metadata
  // 5. Update conversation
}
```

**Note**: This is complex and not recommended for most users.

## Rollback Plan

If you encounter issues, you can rollback to the external API.

### Quick Rollback (From Lambda-only)

```bash
# 1. Update .env
CODE_EXECUTION_BACKEND=external
LIBRECHAT_CODE_API_KEY=your-old-key

# 2. Comment out Lambda config
# AWS_LAMBDA_FUNCTION_NAME=...
# AWS_CODE_EXEC_BUCKET=...

# 3. Restart
npm run backend
```

### Rollback from Fallback Mode

```bash
# 1. Update .env
CODE_EXECUTION_BACKEND=external

# 2. Keep old API key active
LIBRECHAT_CODE_API_KEY=your-old-key

# 3. Restart
npm run backend
```

### Rollback AWS Resources

If you want to remove Lambda infrastructure:

```bash
# Delete CloudFormation stack
aws cloudformation delete-stack \
  --stack-name librechat-code-executor-production

# Clean up S3 bucket
aws s3 rm s3://librechat-code-exec-production-123456789012 --recursive
aws s3 rb s3://librechat-code-exec-production-123456789012
```

## Post-Migration Validation

### 1. Health Check

```bash
curl -X POST http://localhost:3080/api/code-execution/health
```

Expected:
```json
{
  "status": "healthy",
  "backend": "lambda",
  "s3Connected": true
}
```

### 2. Functional Tests

#### Test 1: Simple Python Execution

Create new conversation and send:
```
Execute: print("Migration successful!")
```

Expected: Output shows "Migration successful!"

#### Test 2: File Upload

1. Upload a text file
2. Ask: "Read the uploaded file and show its contents"

Expected: File contents displayed

#### Test 3: Package Availability

```
Execute this Python code:
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
print("All packages available!")
```

Expected: "All packages available!"

#### Test 4: Output File Generation

```
Create a simple plot and save as plot.png:
import matplotlib.pyplot as plt
plt.plot([1,2,3], [1,2,3])
plt.savefig('/tmp/plot.png')
print("Plot saved")
```

Expected: Plot image displayed in chat

### 3. Performance Validation

Compare execution times:

| Metric | External API | Lambda | Notes |
|--------|-------------|--------|-------|
| Cold start | N/A | 2-3s | First execution |
| Warm execution | 1-2s | 0.5-1s | Subsequent |
| File upload | 1-2s | 0.5-1s | To S3 |
| Large files (10MB) | 3-5s | 2-3s | S3 is faster |

### 4. Error Handling Validation

Test error scenarios:

```python
# Test 1: Syntax error
print("missing quote)

# Test 2: Runtime error
x = 1 / 0

# Test 3: Timeout (if timeout is 30s)
import time
time.sleep(60)

# Test 4: Memory error (if memory is 2GB)
x = [0] * (10**10)
```

Verify appropriate error messages are shown.

### 5. Concurrent Execution Test

Open multiple browser tabs and execute code simultaneously. Verify:
- All executions complete successfully
- No throttling errors (unless rate limit exceeded)
- Execution times remain consistent

### 6. Old Conversation Test

1. Open a conversation created before migration
2. Try to execute code
3. Verify error message is shown (if not using fallback mode)

## Monitoring Post-Migration

### Week 1: Intensive Monitoring

- Check CloudWatch logs daily
- Monitor error rates
- Review user feedback
- Track execution times

### Week 2-4: Regular Monitoring

- Weekly CloudWatch review
- Monthly cost analysis
- Performance trending

### Ongoing

- Set up CloudWatch alarms
- Configure SNS notifications
- Regular cost optimization reviews

## Common Migration Issues

### Issue: "Lambda function not found"

**Cause**: Function name mismatch

**Solution**:
```bash
# List Lambda functions
aws lambda list-functions --query 'Functions[?contains(FunctionName, `code-executor`)].FunctionName'

# Update .env with correct name
AWS_LAMBDA_FUNCTION_NAME=<correct-name>
```

### Issue: "S3 bucket access denied"

**Cause**: IAM permissions missing

**Solution**: Verify IAM role/user has S3 permissions (see [deployment guide](./lambda-code-execution.md#iam-roles-vs-access-keys))

### Issue: "Cold start too slow"

**Cause**: Lambda cold start latency

**Solutions**:
1. Use provisioned concurrency (increases cost)
2. Implement warming strategy
3. Accept 2-3s initial delay

### Issue: "Old conversations not working"

**Expected behavior**: This is by design

**Solution**: Users should start new conversations

### Issue: "Higher costs than expected"

**Cause**: More executions or longer execution times

**Solution**:
1. Review CloudWatch metrics
2. Optimize code execution
3. Adjust Lambda memory/timeout
4. Implement stricter rate limiting

## Success Criteria

Migration is successful when:

- ✅ Health check returns healthy status
- ✅ All functional tests pass
- ✅ No increase in error rates
- ✅ Performance meets expectations
- ✅ Costs are within budget
- ✅ Users can execute code in new conversations
- ✅ Old conversations show appropriate error messages
- ✅ Monitoring and alerts are configured

## Timeline

Typical migration timeline:

| Phase | Duration | Activities |
|-------|----------|------------|
| Planning | 1-2 days | Review guide, prepare AWS account |
| Deployment | 2-4 hours | Deploy Lambda infrastructure |
| Testing | 1-2 days | Validate functionality |
| Migration | 1 hour | Update configuration, restart |
| Monitoring | 1 week | Intensive monitoring |
| Finalization | 1 day | Remove fallback, cleanup |

**Total**: 1-2 weeks for complete migration

## Support

If you encounter issues during migration:

1. Check [Troubleshooting Guide](./lambda-code-execution.md#troubleshooting)
2. Review CloudWatch logs
3. Ask on Discord: https://discord.librechat.ai
4. Open GitHub issue: https://github.com/danny-avila/LibreChat/issues

## Next Steps

After successful migration:

- [ ] Configure monitoring and alerts
- [ ] Set up cost budgets
- [ ] Document custom configurations
- [ ] Train users on new behavior
- [ ] Schedule regular reviews
