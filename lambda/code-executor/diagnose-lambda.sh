#!/bin/bash

echo "========================================="
echo "Lambda Function Diagnostic Tool"
echo "========================================="
echo ""

# 检查 AWS CLI 版本
echo "1. Checking AWS CLI version..."
aws --version
echo ""

# 检查 AWS 凭证
echo "2. Checking AWS credentials..."
aws sts get-caller-identity 2>&1
if [ $? -ne 0 ]; then
  echo "❌ AWS credentials not configured properly"
  echo "Run: aws configure"
  exit 1
fi
echo ""

# 列出所有 Lambda 函数
echo "3. Listing all Lambda functions..."
echo "Functions containing 'librechat' or 'code':"
aws lambda list-functions \
  --query 'Functions[?contains(FunctionName, `librechat`) || contains(FunctionName, `code`)].{Name:FunctionName,Runtime:Runtime,Status:State}' \
  --output table 2>&1
echo ""

# 尝试获取具体函数信息
FUNCTION_NAME="${1:-librechat-code-executor-production}"
echo "4. Checking function: $FUNCTION_NAME"
aws lambda get-function --function-name $FUNCTION_NAME 2>&1 | head -20
FUNCTION_EXISTS=$?
echo ""

if [ $FUNCTION_EXISTS -ne 0 ]; then
  echo "❌ Function '$FUNCTION_NAME' not found!"
  echo ""
  echo "Possible issues:"
  echo "  - Function hasn't been deployed yet"
  echo "  - Function name is different"
  echo "  - Wrong AWS region"
  echo ""
  echo "Current region: $(aws configure get region)"
  echo ""
  echo "To deploy, run:"
  echo "  cd infrastructure/scripts"
  echo "  ./deploy.sh"
  echo ""
  exit 1
fi

# 简单调用测试
echo "5. Testing simple invocation..."
cat > /tmp/diagnose-payload.json << 'EOF'
{
  "code": "print('Hello from Lambda')",
  "language": "python",
  "session_id": "diagnose-test"
}
EOF

echo "Invoking with payload:"
cat /tmp/diagnose-payload.json | jq .
echo ""

aws lambda invoke \
  --function-name $FUNCTION_NAME \
  --cli-binary-format raw-in-base64-out \
  --payload file:///tmp/diagnose-payload.json \
  /tmp/diagnose-response.json 2>&1

INVOKE_STATUS=$?
echo ""

if [ $INVOKE_STATUS -eq 0 ]; then
  echo "✅ Invocation successful"
  echo ""
  echo "Response:"
  if command -v jq &> /dev/null; then
    cat /tmp/diagnose-response.json | jq .
  else
    cat /tmp/diagnose-response.json
  fi
  echo ""

  # 检查执行结果
  SUCCESS=$(cat /tmp/diagnose-response.json | jq -r '.success // "unknown"' 2>/dev/null)
  if [ "$SUCCESS" = "true" ]; then
    echo "✅ Lambda function is working correctly!"
    echo ""
    echo "Stdout:"
    cat /tmp/diagnose-response.json | jq -r '.stdout // "N/A"' 2>/dev/null
  elif [ "$SUCCESS" = "false" ]; then
    echo "⚠️  Lambda invoked but execution failed"
    echo ""
    echo "Error:"
    cat /tmp/diagnose-response.json | jq -r '.error // "Unknown error"' 2>/dev/null
  else
    echo "⚠️  Unexpected response format"
  fi
else
  echo "❌ Invocation failed"
  echo ""
  echo "This could mean:"
  echo "  - No permission to invoke the function"
  echo "  - Function is in error state"
  echo "  - Network connectivity issues"
  echo ""

  if [ -f /tmp/diagnose-response.json ]; then
    echo "Response file content:"
    cat /tmp/diagnose-response.json
  fi
fi

echo ""
echo "========================================="
echo "Diagnostic complete"
echo "========================================="
echo ""

# 清理
# rm -f /tmp/diagnose-payload.json /tmp/diagnose-response.json
