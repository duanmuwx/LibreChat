## 如何在 LibreChat 中使用代码执行功能

### 方法 1: 创建一个新的 Agent (推荐)

1. **打开 LibreChat 前端界面**

2. **创建新的 Agent**:
   - 点击左上角的 **"+ New Chat"**
   - 在聊天框上方,找到 **"Agents"** 标签或下拉菜单
   - 点击 **"Create Agent"** 或 **"New Agent"**

3. **配置 Agent**:
   - **Name**: 给 Agent 起个名字,比如 "Python Code Runner"
   - **Model**: 选择一个支持工具调用的模型(如 Bedrock 的 Amazon Nova)
   - **Capabilities**: **确保勾选 "Execute Code"**
   - **Instructions** (可选): 添加系统提示,例如:
     ```
     You are a helpful coding assistant. When the user asks programming questions,
     you should write code and execute it to show the results. Always run the code
     to verify it works correctly.
     ```

4. **保存 Agent**

5. **使用 Agent**:
   - 选择刚创建的 Agent
   - 现在问编程问题,例如:
     - "计算斐波那契数列的前 10 个数字"
     - "创建一个简单的柱状图显示 1-5 的平方"
     - "读取一个 CSV 文件并显示前几行"

   AI 应该会:
   1. 生成代码
   2. **自动执行代码** (你会看到 "Running code..." 或类似的状态)
   3. 显示执行结果

---

### 方法 2: 在现有对话中启用工具

如果您的界面支持,可以:
1. 在对话中点击 **Settings** 或 **Tools** 图标
2. 启用 **"Code Execution"** 工具
3. 确认已经通过 API key 验证(应该已经自动验证了)

---

### 验证步骤

**测试 Agent 是否正常工作**:

1. 创建一个启用了 "Execute Code" 的 Agent

2. 发送这个测试消息:
   ```
   请计算 5 的阶乘,并显示 1-10 的平方数
   ```

3. **期望的行为**:
   - Agent 会写 Python 代码
   - 代码会**自动执行**
   - 你会看到执行结果(如 "120" 和 "[1, 4, 9, 16, ...]")

4. **如果只显示代码但不执行**:
   - 检查是否在 Agent 配置中启用了 "Execute Code" capability
   - 检查是否选择了正确的 Agent(不是普通聊天)
   - 检查后端日志是否有错误

---

### 常见问题排查

**Q: 我创建了 Agent,但找不到 "Execute Code" 选项**
A: 确保:
- `librechat.yaml` 中 agents 配置已启用(已完成✓)
- 后端服务已重启

**Q: Agent 只生成代码,不执行**
A: 可能的原因:
- Agent 的 capabilities 没有勾选 "execute_code"
- 模型不支持工具调用(尝试换成 Nova 或 GPT-4)
- 您可以明确要求:"请运行这段代码并显示结果"

**Q: 执行时出现 "API key required" 错误**
A: 现在应该已经修复了(LIBRECHAT_CODE_API_KEY 已设置)

---

### 配置总结

✅ 已完成的配置:
- `CODE_EXECUTION_BACKEND=lambda`
- AWS Lambda 函数已部署并可访问
- `librechat.yaml` 中 agents 配置已启用
- `LIBRECHAT_CODE_API_KEY` 已设置(用于前端验证)

📝 需要您在前端完成的步骤:
1. 重启后端服务(如果还没有): `npm run backend:dev`
2. 刷新前端页面
3. 创建一个新的 Agent 并启用 "Execute Code" capability
4. 使用该 Agent 进行编程问答

---

### 示例对话

**用户**: "请计算圆周率 π 的前 10 位小数"

**Agent 响应** (应该自动执行):
```
我来为您计算圆周率的前 10 位小数:

[自动运行代码]
import math
pi = math.pi
print(f"π ≈ {pi:.10f}")

[执行结果]
π ≈ 3.1415926536
```

而不仅仅是显示代码而不执行!
