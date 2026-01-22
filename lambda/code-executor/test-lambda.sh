#!/bin/bash

# Lambda 函数测试脚本
# 用法: ./test-lambda.sh [function-name] [environment]

set -e

# 配置
FUNCTION_NAME="${1:-librechat-code-executor-production}"
ENVIRONMENT="${2:-production}"
SESSION_ID="test-$(date +%s)"

# AWS CLI v2 需要这个参数
CLI_BINARY_FORMAT="--cli-binary-format raw-in-base64-out"

echo "========================================="
echo "Lambda Function Test Suite"
echo "========================================="
echo "Function: $FUNCTION_NAME"
echo "Environment: $ENVIRONMENT"
echo "Session ID: $SESSION_ID"
echo "========================================="
echo ""

# 测试 1: 基础 Python 执行
echo "Test 1: Basic Python Execution"
echo "-----------------------------------"
cat > /tmp/test1-payload.json << 'EOF'
{
  "code": "print('Hello from Lambda!')\nprint('Python is working!')",
  "language": "python",
  "session_id": "test-basic"
}
EOF

echo "Invoking Lambda function..."
aws lambda invoke \
  $CLI_BINARY_FORMAT \
  --function-name $FUNCTION_NAME \
  --payload file:///tmp/test1-payload.json \
  /tmp/test1-response.json 2>&1 | tee /tmp/test1-invoke.log

INVOKE_STATUS=$?
echo ""
echo "Invocation exit code: $INVOKE_STATUS"

if [ $INVOKE_STATUS -eq 0 ]; then
  echo "✅ Lambda invocation successful"
  echo "Response:"
  cat /tmp/test1-response.json | jq . 2>/dev/null || cat /tmp/test1-response.json
else
  echo "❌ Lambda invocation failed"
  echo "Error details:"
  cat /tmp/test1-invoke.log
  if [ -f /tmp/test1-response.json ]; then
    echo "Response file content:"
    cat /tmp/test1-response.json
  fi
fi
echo ""

# 测试 2: NumPy 和 Pandas
echo "Test 2: Data Science Packages"
echo "-----------------------------------"
cat > /tmp/test2-payload.json << 'EOF'
{
  "code": "import numpy as np\nimport pandas as pd\nimport matplotlib\nimport scipy\nimport sklearn\n\nprint(f'NumPy version: {np.__version__}')\nprint(f'Pandas version: {pd.__version__}')\nprint(f'Matplotlib version: {matplotlib.__version__}')\nprint(f'SciPy version: {scipy.__version__}')\nprint(f'Scikit-learn version: {sklearn.__version__}')\n\n# 简单计算\ndata = np.array([1, 2, 3, 4, 5])\nprint(f'\\nArray sum: {data.sum()}')\nprint(f'Array mean: {data.mean()}')",
  "language": "python",
  "session_id": "test-packages"
}
EOF

aws lambda invoke \
  $CLI_BINARY_FORMAT \
  --function-name $FUNCTION_NAME \
  --payload file:///tmp/test2-payload.json \
  /tmp/test2-response.json > /dev/null 2>&1

if [ $? -eq 0 ]; then
  SUCCESS=$(cat /tmp/test2-response.json | jq -r '.success')
  if [ "$SUCCESS" = "true" ]; then
    echo "✅ Packages test successful"
    echo "Output:"
    cat /tmp/test2-response.json | jq -r '.stdout'
    echo ""
    echo "Execution time: $(cat /tmp/test2-response.json | jq -r '.duration')ms"
  else
    echo "❌ Execution failed"
    cat /tmp/test2-response.json | jq -r '.error'
  fi
else
  echo "❌ Lambda invocation failed"
fi
echo ""

# 测试 3: 错误处理
echo "Test 3: Error Handling"
echo "-----------------------------------"
cat > /tmp/test3-payload.json << 'EOF'
{
  "code": "import sys\nprint('This will succeed')\nraise ValueError('Intentional error for testing')",
  "language": "python",
  "session_id": "test-error"
}
EOF

aws lambda invoke \
  $CLI_BINARY_FORMAT \
  --function-name $FUNCTION_NAME \
  --payload file:///tmp/test3-payload.json \
  /tmp/test3-response.json > /dev/null 2>&1

if [ $? -eq 0 ]; then
  SUCCESS=$(cat /tmp/test3-response.json | jq -r '.success')
  EXIT_CODE=$(cat /tmp/test3-response.json | jq -r '.exitCode')

  if [ "$SUCCESS" = "true" ] && [ "$EXIT_CODE" != "0" ]; then
    echo "✅ Error handling working correctly"
    echo "Exit code: $EXIT_CODE"
    echo "Stderr (first 3 lines):"
    cat /tmp/test3-response.json | jq -r '.stderr' | head -3
  else
    echo "⚠️  Unexpected result"
    cat /tmp/test3-response.json | jq .
  fi
else
  echo "❌ Lambda invocation failed"
fi
echo ""

# 测试 4: 文件生成
echo "Test 4: File Generation"
echo "-----------------------------------"
cat > /tmp/test4-payload.json << 'EOF'
{
  "code": "# 生成文本文件\nwith open('output.txt', 'w') as f:\n    f.write('Hello from Lambda!\\n')\n    f.write('File generation test\\n')\n\n# 生成 CSV\nimport pandas as pd\ndf = pd.DataFrame({'A': [1, 2, 3], 'B': [4, 5, 6]})\ndf.to_csv('data.csv', index=False)\n\nprint('Files created successfully')\nprint(f'output.txt size: {len(open(\"output.txt\").read())} bytes')\nprint(f'data.csv size: {len(open(\"data.csv\").read())} bytes')",
  "language": "python",
  "session_id": "test-files"
}
EOF

aws lambda invoke \
  $CLI_BINARY_FORMAT \
  --function-name $FUNCTION_NAME \
  --payload file:///tmp/test4-payload.json \
  /tmp/test4-response.json > /dev/null 2>&1

if [ $? -eq 0 ]; then
  SUCCESS=$(cat /tmp/test4-response.json | jq -r '.success')
  if [ "$SUCCESS" = "true" ]; then
    FILE_COUNT=$(cat /tmp/test4-response.json | jq '.files | length')
    echo "✅ File generation successful"
    echo "Files created: $FILE_COUNT"
    echo "File details:"
    cat /tmp/test4-response.json | jq -r '.files[] | "  - \(.name) (\(.size) bytes, id: \(.id))"'
  else
    echo "❌ File generation failed"
    cat /tmp/test4-response.json | jq -r '.error'
  fi
else
  echo "❌ Lambda invocation failed"
fi
echo ""

# 测试 5: 图表生成
echo "Test 5: Plot Generation"
echo "-----------------------------------"
cat > /tmp/test5-payload.json << 'EOF'
{
  "code": "import matplotlib.pyplot as plt\nimport numpy as np\n\n# 创建简单的图表\nx = np.linspace(0, 10, 100)\ny = np.sin(x)\n\nplt.figure(figsize=(10, 6))\nplt.plot(x, y, 'b-', linewidth=2)\nplt.title('Sine Wave Test', fontsize=16)\nplt.xlabel('X', fontsize=12)\nplt.ylabel('Y', fontsize=12)\nplt.grid(True, alpha=0.3)\nplt.savefig('sine_wave.png', dpi=100, bbox_inches='tight')\n\nprint('Plot saved successfully')\nimport os\nprint(f'File size: {os.path.getsize(\"sine_wave.png\")} bytes')",
  "language": "python",
  "session_id": "test-plot"
}
EOF

aws lambda invoke \
  $CLI_BINARY_FORMAT \
  --function-name $FUNCTION_NAME \
  --payload file:///tmp/test5-payload.json \
  /tmp/test5-response.json > /dev/null 2>&1

if [ $? -eq 0 ]; then
  SUCCESS=$(cat /tmp/test5-response.json | jq -r '.success')
  if [ "$SUCCESS" = "true" ]; then
    echo "✅ Plot generation successful"
    cat /tmp/test5-response.json | jq -r '.stdout'
    echo ""
    echo "Generated files:"
    cat /tmp/test5-response.json | jq -r '.files[] | "  - \(.name) (\(.size) bytes)"'
  else
    echo "❌ Plot generation failed"
    cat /tmp/test5-response.json | jq -r '.error'
  fi
else
  echo "❌ Lambda invocation failed"
fi
echo ""

# 测试 6: 执行时间测试
echo "Test 6: Performance Test"
echo "-----------------------------------"
cat > /tmp/test6-payload.json << 'EOF'
{
  "code": "import time\nimport numpy as np\n\nstart = time.time()\n\n# 执行一些计算\nfor i in range(100):\n    arr = np.random.rand(1000, 1000)\n    result = np.linalg.norm(arr)\n\nend = time.time()\n\nprint(f'Computation completed in {end - start:.2f} seconds')",
  "language": "python",
  "session_id": "test-perf"
}
EOF

aws lambda invoke \
  $CLI_BINARY_FORMAT \
  --function-name $FUNCTION_NAME \
  --payload file:///tmp/test6-payload.json \
  /tmp/test6-response.json > /dev/null 2>&1

if [ $? -eq 0 ]; then
  SUCCESS=$(cat /tmp/test6-response.json | jq -r '.success')
  if [ "$SUCCESS" = "true" ]; then
    echo "✅ Performance test successful"
    DURATION=$(cat /tmp/test6-response.json | jq -r '.duration')
    echo "Lambda execution time: ${DURATION}ms"
    cat /tmp/test6-response.json | jq -r '.stdout'
  else
    echo "❌ Performance test failed"
    cat /tmp/test6-response.json | jq -r '.error'
  fi
else
  echo "❌ Lambda invocation failed"
fi
echo ""

# 汇总
echo "========================================="
echo "Test Suite Complete"
echo "========================================="
echo ""
echo "To view CloudWatch logs:"
echo "aws logs tail /aws/lambda/$FUNCTION_NAME --follow"
echo ""
echo "To clean up test files:"
echo "rm /tmp/test*-payload.json /tmp/test*-response.json"
