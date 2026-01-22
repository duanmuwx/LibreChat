# 如何在 LibreChat 界面中使用代码执行功能

根据您的配置,代码执行功能已经启用。以下是在界面中找到和使用它的几种方法:

---

## 🔍 方法 1: 在对话中直接启用工具 (推荐 - 最简单)

### 步骤:

1. **刷新浏览器页面** (确保加载最新配置)

2. **开始新对话**
   - 点击左上角的 "+" 或 "New Chat" 按钮

3. **选择模型**
   - 在模型选择下拉菜单中,选择 **Bedrock**
   - 然后选择 `amazon.nova-pro-v1:0` 或 `amazon.nova-lite-v1:0`

4. **查找工具图标** (在聊天输入框附近)

   寻找以下可能的位置:

   **位置 A**: 输入框上方的工具栏
   ```
   ┌─────────────────────────────────────┐
   │  [Model: Bedrock Nova]  🔧 [Tools]  │  ← 这里!
   ├─────────────────────────────────────┤
   │  Type a message...                  │
   └─────────────────────────────────────┘
   ```

   **位置 B**: 输入框左侧的图标按钮
   ```
   ┌─────────────────────────────────────┐
   │ 🔧  Type a message...           [>] │  ← 这里!
   └─────────────────────────────────────┘
   ```

   **位置 C**: 点击输入框内的 "+" 或 "附件" 图标
   ```
   ┌─────────────────────────────────────┐
   │ [+] Type a message...           [>] │  ← 点击 +
   └─────────────────────────────────────┘
   ```

   **位置 D**: 右上角的设置/选项菜单
   ```
   [Bedrock Nova]  [⋮ 更多选项]  ← 点击这里
                    ↓
           ┌──────────────────┐
           │ 🔧 Tools          │
           │ ⚙️ Settings       │
           └──────────────────┘
   ```

5. **启用 Code Interpreter**
   - 在工具列表中找到 "Code Interpreter" 或 "Execute Code"
   - 点击启用/勾选它
   - 应该显示 ✓ 已认证 或 ✓ Configured

6. **测试**
   发送消息:
   ```
   请计算 1 到 100 的和,并用 Python 验证结果
   ```

   AI 应该:
   - 写代码
   - **自动执行**
   - 显示结果: 5050

---

## 🤖 方法 2: 通过 Agents 界面

### 如果您的界面有 Agents 功能:

1. **查找 Agents 入口**

   可能的位置:

   **A. 顶部导航栏**
   ```
   [Chat] [Agents] [Presets] [Settings]
           ↑
         点这里
   ```

   **B. 左侧边栏**
   ```
   [+ New Chat]
   [💬 Conversations]
   [🤖 Agents]  ← 这里
   [📚 Prompts]
   ```

   **C. 下拉菜单**
   ```
   [New Chat ▼]
      ↓
   ┌──────────────┐
   │ New Chat     │
   │ New Agent    │  ← 这里
   │ New Preset   │
   └──────────────┘
   ```

2. **创建 Agent**
   - 点击 "New Agent" 或 "+ Create Agent"
   - 填写:
     - **Name**: Code Runner
     - **Model**: Bedrock → amazon.nova-pro-v1:0
     - **Tools/Capabilities**: ☑️ 勾选 "Execute Code"
   - 保存

3. **使用 Agent**
   - 在对话列表中选择刚创建的 Agent
   - 发送编程问题

---

## 📱 方法 3: 直接要求 AI 运行代码

如果找不到工具图标,可以**明确地要求 AI 执行代码**:

### 有效的提示词:

✅ **好的提示**:
```
请编写 Python 代码计算斐波那契数列的前 10 个数,
然后执行这段代码并显示结果。
```

✅ **更明确**:
```
请使用 code interpreter 工具运行以下代码:
print("Hello from Lambda!")
```

✅ **测试连接**:
```
请帮我测试代码执行环境是否正常工作,
运行一个简单的 Python print 语句。
```

❌ **不太好的提示** (可能只返回代码):
```
怎么用 Python 计算阶乘?
```

---

## 🔍 界面截图位置参考

### 典型的 LibreChat 界面布局:

```
┌─────────────────────────────────────────────────────────┐
│  LibreChat                            [User] [Settings] │ ← 顶部栏
├──────────┬──────────────────────────────────────────────┤
│          │  Bedrock - Nova Pro                     [⋮]  │
│ [+ New]  │  ─────────────────────────────────────────── │
│          │                                               │
│ Chats    │  [User]: 请计算 5 的阶乘                      │
│  Chat 1  │                                               │
│  Chat 2  │  [AI]: 我来为您计算...                        │
│          │  ```python                                    │
│ Agents   │  import math                                  │
│  Runner  │  print(math.factorial(5))                     │
│          │  ```                                          │
│ Presets  │  [执行中...] ← 如果工具启用,会看到这个        │
│          │  结果: 120   ← 自动显示执行结果               │
│          │  ─────────────────────────────────────────── │
│          │  🔧 [Code] 📎 [Files]  Type message...  [>]  │ ← 工具图标
└──────────┴──────────────────────────────────────────────┘
             ↑                                        ↑
          左侧栏                                  输入框区域
```

---

## 🐛 故障排查

### 问题 1: 找不到任何工具图标

**可能原因**:
- 后端服务没有完全重启
- 浏览器缓存问题

**解决方法**:
```bash
# 1. 确认后端正在运行
ps aux | grep "node.*backend"

# 2. 如果没有运行,启动它
cd /home/weixiang_duanmu/LibreChat
npm run backend:dev

# 3. 在浏览器中硬刷新
# Windows/Linux: Ctrl + Shift + R
# Mac: Cmd + Shift + R

# 4. 或清除缓存后重新打开
```

---

### 问题 2: 工具列表是空的

**检查配置**:
```bash
cd /home/weixiang_duanmu/LibreChat
grep -A 5 "agents:" librechat.yaml
```

应该看到:
```yaml
agents:
  use: true
  capabilities: ["execute_code", ...]
```

---

### 问题 3: AI 只写代码,不执行

**可能原因**:
- 工具没有被启用
- 模型不支持工具调用

**解决方法**:
1. 确保使用支持工具的模型 (如 Nova Pro)
2. 明确要求执行: "请运行这段代码"
3. 检查后端日志:
   ```bash
   tail -f /tmp/claude/-home-weixiang-duanmu-LibreChat/tasks/*.output
   ```

---

## ✅ 快速测试命令

如果界面方法都不行,可以直接通过 API 测试:

```bash
cd /home/weixiang_duanmu/LibreChat

# 测试 Lambda 直接调用
node test-lambda-execution.js

# 检查后端日志
tail -20 /tmp/claude/-home-weixiang-duanmu-LibreChat/tasks/*.output | grep -i "code\|lambda\|execute"
```

---

## 📞 需要帮助?

如果您:
- 找不到界面中的工具图标
- 不确定是否启用了 Agents
- 遇到其他问题

请发送以下信息:
1. 您当前看到的界面截图
2. 浏览器控制台的错误信息 (F12 → Console)
3. 您选择的模型名称

我可以根据具体情况提供更精确的指导!
