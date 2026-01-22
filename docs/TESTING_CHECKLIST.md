# LibreChat Lambda 集成测试检查清单

## 准备阶段 ✓

- [x] Lambda 函数已部署并测试
- [x] S3 存储桶已创建
- [x] .env 已配置 Lambda 设置
- [ ] 后端依赖已安装
- [ ] 后端服务正在运行

## 快速测试(5 分钟)

### 1. 安装依赖
```bash
cd /home/weixiang_duanmu/LibreChat/api
npm install
```
- [ ] @aws-sdk/client-lambda 已安装

### 2. 启动后端
```bash
cd /home/weixiang_duanmu/LibreChat
npm run backend:dev
```
- [ ] 后端启动无错误
- [ ] 看到 "Lambda client initialized" 日志
- [ ] 看到 "Code execution orchestrator ready" 日志

### 3. 运行自动化测试(在新终端)
```bash
cd /home/weixiang_duanmu/LibreChat
./test-librechat-lambda.sh
```
- [ ] 所有测试通过

## 手动验证(可选,10 分钟)

### 4. API 测试
```bash
# 健康检查
curl -X POST http://localhost:3080/api/code-execution/health | jq .
```
- [ ] 返回 "status": "healthy"
- [ ] 返回 "backend": "lambda"

### 5. 简单代码执行
```bash
curl -X POST http://localhost:3080/api/code/execute \
  -H "Content-Type: application/json" \
  -d '{"code":"print(2+2)","language":"python","sessionId":"test-1"}' | jq .
```
- [ ] 返回 "success": true
- [ ] stdout 包含 "4"

### 6. UI 测试
- [ ] 打开 http://localhost:3080
- [ ] 登录账户
- [ ] 创建新对话
- [ ] 要求 AI:"用 Python 计算 1+1"
- [ ] AI 调用代码执行工具
- [ ] 返回正确结果

## 监控验证(可选,5 分钟)

### 7. CloudWatch 日志
```bash
aws logs tail /aws/lambda/librechat-code-executor-production --since 10m
```
- [ ] 看到执行日志
- [ ] 无错误信息

### 8. S3 文件检查
```bash
aws s3 ls s3://librechat-code-exec-production-896005594966/sessions/
```
- [ ] 看到测试会话目录

## 故障排除

如果遇到问题:

### 后端启动失败
1. 检查 Node.js 版本: `node --version` (需要 >= 18)
2. 清理并重装: `rm -rf node_modules && npm install`
3. 查看详细错误日志

### 健康检查失败
1. 验证 AWS 凭证: `aws sts get-caller-identity`
2. 检查 Lambda 函数: `aws lambda get-function --function-name librechat-code-executor-production`
3. 验证 .env 配置: `grep CODE_EXECUTION /home/weixiang_duanmu/LibreChat/.env`

### 测试脚本失败
1. 确认 jq 已安装: `jq --version`
2. 确认后端正在运行: `curl http://localhost:3080`
3. 逐个运行手动测试命令

### Lambda 调用失败
1. 查看 CloudWatch 日志
2. 检查 IAM 权限
3. 验证区域设置正确

## 下一步

测试通过后:
- [ ] 阅读完整测试文档: docs/deployment/librechat-lambda-testing.md
- [ ] 配置 CloudWatch 告警
- [ ] 测试更多复杂场景
- [ ] 进行性能测试
- [ ] 准备生产部署

---

**开始测试**: 从第 1 步开始,逐步完成每个检查项!
