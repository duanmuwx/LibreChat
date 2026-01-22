# LibreChat Lambda 集成测试指南

## 概述

本指南用于测试 LibreChat 与 AWS Lambda 代码执行后端的完整集成。

## 前置条件

✅ Lambda 函数已部署并测试通过
✅ S3 存储桶已创建并配置
✅ AWS 凭证已配置
⬜ LibreChat 后端已配置 Lambda 集成
⬜ LibreChat 服务正常运行

## 配置步骤

### 1. 配置环境变量

编辑 `.env` 文件,添加或更新以下配置:

```bash
# 代码执行后端类型
CODE_EXECUTION_BACKEND=lambda

# Lambda 配置
AWS_LAMBDA_FUNCTION_NAME=librechat-code-executor-production
AWS_CODE_EXEC_BUCKET=librechat-code-exec-production-896005594966
AWS_CODE_EXEC_REGION=us-east-1
CODE_EXEC_TIMEOUT=300000

# 并发和限流
AWS_LAMBDA_MAX_CONCURRENT=10
CODE_EXEC_RATE_LIMIT=100

# AWS 凭证(如果不使用 IAM role)
# AWS_ACCESS_KEY_ID=your_access_key_id
# AWS_SECRET_ACCESS_KEY=your_secret_access_key
```

### 2. 安装依赖

确保已安装 AWS SDK:

```bash
cd api
npm install
```

验证依赖:

```bash
npm list @aws-sdk/client-lambda
```

应该显示: `@aws-sdk/client-lambda@3.x.x`

### 3. 重启后端服务

```bash
# 开发模式
npm run backend:dev

# 或生产模式
npm run backend
```

## 测试层级

### Level 1: 单元测试

测试各个组件的独立功能。

```bash
cd api

# 测试 Lambda 适配器
npm test -- server/services/Code/__tests__/lambda-adapter.test.js

# 测试编排器
npm test -- server/services/Code/__tests__/orchestrator.test.js

# 测试错误处理
npm test -- server/services/Code/__tests__/errors.test.js

# 运行所有代码执行相关测试
npm test -- server/services/Code
```

**预期结果**: 所有测试通过 ✅

---

### Level 2: API 健康检查

验证 LibreChat 后端能连接到 Lambda。

#### 2.1 基础健康检查

```bash
# 启动后端后,在另一个终端运行:
curl -X POST http://localhost:3080/api/code-execution/health
```

**预期响应**:
```json
{
  "status": "healthy",
  "backend": "lambda",
  "lambda": {
    "functionName": "librechat-code-executor-production",
    "region": "us-east-1"
  },
  "s3": {
    "bucket": "librechat-code-exec-production-896005594966",
    "accessible": true
  }
}
```

#### 2.2 检查后端日志

查看 LibreChat 启动日志,确认 Lambda 客户端初始化成功:

```bash
# 在后端日志中查找:
# ✓ Lambda client initialized
# ✓ Code execution orchestrator ready (backend: lambda)
```

---

### Level 3: 直接 API 调用测试

通过 LibreChat API 直接测试代码执行功能。

创建测试脚本 `test-librechat-lambda.sh`:

```bash
#!/bin/bash

API_URL="http://localhost:3080"
SESSION_ID="test-$(date +%s)"

echo "Testing LibreChat Lambda Integration"
echo "Session ID: $SESSION_ID"
echo ""

# Test 1: Simple Python execution
echo "Test 1: Simple Python Code"
curl -X POST "$API_URL/api/code/execute" \
  -H "Content-Type: application/json" \
  -d "{
    \"code\": \"print('Hello from Lambda!')\nprint(2 + 2)\",
    \"language\": \"python\",
    \"sessionId\": \"$SESSION_ID\"
  }" | jq .

echo -e "\n---\n"

# Test 2: Data processing with numpy/pandas
echo "Test 2: Data Processing"
curl -X POST "$API_URL/api/code/execute" \
  -H "Content-Type: application/json" \
  -d "{
    \"code\": \"import numpy as np\\nimport pandas as pd\\ndata = np.array([1,2,3,4,5])\\nprint('Sum:', data.sum())\\nprint('Mean:', data.mean())\",
    \"language\": \"python\",
    \"sessionId\": \"$SESSION_ID\"
  }" | jq .

echo -e "\n---\n"

# Test 3: Plot generation
echo "Test 3: Plot Generation"
curl -X POST "$API_URL/api/code/execute" \
  -H "Content-Type: application/json" \
  -d "{
    \"code\": \"import matplotlib.pyplot as plt\\nimport numpy as np\\nx = np.linspace(0, 10, 100)\\ny = np.sin(x)\\nplt.plot(x, y)\\nplt.savefig('sine.png')\\nprint('Plot saved!')\",
    \"language\": \"python\",
    \"sessionId\": \"$SESSION_ID\"
  }" | jq .

echo -e "\n---\n"

# Test 4: Error handling
echo "Test 4: Error Handling"
curl -X POST "$API_URL/api/code/execute" \
  -H "Content-Type: application/json" \
  -d "{
    \"code\": \"print('Before error')\\nraise ValueError('Test error')\\nprint('After error')\",
    \"language\": \"python\",
    \"sessionId\": \"$SESSION_ID\"
  }" | jq .

echo -e "\n---\n"
echo "All tests completed!"
```

运行测试:

```bash
chmod +x test-librechat-lambda.sh
./test-librechat-lambda.sh
```

**预期结果**:
- Test 1-3: `success: true`, 有输出
- Test 3: 额外返回 `files` 数组包含 `sine.png`
- Test 4: `success: false`, `stderr` 包含错误信息

---

### Level 4: Agent Tool 集成测试

测试 AI Agent 调用代码执行工具。

#### 4.1 创建测试 Agent

通过 LibreChat UI 或 API 创建一个启用了代码执行工具的 Agent。

#### 4.2 手动 UI 测试

1. 登录 LibreChat
2. 创建新对话,选择支持工具的模型(如 GPT-4, Claude)
3. 测试用例:

**测试 1: 简单计算**
```
用户: 计算 1 到 100 的平方和
```

**预期**: Agent 自动调用代码执行工具,返回结果 338350

**测试 2: 数据分析**
```
用户: 生成 100 个随机数,计算它们的平均值、标准差,并绘制直方图
```

**预期**:
- Agent 编写 Python 代码
- 调用 Lambda 执行
- 返回统计结果
- 生成图表文件链接

**测试 3: 文件上传处理**
```
用户: [上传 CSV 文件] 分析这个文件的数据
```

**预期**: Agent 读取文件,进行数据分析

**测试 4: R 语言**
```
用户: 用 R 语言绘制一个正态分布曲线
```

**预期**:
- Agent 编写 R 代码
- Lambda 执行成功
- 返回图表

#### 4.3 验证文件存储

检查生成的文件是否正确上传到 S3:

```bash
# 列出最近的会话
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/

# 查看特定会话的文件
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/<session-id>/outputs/
```

---

### Level 5: 端到端流程测试

测试完整的用户交互流程。

#### 测试场景 1: 数据科学工作流

```
1. 用户上传数据文件
2. 要求清洗数据
3. 要求进行统计分析
4. 要求生成可视化
5. 要求导出结果
```

**验证点**:
- ✅ 每一步都成功执行
- ✅ 文件正确传递
- ✅ 会话状态保持
- ✅ 输出文件可下载

#### 测试场景 2: 错误恢复

```
1. 提交包含语法错误的代码
2. 查看错误信息
3. 修正后重新提交
4. 验证执行成功
```

**验证点**:
- ✅ 错误信息清晰
- ✅ 不会导致系统崩溃
- ✅ 重试机制正常工作

#### 测试场景 3: 并发执行

```
1. 打开多个浏览器标签
2. 同时提交代码执行请求
3. 验证所有请求都能正常处理
```

**验证点**:
- ✅ 无请求失败
- ✅ 无数据混淆
- ✅ 响应时间合理

---

### Level 6: 性能和压力测试

#### 6.1 响应时间测试

测量不同类型代码的执行时间:

```bash
# 简单计算 (预期 < 2 秒)
time curl -X POST http://localhost:3080/api/code/execute \
  -H "Content-Type: application/json" \
  -d '{"code":"print(2+2)","language":"python","sessionId":"perf-test"}'

# 数据处理 (预期 < 5 秒)
time curl -X POST http://localhost:3080/api/code/execute \
  -H "Content-Type: application/json" \
  -d '{"code":"import pandas as pd; df=pd.DataFrame({\"a\":range(10000)}); print(df.describe())","language":"python","sessionId":"perf-test"}'
```

#### 6.2 并发压力测试

使用 `ab` (Apache Bench) 或 `wrk`:

```bash
# 安装 ab
sudo apt-get install apache2-utils

# 并发 10 个请求
ab -n 10 -c 5 -p test-payload.json -T application/json \
  http://localhost:3080/api/code/execute
```

**预期**:
- 成功率 > 95%
- 平均响应时间 < 5 秒
- 无超时或崩溃

---

### Level 7: 监控和日志验证

#### 7.1 CloudWatch 日志

查看 Lambda 执行日志:

```bash
# 实时日志
aws logs tail /aws/lambda/librechat-code-executor-production --follow

# 最近 30 分钟的日志
aws logs tail /aws/lambda/librechat-code-executor-production --since 30m
```

**检查点**:
- ✅ 无错误日志(除非测试错误场景)
- ✅ 执行时间合理
- ✅ 内存使用正常

#### 7.2 CloudWatch 指标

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

# 错误率
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Errors \
  --dimensions Name=FunctionName,Value=librechat-code-executor-production \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum
```

**预期**:
- Invocations > 0 (有调用)
- Errors = 0 或很低 (< 1%)

#### 7.3 LibreChat 后端日志

检查后端日志中的代码执行相关日志:

```bash
# 查找成功执行日志
grep "Code execution completed" api/logs/backend.log

# 查找错误日志
grep "Code execution failed" api/logs/backend.log

# 查找重试日志
grep "Retrying code execution" api/logs/backend.log
```

---

## 故障排除

### 问题 1: 健康检查失败

**症状**: `/api/code-execution/health` 返回错误

**检查**:
1. 验证 `.env` 配置是否正确
2. 检查 AWS 凭证是否有效
3. 验证 Lambda 函数是否存在
4. 检查网络连接

**解决**:
```bash
# 测试 AWS 凭证
aws sts get-caller-identity

# 测试 Lambda 函数
aws lambda get-function --function-name librechat-code-executor-production

# 测试 S3 访问
aws s3 ls s3://librechat-code-exec-production-896005594966/
```

### 问题 2: 代码执行超时

**症状**: 请求超时,无响应

**检查**:
1. 查看 CloudWatch 日志确认 Lambda 是否被调用
2. 检查代码是否包含死循环
3. 验证 `CODE_EXEC_TIMEOUT` 设置

**解决**:
```bash
# 增加超时时间(在 .env 中)
CODE_EXEC_TIMEOUT=600000  # 10 分钟
```

### 问题 3: 文件上传失败

**症状**: 生成的图表或文件无法访问

**检查**:
1. 验证 S3 bucket 权限
2. 检查文件是否真的生成
3. 查看 CloudWatch 日志

**解决**:
```bash
# 检查 S3 中的文件
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/ --recursive

# 检查 IAM 权限
aws iam get-role --role-name LibreChatCodeExecutorRole-production
```

### 问题 4: Agent 不调用工具

**症状**: AI Agent 没有使用代码执行工具

**检查**:
1. 确认 Agent 配置中启用了代码执行工具
2. 检查模型是否支持工具调用
3. 验证工具注册是否成功

**解决**:
- 在对话中明确要求:"请使用代码执行工具计算..."
- 检查后端日志确认工具是否注册
- 尝试不同的 AI 模型

---

## 测试检查清单

### 功能测试
- [ ] 简单 Python 代码执行
- [ ] NumPy/Pandas 数据处理
- [ ] Matplotlib 图表生成
- [ ] R 语言执行
- [ ] 错误处理和报告
- [ ] 文件上传到 S3
- [ ] 文件下载/访问
- [ ] 会话管理
- [ ] 多文件处理

### 集成测试
- [ ] Agent 工具调用
- [ ] 多轮对话中的代码执行
- [ ] 文件在对话中的传递
- [ ] 错误重试机制
- [ ] 降级到外部 API(如配置)

### 性能测试
- [ ] 冷启动时间 (< 3 秒)
- [ ] 热启动时间 (< 1 秒)
- [ ] 并发执行 (10+ 请求)
- [ ] 大文件处理 (> 1MB)
- [ ] 长时间运行代码 (> 1 分钟)

### 安全测试
- [ ] 恶意代码隔离
- [ ] 文件访问权限
- [ ] 会话隔离
- [ ] 资源限制(内存/时间)
- [ ] 敏感数据不泄露

### 监控测试
- [ ] CloudWatch 日志记录
- [ ] 指标上报正常
- [ ] 告警配置有效
- [ ] 成本跟踪可用

---

## 生产就绪检查

在部署到生产前,确认:

- [ ] 所有测试通过
- [ ] 性能满足要求
- [ ] 监控和告警已配置
- [ ] 备份和恢复流程已测试
- [ ] 文档已更新
- [ ] 团队已培训
- [ ] 回滚计划已准备
- [ ] 安全审查已完成

---

## 下一步

1. **初次测试**: 运行 Level 1-3 确保基础功能正常
2. **集成验证**: 运行 Level 4-5 验证完整流程
3. **性能优化**: 根据 Level 6 结果调优配置
4. **持续监控**: 设置 Level 7 的监控和告警
5. **生产部署**: 完成生产就绪检查后上线

---

**版本**: 1.0
**最后更新**: 2026-01-21
**维护者**: LibreChat Team
