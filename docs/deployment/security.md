# Security Considerations for AWS Lambda Code Execution

This document outlines the security measures implemented and additional hardening recommendations for the AWS Lambda code execution backend.

## Implemented Security Measures

### 1. Input Validation

**Code Size Limits**
- Maximum code size: 1MB
- Prevents memory exhaustion attacks
- Location: `lambda/code-executor/handler.py:70-72`

**Session ID Validation**
- Format: Alphanumeric, underscore, hyphen only
- Length: 1-64 characters
- Prevents path traversal attacks
- Location: `lambda/code-executor/handler.py:77-80`

**File Count Limits**
- Maximum input files: 50 per execution
- Prevents resource exhaustion
- Location: `lambda/code-executor/handler.py:82-85`

**Environment Variable Restrictions**
- Custom environment variables are blocked
- Prevents environment injection attacks
- Location: `lambda/code-executor/handler.py:87-89`

### 2. Cryptographic Security

**Secure Random Generation**
- File IDs use `crypto.randomBytes()` instead of `Math.random()`
- Prevents file ID prediction and enumeration attacks
- Location: `api/server/services/Code/adapters/lambda.js:247-252`

### 3. Resource Management

**Stream Cleanup**
- Streams are properly closed in finally blocks
- Prevents file descriptor and memory leaks
- Location: `api/server/services/Code/adapters/lambda.js:271-276`

### 4. Execution Isolation

**Lambda Configuration**
- Read-only filesystem (except /tmp)
- 2GB ephemeral storage limit
- 5-minute execution timeout
- 2GB memory limit
- Location: `infrastructure/cloudformation/code-executor.yaml:133-134`

**S3 Lifecycle Policy**
- Files automatically deleted after 24 hours
- Prevents data accumulation
- Location: `infrastructure/cloudformation/code-executor.yaml:34-39`

### 5. Error Handling

**Classified Error Types**
- Timeout, throttling, backend unavailable errors
- User-friendly error messages without sensitive details
- Retry logic for transient failures
- Location: `api/server/services/Code/errors.js`

## Known Security Limitations

### 1. Network Access Not Disabled (CRITICAL)

**Issue**: Lambda function can make outbound network requests

**Risk**:
- Data exfiltration to external servers
- Download of malicious payloads
- SSRF attacks against AWS services

**Mitigation Required**: Configure Lambda to run in VPC with no internet access

**Implementation**:
1. Create VPC with private subnets (no NAT gateway)
2. Create security group with no outbound rules
3. Update CloudFormation template:

```yaml
# Add to code-executor.yaml
Resources:
  # VPC for Lambda isolation
  LambdaVPC:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: 10.0.0.0/16
      EnableDnsHostnames: true
      EnableDnsSupport: true

  # Private subnet (no internet access)
  PrivateSubnet1:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref LambdaVPC
      CidrBlock: 10.0.1.0/24
      AvailabilityZone: !Select [0, !GetAZs '']

  PrivateSubnet2:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref LambdaVPC
      CidrBlock: 10.0.2.0/24
      AvailabilityZone: !Select [1, !GetAZs '']

  # Security group with no outbound internet
  LambdaSecurityGroup:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Security group for Lambda code execution
      VpcId: !Ref LambdaVPC
      SecurityGroupEgress:
        # Allow S3 access via VPC endpoint only
        - IpProtocol: tcp
          FromPort: 443
          ToPort: 443
          DestinationPrefixListId: !Ref S3PrefixList

  # S3 VPC Endpoint for private S3 access
  S3VPCEndpoint:
    Type: AWS::EC2::VPCEndpoint
    Properties:
      VpcId: !Ref LambdaVPC
      ServiceName: !Sub 'com.amazonaws.${AWS::Region}.s3'
      RouteTableIds:
        - !Ref PrivateRouteTable

  # Update Lambda function
  CodeExecutorFunction:
    Type: AWS::Lambda::Function
    Properties:
      # ... existing properties ...
      VpcConfig:
        SecurityGroupIds:
          - !Ref LambdaSecurityGroup
        SubnetIds:
          - !Ref PrivateSubnet1
          - !Ref PrivateSubnet2
```

**Note**: VPC configuration adds cold start latency (~5-10 seconds) and requires ENI management.

### 2. Missing User Authorization on File Downloads (CRITICAL)

**Issue**: Any authenticated user can download any file if they know the session ID and file ID

**Risk**: Horizontal privilege escalation - users can access other users' files

**Mitigation Required**: Add user ownership validation

**Implementation**:

```javascript
// In lambda.js downloadFile method
async downloadFile(fileIdentifier, apiKey, userId) {
  const [sessionId, fileId] = fileIdentifier.split('/');

  // Get file metadata to check ownership
  const metadata = await this.getFileMetadata(`${sessionId}/${fileId}`);

  if (!metadata) {
    throw new FileNotFoundError('File not found');
  }

  // Verify user owns this file
  if (metadata.Metadata && metadata.Metadata.userid !== userId) {
    throw new Error('Unauthorized: You do not have access to this file');
  }

  // Continue with download...
}

// Update uploadFile to store user ID in metadata
async uploadFile({ stream, filename, userId, sessionId, apiKey }) {
  // ... existing code ...

  const command = new PutObjectCommand({
    Bucket: this.bucket,
    Key: s3Key,
    Body: buffer,
    Metadata: {
      filename: filename,
      userid: userId,  // Store user ID for authorization
      uploadtime: new Date().toISOString(),
    },
  });

  // ... rest of upload ...
}
```

### 3. Overly Permissive S3 IAM Policy (IMPORTANT)

**Issue**: Lambda can list all sessions in the bucket, not just its own

**Risk**: Information disclosure - Lambda can see other users' session data

**Mitigation**: Restrict ListBucket to specific prefixes

**Implementation**:

```yaml
# Update IAM policy in code-executor.yaml
Policies:
  - PolicyName: S3Access
    PolicyDocument:
      Version: '2012-10-17'
      Statement:
        - Effect: Allow
          Action:
            - s3:GetObject
            - s3:PutObject
            - s3:HeadObject
          Resource:
            - !Sub '${CodeExecutionBucket.Arn}/*'
        - Effect: Allow
          Action:
            - s3:ListBucket
          Resource:
            - !GetAtt CodeExecutionBucket.Arn
          Condition:
            StringLike:
              s3:prefix:
                - 'sessions/*'  # Restrict to sessions prefix only
```

## Additional Hardening Recommendations

### 1. Rate Limiting

Implement per-user rate limiting to prevent abuse:

```javascript
// In orchestrator.js
const rateLimiter = new Map(); // userId -> { count, resetTime }

async executeCode({ userId, ...params }) {
  const limit = process.env.CODE_EXEC_RATE_LIMIT || 100;
  const window = 3600000; // 1 hour

  const userLimit = rateLimiter.get(userId) || { count: 0, resetTime: Date.now() + window };

  if (Date.now() > userLimit.resetTime) {
    userLimit.count = 0;
    userLimit.resetTime = Date.now() + window;
  }

  if (userLimit.count >= limit) {
    throw new ThrottlingError(`Rate limit exceeded: ${limit} executions per hour`);
  }

  userLimit.count++;
  rateLimiter.set(userId, userLimit);

  // Continue with execution...
}
```

### 2. Content Security

**Malware Scanning**
- Consider integrating AWS GuardDuty or third-party scanning
- Scan uploaded files before execution
- Block known malicious patterns

**Code Analysis**
- Implement static analysis for dangerous patterns
- Block imports of restricted modules (if network access is enabled)
- Detect potential infinite loops or resource bombs

### 3. Audit Logging

**CloudWatch Logs**
- Log all executions with user ID, session ID, code hash
- Log file uploads/downloads
- Log authorization failures
- Enable CloudWatch Logs Insights for analysis

**CloudTrail**
- Enable CloudTrail for S3 data events
- Track all S3 access for compliance
- Set up alerts for suspicious patterns

### 4. Encryption

**At Rest**
- S3 bucket uses AES256 encryption (implemented)
- Consider using AWS KMS for customer-managed keys
- Encrypt Lambda environment variables

**In Transit**
- All AWS API calls use TLS (default)
- Ensure LibreChat uses HTTPS

### 5. Secrets Management

**AWS Credentials**
- Use IAM roles instead of access keys when possible
- Rotate access keys regularly if used
- Use AWS Secrets Manager for sensitive configuration

### 6. Monitoring and Alerting

**CloudWatch Alarms** (partially implemented)
- Error rate threshold (implemented)
- Throttle detection (implemented)
- Add: Execution duration anomalies
- Add: Unusual file access patterns
- Add: High memory usage

**SNS Notifications**
- Configure SNS topics for critical alerts
- Send to security team email/Slack
- Integrate with incident response system

### 7. Compliance

**Data Residency**
- Deploy Lambda in appropriate AWS region
- Ensure S3 bucket is in same region
- Document data flow for compliance

**Data Retention**
- 24-hour file lifecycle (implemented)
- 7-day log retention (implemented)
- Consider longer retention for audit logs

## Security Testing

### Recommended Tests

1. **Penetration Testing**
   - Attempt to access other users' files
   - Try path traversal attacks
   - Test for code injection vulnerabilities
   - Attempt to bypass rate limits

2. **Fuzzing**
   - Send malformed input to Lambda
   - Test with extremely large payloads
   - Test with special characters in session IDs

3. **Load Testing**
   - Test concurrent execution limits
   - Verify throttling behavior
   - Check for race conditions

4. **Security Scanning**
   - Run AWS Trusted Advisor
   - Use AWS Security Hub
   - Scan Docker images with Trivy or Snyk

## Incident Response

### If Security Breach Detected

1. **Immediate Actions**
   - Disable Lambda function
   - Revoke compromised credentials
   - Block suspicious IP addresses

2. **Investigation**
   - Review CloudWatch logs
   - Check CloudTrail for unauthorized access
   - Identify affected users and data

3. **Remediation**
   - Patch vulnerabilities
   - Rotate all credentials
   - Update security groups

4. **Communication**
   - Notify affected users
   - Document incident
   - Update security procedures

## Security Checklist

Before deploying to production:

- [ ] Implement VPC isolation for Lambda (CRITICAL)
- [ ] Add user authorization for file downloads (CRITICAL)
- [ ] Restrict S3 IAM policy to specific prefixes
- [ ] Implement rate limiting per user
- [ ] Configure CloudWatch alarms and SNS notifications
- [ ] Enable CloudTrail for S3 data events
- [ ] Review and test all input validation
- [ ] Conduct security testing (penetration test, fuzzing)
- [ ] Document security procedures
- [ ] Train team on security best practices
- [ ] Set up incident response plan
- [ ] Review compliance requirements

## References

- [AWS Lambda Security Best Practices](https://docs.aws.amazon.com/lambda/latest/dg/lambda-security.html)
- [AWS S3 Security Best Practices](https://docs.aws.amazon.com/AmazonS3/latest/userguide/security-best-practices.html)
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [AWS Well-Architected Framework - Security Pillar](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html)

## Contact

For security concerns or to report vulnerabilities:
- GitHub Security Advisories: https://github.com/danny-avila/LibreChat/security/advisories
- Email: security@librechat.ai (if available)
