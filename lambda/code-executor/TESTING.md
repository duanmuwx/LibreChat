# Lambda 函数测试指南

## 当前状态
✅ Lambda 函数已成功部署并运行正常!

- **Function Name**: librechat-code-executor-production
- **Region**: us-east-1
- **Memory**: 2048 MB
- **Timeout**: 300 seconds
- **S3 Bucket**: librechat-code-exec-production-896005594966

## 快速测试命令

### 1. 完整测试套件
```bash
cd lambda/code-executor
./test-lambda.sh librechat-code-executor-production
```

### 2. 诊断工具
```bash
cd lambda/code-executor
./diagnose-lambda.sh librechat-code-executor-production
```

### 3. 单次快速测试(命令行)
```bash
# 创建测试文件
cat > /tmp/quick-test.json << 'EOF'
{
  "code": "import numpy as np\nprint('NumPy version:', np.__version__)\ndata = np.array([1,2,3,4,5])\nprint('Sum:', data.sum())",
  "language": "python",
  "session_id": "quick-test"
}
EOF

# 调用 Lambda
aws lambda invoke \
  --cli-binary-format raw-in-base64-out \
  --function-name librechat-code-executor-production \
  --payload file:///tmp/quick-test.json \
  /tmp/quick-response.json

# 查看结果
cat /tmp/quick-response.json | jq .
```

### 4. 查看实时日志
```bash
aws logs tail /aws/lambda/librechat-code-executor-production --follow
```

### 5. 查看最近的执行日志
```bash
aws logs tail /aws/lambda/librechat-code-executor-production --since 10m
```

## 常用测试场景

### 测试数据处理
```bash
cat > /tmp/data-test.json << 'EOF'
{
  "code": "import pandas as pd\nimport numpy as np\n\ndf = pd.DataFrame({\n    'A': np.random.rand(10),\n    'B': np.random.rand(10)\n})\n\nprint('DataFrame shape:', df.shape)\nprint('\\nSummary statistics:')\nprint(df.describe())",
  "language": "python",
  "session_id": "data-test"
}
EOF

aws lambda invoke \
  --cli-binary-format raw-in-base64-out \
  --function-name librechat-code-executor-production \
  --payload file:///tmp/data-test.json \
  /tmp/data-response.json && cat /tmp/data-response.json | jq -r '.stdout'
```

### 测试图表生成
```bash
cat > /tmp/plot-test.json << 'EOF'
{
  "code": "import matplotlib.pyplot as plt\nimport numpy as np\n\nx = np.linspace(0, 2*np.pi, 100)\ny = np.sin(x)\n\nplt.figure(figsize=(8, 6))\nplt.plot(x, y)\nplt.title('Sine Wave')\nplt.savefig('sine.png')\nprint('Plot saved!')",
  "language": "python",
  "session_id": "plot-test"
}
EOF

aws lambda invoke \
  --cli-binary-format raw-in-base64-out \
  --function-name librechat-code-executor-production \
  --payload file:///tmp/plot-test.json \
  /tmp/plot-response.json && cat /tmp/plot-response.json | jq '.files'
```

### 测试错误处理
```bash
cat > /tmp/error-test.json << 'EOF'
{
  "code": "print('Before error')\nraise ValueError('Test error')\nprint('After error')",
  "language": "python",
  "session_id": "error-test"
}
EOF

aws lambda invoke \
  --cli-binary-format raw-in-base64-out \
  --function-name librechat-code-executor-production \
  --payload file:///tmp/error-test.json \
  /tmp/error-response.json && cat /tmp/error-response.json | jq '{success, exitCode, stderr}'
```

## 监控和调试

### 查看函数配置
```bash
aws lambda get-function-configuration \
  --function-name librechat-code-executor-production | jq .
```

### 查看 CloudWatch 指标
```bash
# 调用次数
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Invocations \
  --dimensions Name=FunctionName,Value=librechat-code-executor-production \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum

# 错误次数
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Errors \
  --dimensions Name=FunctionName,Value=librechat-code-executor-production \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum

# 执行时间
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Duration \
  --dimensions Name=FunctionName,Value=librechat-code-executor-production \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Average,Maximum
```

### 检查 S3 存储
```bash
# 列出所有会话
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/

# 查看特定会话的文件
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/test-session/ --recursive
```

## 更新 Lambda

### 重新构建和部署
```bash
cd infrastructure/scripts
./build-lambda.sh production
```

### 仅更新代码(不修改配置)
```bash
# 重新构建 Docker 镜像
cd lambda/code-executor
docker build -t librechat-code-executor:latest .

# 推送到 ECR
aws ecr get-login-password --region us-east-1 | \
  docker login --username AWS --password-stdin \
  896005594966.dkr.ecr.us-east-1.amazonaws.com

docker tag librechat-code-executor:latest \
  896005594966.dkr.ecr.us-east-1.amazonaws.com/librechat-code-executor-production:latest

docker push 896005594966.dkr.ecr.us-east-1.amazonaws.com/librechat-code-executor-production:latest

# 更新 Lambda 函数
aws lambda update-function-code \
  --function-name librechat-code-executor-production \
  --image-uri 896005594966.dkr.ecr.us-east-1.amazonaws.com/librechat-code-executor-production:latest

# 等待更新完成
aws lambda wait function-updated \
  --function-name librechat-code-executor-production
```

## 集成到 LibreChat

在 `.env` 文件中添加以下配置:

```bash
CODE_EXECUTION_BACKEND=lambda
AWS_LAMBDA_FUNCTION_NAME=librechat-code-executor-production
AWS_CODE_EXEC_BUCKET=librechat-code-exec-production-896005594966
AWS_CODE_EXEC_REGION=us-east-1

# 如果不使用 IAM role,需要添加:
# AWS_ACCESS_KEY_ID=your_access_key
# AWS_SECRET_ACCESS_KEY=your_secret_key
```

然后重启 LibreChat:
```bash
npm run backend:dev
```

测试代码执行 API:
```bash
curl -X POST http://localhost:3080/api/code-execution/health
```

## 故障排除

### Lambda 超时
- 增加 timeout: `LAMBDA_TIMEOUT=600 ./deploy.sh production`
- 优化代码执行时间

### 内存不足
- 增加 memory: `LAMBDA_MEMORY_SIZE=4096 ./deploy.sh production`

### 文件上传失败
- 检查 S3 权限
- 验证 bucket 名称
- 查看 CloudWatch 日志

### 包不可用
- 修改 `lambda/code-executor/requirements.txt`
- 重新构建 Docker 镜像: `./build-lambda.sh production`

## 注意事项

1. **AWS CLI v2 用户必须使用 `--cli-binary-format raw-in-base64-out`**
2. Lambda 最大执行时间是 15 分钟(当前设置 5 分钟)
3. S3 文件会在 1 天后自动删除(生命周期策略)
4. Docker 镜像保留最近 5 个版本
5. 所有执行都被记录到 CloudWatch Logs

## 成本估算

假设:
- 1000 次执行/月
- 平均 3 秒/次
- 2048 MB 内存

**预计月费用**: $5-10 USD

实际成本取决于使用量。查看详细计费:
```bash
aws ce get-cost-and-usage \
  --time-period Start=2026-01-01,End=2026-01-31 \
  --granularity MONTHLY \
  --metrics BlendedCost \
  --filter file://<(echo '{"Dimensions":{"Key":"SERVICE","Values":["AWS Lambda"]}}')
```
