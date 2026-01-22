# 在 LibreChat 中使用 AWS Bedrock 创建 Agent 的完整指南

## 前提条件

您的 LibreChat 已经正确配置了 AWS Bedrock。以下是已验证的配置:

### 1. 环境变量 (.env)
```bash
ENDPOINTS=bedrock
BEDROCK_AWS_DEFAULT_REGION=us-east-1
BEDROCK_AWS_ACCESS_KEY_ID=AKIA5BHQYL5LLUKB7BXK
BEDROCK_AWS_SECRET_ACCESS_KEY=****(已配置)
BEDROCK_AWS_MODELS=amazon.nova-pro-v1:0,amazon.nova-lite-v1:0,amazon.nova-micro-v1:0
```

### 2. LibreChat YAML 配置
```yaml
endpoints:
  bedrock:
    streamRate: 20
    titleModel: 'amazon.nova-lite-v1:0'
    titleConvo: true
```

## 在 UI 中创建 Agent 的步骤

### 步骤 1: 确保服务器正在运行

```bash
# 检查 LibreChat 是否运行
curl http://localhost:3095/api/config

# 或者重启服务器以加载最新配置
npm run backend:dev
```

### 步骤 2: 登录 LibreChat

1. 访问: http://localhost:3095
2. 使用您的账户登录

### 步骤 3: 创建新 Agent

#### 方法 A: 通过侧边栏

1. 点击左侧边栏的 **"Agents"** 图标
2. 点击 **"+"** 按钮或 **"Create New Agent"**
3. 进入 Agent 配置面板

#### 方法 B: 通过对话界面

1. 在对话界面顶部,点击模型选择下拉菜单
2. 选择 **"Agents"** 选项
3. 点击 **"Create Agent"**

### 步骤 4: 配置 Agent

#### 基本信息
- **Name**: 输入 "Code Test Agent" (或您想要的名称)
- **Description**: (可选) 描述 Agent 的用途

#### 选择提供商和模型

1. **Provider (提供商)** 下拉菜单:
   - 寻找并选择 **"AWS Bedrock"** 或 **"bedrock"**
   - 这个选项应该会出现在提供商列表中

2. **Model (模型)** 下拉菜单:
   - 选择以下 Amazon Nova 模型之一:
     - `amazon.nova-pro-v1:0` - 最强大的模型
     - `amazon.nova-lite-v1:0` - 平衡性能和成本
     - `amazon.nova-micro-v1:0` - 快速轻量级模型

#### 高级设置 (可选)

1. **Instructions (指令)**:
   ```
   You are a helpful coding assistant. Help users with programming tasks,
   debugging, and code explanations.
   ```

2. **Model Parameters (模型参数)**:
   - Temperature: 0.7 (创造性) 或 0.3 (更精确)
   - Max Tokens: 4096

3. **Capabilities (能力)**:
   - ✅ Execute Code (代码执行)
   - ✅ File Search (文件搜索)
   - ✅ Tools (工具)

### 步骤 5: 保存 Agent

点击 **"Save"** 或 **"Create"** 按钮保存您的 Agent。

## 故障排除

### 问题 1: 在提供商列表中看不到 "AWS Bedrock"

**解决方案:**

1. 检查环境变量是否正确设置:
   ```bash
   grep "ENDPOINTS" .env
   grep "BEDROCK" .env
   ```

2. 重启 LibreChat 服务器:
   ```bash
   # 停止服务器 (Ctrl+C)
   # 然后重新启动
   npm run backend:dev
   ```

3. 清除浏览器缓存并刷新页面 (Ctrl+Shift+R 或 Cmd+Shift+R)

### 问题 2: 选择 Bedrock 后没有模型显示

**解决方案:**

1. 验证 AWS 凭证是否有效:
   ```bash
   node test-bedrock-config.js
   ```

2. 确认 `BEDROCK_AWS_MODELS` 环境变量设置正确

3. 检查 AWS IAM 权限是否包括:
   - `bedrock:InvokeModel`
   - `bedrock:InvokeModelWithResponseStream`
   - `bedrock:ListFoundationModels`

### 问题 3: Agent 创建成功但无法使用

**解决方案:**

1. 检查后端日志:
   ```bash
   # 查看最近的错误
   tail -f api/logs/error.log
   ```

2. 验证 AWS 区域设置:
   ```bash
   echo $BEDROCK_AWS_DEFAULT_REGION
   # 应该输出: us-east-1
   ```

3. 测试 AWS 连接:
   ```bash
   # 使用 AWS CLI 测试 Bedrock 访问
   aws bedrock list-foundation-models --region us-east-1
   ```

## 验证 Agent 是否工作

创建 Agent 后,测试它:

1. 在对话界面选择您创建的 "Code Test Agent"
2. 发送测试消息:
   ```
   请帮我写一个 Python 函数来计算斐波那契数列
   ```
3. 验证 Agent 是否使用 AWS Bedrock 的 Amazon Nova 模型回复

## API 端点验证

您可以使用以下 curl 命令验证 Bedrock 端点:

```bash
# 检查可用端点
curl -s http://localhost:3095/api/endpoints | jq '.bedrock'

# 预期输出:
# {
#   "userProvide": false,
#   "order": 0
# }
```

## 可用的 Amazon Nova 模型

根据您的配置,以下模型可用:

1. **amazon.nova-pro-v1:0**
   - 最强大的 Nova 模型
   - 适合复杂任务和推理
   - 支持多模态输入

2. **amazon.nova-lite-v1:0**
   - 平衡性能和成本
   - 适合大多数日常任务
   - 快速响应

3. **amazon.nova-micro-v1:0**
   - 最快最轻量级
   - 适合简单任务和快速响应
   - 成本最低

## 其他支持的 Bedrock 模型

您可以通过修改 `.env` 文件添加其他 Bedrock 模型:

```bash
# 添加 Anthropic Claude 模型
BEDROCK_AWS_MODELS=amazon.nova-pro-v1:0,amazon.nova-lite-v1:0,anthropic.claude-3-5-sonnet-20240620-v1:0,anthropic.claude-3-haiku-20240307-v1:0

# 添加 Meta Llama 模型
BEDROCK_AWS_MODELS=amazon.nova-pro-v1:0,meta.llama3-1-70b-instruct-v1:0,meta.llama3-1-8b-instruct-v1:0
```

完整的 Bedrock 模型 ID 列表: https://docs.aws.amazon.com/bedrock/latest/userguide/model-ids.html

## 总结

您的 LibreChat 已经正确配置了 AWS Bedrock。当您创建 Agent 时:

1. ✅ 在 Provider 下拉菜单中选择 **"AWS Bedrock"**
2. ✅ 在 Model 下拉菜单中选择 Amazon Nova 模型
3. ✅ 配置其他设置并保存

如果遇到任何问题,请参考故障排除部分或检查服务器日志。
