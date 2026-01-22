# LibreChat Lambda 测试快速开始指南

## 🎯 目标

验证 LibreChat 能够成功调用 AWS Lambda 进行代码执行。

## ✅ 当前状态

根据你的配置文件,以下内容已经完成:

- ✅ Lambda 函数已部署: `librechat-code-executor-production`
- ✅ S3 存储桶已创建: `librechat-code-exec-production-896005594966`
- ✅ `.env` 已正确配置 Lambda 后端
- ✅ Lambda 函数已通过独立测试

## 📋 测试步骤

### 步骤 1: 安装依赖并启动后端

```bash
# 进入 API 目录
cd /home/weixiang_duanmu/LibreChat/api

# 确认 AWS SDK 已安装
npm list @aws-sdk/client-lambda

# 如果未安装,运行:
npm install

# 启动后端(开发模式)
cd /home/weixiang_duanmu/LibreChat
npm run backend:dev
```

**预期输出**:
在后端启动日志中,你应该看到类似这样的信息:
```
✓ Lambda client initialized
✓ Code execution orchestrator ready (backend: lambda)
Server listening on port 3080
```

### 步骤 2: 运行自动化测试套件

在**另一个终端**中运行:

```bash
cd /home/weixiang_duanmu/LibreChat
./test-librechat-lambda.sh
```

这个脚本会自动测试:
1. ✅ 健康检查
2. ✅ 简单 Python 代码执行
3. ✅ NumPy/Pandas 数据处理
4. ✅ Matplotlib 图表生成
5. ✅ 错误处理
6. ✅ R 语言执行
7. ✅ 多文件输出
8. ✅ 超时处理

**预期结果**: 所有测试通过 ✓

### 步骤 3: 手动 API 测试(可选)

如果自动化测试失败,可以逐个手动测试:

#### 3.1 健康检查

```bash
curl -X POST http://localhost:3080/api/code-execution/health | jq .
```

**预期响应**:
```json
{
  "status": "healthy",
  "backend": "lambda",
  "lambda": {
    "functionName": "librechat-code-executor-production",
    "region": "us-east-1"
  }
}
```

#### 3.2 简单代码执行

```bash
curl -X POST http://localhost:3080/api/code/execute \
  -H "Content-Type: application/json" \
  -d '{
    "code": "print(\"Hello from Lambda!\")\nprint(2 + 2)",
    "language": "python",
    "sessionId": "manual-test-1"
  }' | jq .
```

**预期响应**:
```json
{
  "success": true,
  "stdout": "Hello from Lambda!\n4\n",
  "stderr": "",
  "exitCode": 0,
  "files": []
}
```

#### 3.3 图表生成测试

```bash
curl -X POST http://localhost:3080/api/code/execute \
  -H "Content-Type: application/json" \
  -d '{
    "code": "import matplotlib\\nmatplotlib.use(\"Agg\")\\nimport matplotlib.pyplot as plt\\nimport numpy as np\\nx = np.linspace(0, 10, 100)\\ny = np.sin(x)\\nplt.plot(x, y)\\nplt.savefig(\"sine.png\")\\nprint(\"Plot saved!\")",
    "language": "python",
    "sessionId": "manual-test-2"
  }' | jq .
```

**预期**: 响应中 `files` 数组包含 `sine.png`

### 步骤 4: 通过 LibreChat UI 测试

1. 打开浏览器访问 LibreChat UI (通常是 `http://localhost:3080`)
2. 登录或创建账户
3. 创建新对话,选择支持工具调用的模型(如 GPT-4, Claude)
4. 测试以下场景:

#### 测试场景 A: 简单计算
```
用户: 请用 Python 计算 1 到 100 的平方和
```

**预期**: AI 自动调用代码执行工具,返回结果 `338350`

#### 测试场景 B: 数据可视化
```
用户: 生成 100 个正态分布的随机数,计算统计信息并绘制直方图
```

**预期**:
- AI 编写 Python 代码
- 调用 Lambda 执行
- 返回统计结果(均值、标准差等)
- 生成并显示直方图

#### 测试场景 C: 数据分析
```
用户: 创建一个包含日期和销售数据的 DataFrame,计算每月总销售额
```

**预期**: AI 使用 Pandas 处理数据并返回结果

### 步骤 5: 监控和验证

#### 5.1 查看 CloudWatch 日志

```bash
# 实时查看 Lambda 执行日志
aws logs tail /aws/lambda/librechat-code-executor-production --follow

# 或查看最近 10 分钟的日志
aws logs tail /aws/lambda/librechat-code-executor-production --since 10m
```

#### 5.2 检查 S3 存储

```bash
# 列出会话文件
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/

# 查看特定会话的文件
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/manual-test-1/ --recursive
```

#### 5.3 查看 CloudWatch 指标

```bash
# 查看最近 1 小时的调用次数
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Invocations \
  --dimensions Name=FunctionName,Value=librechat-code-executor-production \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum
```

## 🔧 故障排除

### 问题 1: "Health check failed"

**可能原因**:
- 后端未启动
- .env 配置错误
- AWS 凭证问题

**解决方法**:
```bash
# 1. 检查后端是否运行
curl http://localhost:3080

# 2. 验证 .env 配置
grep "CODE_EXECUTION_BACKEND\|AWS_LAMBDA_FUNCTION_NAME\|AWS_CODE_EXEC" /home/weixiang_duanmu/LibreChat/.env

# 3. 测试 AWS 凭证
aws sts get-caller-identity

# 4. 测试 Lambda 函数
aws lambda get-function --function-name librechat-code-executor-production
```

### 问题 2: "AWS credentials not found"

**解决方法**:
```bash
# 方法 A: 使用 AWS CLI 配置
aws configure

# 方法 B: 在 .env 中添加
AWS_ACCESS_KEY_ID=your_access_key_id
AWS_SECRET_ACCESS_KEY=your_secret_access_key

# 方法 C: 使用 IAM role (EC2 实例)
# 无需额外配置,自动从实例元数据获取
```

### 问题 3: "Module not found" 错误

**解决方法**:
```bash
cd /home/weixiang_duanmu/LibreChat/api
npm install @aws-sdk/client-lambda
npm install @aws-sdk/client-s3
```

### 问题 4: Lambda 函数调用失败

**检查步骤**:
```bash
# 1. 查看 Lambda 日志
aws logs tail /aws/lambda/librechat-code-executor-production --since 5m

# 2. 测试 Lambda 直接调用
cd /home/weixiang_duanmu/LibreChat/lambda/code-executor
./test-lambda.sh librechat-code-executor-production

# 3. 检查 IAM 权限
aws iam get-role --role-name LibreChatCodeExecutorRole-production

# 4. 查看后端日志
# 在运行 npm run backend:dev 的终端中查找错误信息
```

### 问题 5: 文件上传/下载失败

**检查步骤**:
```bash
# 1. 验证 S3 bucket 存在
aws s3 ls s3://librechat-code-exec-production-896005594966/

# 2. 测试文件上传
echo "test" > /tmp/test.txt
aws s3 cp /tmp/test.txt s3://librechat-code-exec-production-896005594966/test/

# 3. 测试文件下载
aws s3 cp s3://librechat-code-exec-production-896005594966/test/test.txt /tmp/test-download.txt

# 4. 检查 IAM 权限
aws iam simulate-principal-policy \
  --policy-source-arn $(aws iam get-role --role-name LibreChatCodeExecutorRole-production --query 'Role.Arn' --output text) \
  --action-names s3:PutObject s3:GetObject s3:ListBucket \
  --resource-arns "arn:aws:s3:::librechat-code-exec-production-896005594966/*"
```

## 📊 成功标准

系统正常工作的标志:

- ✅ 健康检查返回 `"status": "healthy"`
- ✅ 简单代码执行成功,返回正确输出
- ✅ 数据处理库(NumPy, Pandas)可用
- ✅ 图表生成成功,文件上传到 S3
- ✅ 错误正确捕获和报告
- ✅ AI Agent 能够自动调用代码执行工具
- ✅ CloudWatch 日志显示成功的执行记录
- ✅ S3 中可以看到生成的文件

## 📚 更多资源

- **详细测试指南**: [docs/deployment/librechat-lambda-testing.md](docs/deployment/librechat-lambda-testing.md)
- **部署文档**: [docs/deployment/lambda-code-execution.md](docs/deployment/lambda-code-execution.md)
- **迁移指南**: [docs/deployment/migration-guide.md](docs/deployment/migration-guide.md)
- **Lambda 测试**: [lambda/code-executor/TESTING.md](lambda/code-executor/TESTING.md)

## 🎉 下一步

一旦所有测试通过:

1. **生产环境部署**: 按照部署文档在生产环境部署
2. **监控设置**: 配置 CloudWatch 告警和 SNS 通知
3. **性能优化**: 根据使用情况调整 Lambda 内存和超时
4. **安全加固**: 实施 VPC 隔离和用户授权
5. **用户培训**: 向团队介绍新功能

---

**祝测试顺利! 🚀**

如有问题,请查看:
- CloudWatch 日志
- 后端启动日志
- 测试脚本输出
- 故障排除部分
