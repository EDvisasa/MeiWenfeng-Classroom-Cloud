---
id: PLAN-01
title: 当前开发任务
status: active
created: 2026-06-27
domain: project-planning
---
# 当前开发任务 (Sprint Tracker)

> 本文件仅维护当前开发阶段（第三阶段：课堂引擎）的切实可执行的任务清单。完成的任务请及时勾选，全部完成后归档。
> **架构准则提醒**：所有新增任务、功能开发及文档撰写，必须严格遵循 **`docs/00_doc_guidelines.md`** 中的“双系统用词物理隔离法则”（角色台词归角色，教学与技术底座归现代工程用语）以及“ADR 单文件可运行 HTML 规范”。

## [近期里程碑] 架构规范与双系统隔离治理 [已达成]
- [x] **架构文档单文件化与云同步**：完成 `ADR-000` 深度重构，全量内联 Tailwind 与 CSS 变量，确保单文件独立双击可运行并闭环同步至 `D:\MeiWenfeng-Classroom-Cloud\`。
- [x] **双系统物理隔离全栈审计**：彻底清扫代码库底层，修复 `database.py` 中把术语表写为“修仙辞典”以及 `migrate_memory.py` 提示词中把教学问答强制写为“修仙日记/功法”的严重违规，全量通过 74 项后端单元回归测试。

## [前置基建] Agent 底层能力增强 (高优先级)
- [x] **精准修改能力**：实现 `replace_file_content` 工具，使大模型具备精确的代码行替换能力，这是构建闭环判题的基础。已实现具有最高安全级别护栏（os.path.commonpath）防越权的沙盒替换工具（限定在 `data/materials/Sandbox/`）。
- [x] **高可用退避重试**：在网络请求层（API 调用）引入 Exponential Backoff，防止因弱网或限频导致对话中断。
- [x] **多工具并发与安全执行 (HITL)**：实现 `<tool_batch>` 标签体系，支持多任务并发执行。对于危险工具（如 `execute_bash`）引入 Human-in-the-loop (HITL) 人类审核机制。
- [x] **前端交互式审核卡片**：在 `ChatPanel` 增加悬浮的 `BashApprovalCard` 组件，全局拦截危险操作并等待授权。修复了流式输出完毕后的光标幽灵闪烁 Bug。
- [x] **系统护栏与感知**：在系统提示词中注入真实世界动态时间，物理层面阻断大模型在 Bash 中使用 `cat/grep`，强制规范其使用底层专项工具。
- [x] **联网泛搜与深度精读翻页 (Web & Browser)**：实现 `web_search`（DuckDuckGo 泛搜）与 `read_url_content`（网页清洗为 Markdown 并支持 800 行显式向下翻页引导），前端卡片标题已清晰区分。

## [前置基建] 交互式前端组件 (高优先级)
- [x] **解析大模型标记**：在 `ChatPanel.jsx` 与 `blockParser.js` 中，已完整拦截并解析模型返回的 `<quiz>` 等特定标签。
- [x] **渲染交互组件**：已将解析出的题目动态渲染为 `QuizBlock` React 测验组件（支持单选题、对错判断等），供用户直接在聊天气泡中点击作答并无缝回传判题结果。
- [x] **测验提交路由拦截 (System Prompt Re-injection)**：经代码审核（`chat.py:163`），当用户点击测验提交发送 `<submit_quiz_result>` 时，已无缝映射为 `/lesson_continue` 隐式指令，确保了 AI 批改作业时不会遗忘排版与出题护栏。

## [核心开发] 课堂引擎闭环与沙盒演进 (当前冲刺重心)
- [x] **`/set_mission` 长期目标设定**：已打通前端通信通道（`App.jsx` 的 `fetchStatus` 接收 `data.mission`），并在右侧 `StatusPanel` 实现了常驻的全局学习目标状态与拟定期数据锁定遮罩（`isDrafting`）。
- [x] **`/lesson` 授课微课流**：后端 `slash_handler.py` 已深度注入授课指令，严格规范 AI 导师基于当前论题吐出短篇极简理论，并**强制附带一个 `<quiz>` 测验块**供前端渲染。
- [x] **`/submit` 判题反馈流后端逻辑**：已完成基于 Matt Pocock 理念的后端重构：引入“表扬 -> 询问是否迎接下一阶挑战 -> 提取学情洞察存入记忆 -> 调用 `replace_file_content` 演进沙盒”的完整教学与反馈闭环。
### <a id="issue-00"></a>[ISSUE-00] 双向智能体对话管道 (Bi-directional Agent Bridge)
- **Status**: `DONE` (已完成)
- **User Story**: 作为项目工程底座与分布式 AI 网关的连接纽带，建立从课堂后端至 openclaw 网关（白提子）的双向通信管道，规避命令行转义截断与节点安全策略拦截。
- **What to build**: 
  1. 在 `backend/services/openclaw_client.py` 封装基于 WSL 命令行调用的推流模块；
  2. 在 `backend/routers/openclaw.py` 与 `backend/mcp_server.py` 暴露标准 REST 接口与 MCP 工具（支持对话和沙盒读写护栏）。
- **Affected Files**: [`backend/services/openclaw_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/openclaw_client.py), [`backend/routers/openclaw.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/openclaw.py), [`backend/mcp_server.py`](file:///d:/MeiWenfeng-Classroom/backend/mcp_server.py), [`backend/main.py`](file:///d:/MeiWenfeng-Classroom/backend/main.py)
- **Acceptance Criteria**: 
  1. openclaw 客户端可通过 `send_to_openclaw` 安全异步/同步发起通知；
  2. `/api/openclaw/talk` 与 MCP `talk_to_meiwenfeng` 能够无乱码互通并受沙盒路径护栏保护。
- **Verification Command**: `pytest backend/tests/test_openclaw_bridge.py`

### <a id="issue-17"></a>[ISSUE-17] 智能体自主调度工具接缝 (`call_openclaw_agent`)、动态尾部夹层网关心跳感知 (`<openclaw_gateway_status>`) 与 `SandboxVFS` 深模块
- **Status**: `DONE` (已完成 / TDD 验证通过)
- **User Story**: 作为后端教学导师引擎，我希望在会话发包前于动态尾部夹层 (`tail_injection`) 严格按照 `docs/GLOSSARY.md` 标准工程术语规范实时注入 `<openclaw_gateway_status>ONLINE/OFFLINE</openclaw_gateway_status>`（附带 5 秒 TTL 缓存防卡顿），让大模型吐字前即可感知白提子在线状态；同时提供标准大模型工具 (`call_openclaw_agent`) 与其 3 秒心跳预检护栏；并下沉文件 IO 至 `SandboxVFS` 深模块保障物理防穿透。
- **What to build**:
  1. 在 `backend/services/openclaw_client.py` 新设 `check_openclaw_status(timeout=3, ttl=5)` 秒级心跳检测与缓存；
  2. 在 `backend/services/context_manager.py` 的 `tail_injection` 管线中规范注入 `<openclaw_gateway_status>` 纯净工程标签；
  3. 在 `backend/services/agent_tools.py` 新设 `OpenClawAgentTool`（内嵌预检护栏）并注册至 `TOOL_REGISTRY`；
  4. 提取 `SandboxVFS` 深模块实现沙盒物理防穿透 SSOT。
- **Affected Files**: [`backend/services/openclaw_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/openclaw_client.py), [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py), [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py), [`backend/routers/openclaw.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/openclaw.py), [`backend/services/sandbox_vfs.py`](file:///d:/MeiWenfeng-Classroom/backend/services/sandbox_vfs.py)
- **Acceptance Criteria**:
  1. 每次构建发往大模型的动态尾部夹层 (`tail_injection`) 中准确包含规范的 `<openclaw_gateway_status>`；
  2. `check_openclaw_status()` 能够以 3 秒超时探测并在 5 秒 TTL 内返回在线/离线状态；
  3. `call_openclaw_agent` 在遇离线时秒级回退，在线时顺畅发派任务；
  4. `SandboxVFS` 为所有沙盒读写提供统一安全的越权阻断防御。
- **Verification Command**: `pytest backend/tests/test_sandbox_vfs.py backend/tests/test_openclaw_bridge.py backend/tests/test_context_manager.py`

### <a id="issue-01"></a>[ISSUE-01] `/submit` 判题与沙盒演进的前端深度适配
- **Status**: `DONE` (已完成 - 2026-12-10，随 [`ISSUE-73`](#issue-73) 同步闭环)
- **User Story**: 作为前端学习用户，当后台 AI 调用 `replace_file_content` 升级练习关卡或更新代码沙盒时，我希望在聊天卡片中清晰看到美观的高亮 Diff 对比与友好的组件命名，而不是晦涩的原始参数。
- **Affected Files**: [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx), [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css), [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
- **Acceptance Criteria**: 
  1. [x] `ToolBlock` 正确捕获 `replace_file_content` 并显示为零 Emoji 友好卡片名「演进实操沙盒」；
  2. [x] 点击可展开查看目标路径与 `Before / After` 差异视图。
- **Verification Command**: `npm --prefix frontend test -- --run src/components/ChatPanel.test.jsx`

### <a id="issue-02"></a>[ISSUE-02] 学习决策记录 (LDR) 引擎打通与闭环写入
- **Status**: `DONE` (已由 [`ISSUE-72`](#issue-72) 演进重构并完整闭环 — 2026-12-10，收口 `Bug #61`)
- **User Story**: 作为后端教学引擎，当用户做错题或暴露认知误区时，系统自动提炼误区与纠偏要点持久化存入 `learning_decision_records` 表并按 5 阶间隔复习调度。
- **Affected Files**: [`backend/services/ldr_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/ldr_manager.py), [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py), [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
- **Acceptance Criteria**: 
  1. [x] 仅错题/纠偏触发写入，答对回合后端物理拒收新增误区 `LDR`；
  2. [x] 相似误区自动同课程合并去重，支持 5 阶间隔复习自动毕业及用户一键 `dismiss` / `restore`。
- **Verification Command**: `pytest backend/tests/test_ldr_manager.py`

### <a id="issue-03"></a>[ISSUE-03] ZPD (最近发展区) 动态难度追踪自适应算法
- **Status**: `DONE` (已完成 - 2026-08-01，经 TDD 9 项单测验证通过)
- **User Story**: 作为出题导师系统，我希望在每次执行 `/lesson` 生成题目前，自动检索 `course_progress` 表中的 ZPD 能力指标，动态感知用户的受挫与顿悟曲线以调整下一题难度。
- **Affected Files**: [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py), [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
- **Acceptance Criteria**: 
  1. `/lesson` 响应体包含当前 ZPD 难度系数；
  2. 连对两题后系数上升，连错后自动回退降级。
- **Verification Command**: `pytest backend/tests/test_zpd_tracking.py`

### <a id="issue-04"></a>[ISSUE-04] 信源白名单与参考资料强制附加元注释
- **Status**: `SUPERSEDED / WONTFIX` (2026-12-22 经用户确认废止：现行全学科教学体系已由四层机制替代——① `prompts.py` 授课模式一手信源软约束；② `<retrieved_course_knowledge>` 自动标注 `来源：<source_file>` 与前端召回气泡溯源；③ 原生 `web_search` / `read_url_content` 工具卡片透明展示检索 URL；④ 内置白提子 `backend/curator/` 定期去冗余 + 消息级 👎 可逆撤回；不再引入易误伤全学科检索的静态 URL 域名白名单硬拦截)
- **User Story**: *(早期编程单学科设想，已由上述全学科溯源与纯度治理体系替代)*
- **Affected Files**: [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
- **Acceptance Criteria**: 
  1. *(已废止，见上方 Status 说明)*
- **Verification Command**: `pytest backend/tests/test_agent_tools.py`

### <a id="issue-05"></a>[ISSUE-05] `ChatPanel` 与 `App` 的超时授权生命周期闭环及缺陷归档
- **Status**: `DONE` (已完成)
- **Parent**: [Bug #4](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md#L30-L35)
- **User Story**: 作为用户，当我暂离电脑导致 Bash 授权等待超时后，前端卡片自动静默平滑收起，既不卡死页面，也不在输入框上方残留废弃的置灰小卡片。
- **What to build**: 
  1. 在 `ChatPanel.jsx` 的 `BashApprovalCard` 组件中，当倒计时 `timeLeft === 0` 时，触发重置/销毁卡片逻辑（静默收回）。
  2. 在 `App.jsx` 的流式解析处理逻辑中，当收到 WebSocket 的 `tool_end` 事件时，同步执行 `setPendingApproval(null)`，防止后发到达或超时结束时残留 UI。
  3. 在 `docs/planning/bug-tracker.md` 中将 Bug #4 标记为 `[已解决]`，记录解决路线与测试用例。
- **Affected Files**: [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx), [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx), [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**: 
  - [x] 当 `BashApprovalCard` 倒计时归零时，卡片平滑销毁且 `pendingApproval` 重置为 `null`。
  - [x] 当收到 `tool_end` 事件时，前端同步清空授权卡片。
  - [x] 聊天输入框和发送按钮始终不被阻塞，用户可以随时打断或发送新指令。
  - [x] `bug-tracker.md` 中 Bug #4 状态准确归档为已解决。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_agent_tools.py`

### <a id="issue-06"></a>[ISSUE-06] 修复 `ChatPanel` 知识档案预览中的未定义组件白屏崩溃
- **Status**: `DONE` (已完成)
- **Parent**: [Bug #2](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md#L20-L25)
- **User Story**: 作为用户，当我点击右侧导师状态栏 `@data/materials` 目录下的 `.md` 文件时，系统必须在聊天面板中安全、美观地将其解析为规范 Markdown 与交互块，而非报 `ReferenceError` 导致整个界面白屏崩溃。
- **What to build**: 
  1. 将 [`ChatPanel.jsx` L706](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx#L706) 替换为全库统一且安全的高内聚块解析与渲染回路 `renderNormalizedBlocks(parseAndMergeBlocks(msg.content))`。
  2. 移除对不存在组件 `ChatBlockParser` 的调用。
  3. 在 [`ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 中添加针对 `msg.type === 'markdown_doc'` 渲染不崩溃且正确渲染文本/标签块的自动化测试用例。
- **Affected Files**: [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx), [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
- **Acceptance Criteria**: 
  - [x] 点击 `.md` 文件预览时，系统不再报错 `ReferenceError: ChatBlockParser is not defined`，前端应用无白屏崩溃。
  - [x] 聊天面板中能够正常渲染 `markdown_doc` 卡片，且 Markdown 语法与标签块正常展示。
  - [x] 新增的自动化前端单元测试通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `cd frontend && npm run test`

### <a id="issue-08"></a>[ISSUE-08] 后端知识档案写入与安全防穿透沙盒锁及 RAG 异步同步
- **Status**: `DONE` (已完成)
- **Parent**: `ADR-008`
- **User Story**: 作为系统后端，提供安全的 `save_material_content(path, content)` 与 `POST /api/chat/materials/save` 接口，支持对 `Lessons/`、`Sandbox/`、`References/`、`LDRs/` 的 `.md` 文件进行保存并防范目录穿透；同时保存成功后触发后台异步任务调用 RAGFlow 向量库同步。
- **What to build**:
  1. 在 `MaterialsManager` 中新增 `save_material_content`，利用 `os.path.abspath` 防穿透锁与 `.md` 后缀拦截非法写入。
  2. 在 `course.py` 中新增 `POST /api/chat/materials/save` 路由，保存落盘后立即返回 200 OK，并借助后台任务触发 `rag_client.sync_knowledge`。
- **Affected Files**: [`backend/services/materials_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py), [`backend/routers/course.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py)
- **Acceptance Criteria**:
  1. `save_material_content` 能够成功写入合法路径的 `.md` 文件；
  2. 针对非 `.md` 后缀或企图通过 `../` 穿越跳出 `materials` 目录的请求，强行抛出 ValueError / 403 拒绝；
  3. 接口在写入盘后迅速返回 HTTP 200 OK，并通过异步后台调用 `rag_client.sync_knowledge`。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_materials_save.py`

### <a id="issue-09"></a>[ISSUE-09] 前端知识档案全局 `PreviewEditModal` 弹窗与会话流解耦
- **Status**: `DONE` (已完成)
- **Parent**: `ADR-008`
- **User Story**: 作为学习用户，当我点击右侧文件树或教材引用链接时，系统直接弹出全局居中的 `PreviewEditModal` 浮层，支持在“📖效果预览”与“✏️源码编辑”两态中无缝切换，彻底取消把 markdown 嵌入对话历史流的做法。
- **What to build**:
  1. 创建 `frontend/src/components/PreviewEditModal.jsx`，支持双态切换、卡片解析预览与代码框编辑保存。
  2. 改造 `App.jsx` 的 `onFileClick`，改为触发模态状态 `setPreviewModal`，不再向 `messages` 插入 `markdown_doc` 元素。
- **Affected Files**: [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx), [`frontend/src/components/PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx), [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
- **Acceptance Criteria**:
  1. 点击文件树触发全局 Modal 打开，且 `messages` 数组不会被插入任何 `markdown_doc` 元素；
  2. 在 Modal 的编辑态修改文本并点击保存，发起到 `POST /api/chat/materials/save` 的请求并在成功后更新本地视图。
- **Blocked by**: [ISSUE-08]
- **Verification Command**: `cd frontend && npm run test`

### <a id="issue-10"></a>[ISSUE-10] 上下文管理深模块重构与报文洗净边界建立
- **Status**: `DONE` (已完成 / 2026-07-05)
- **Parent**: `ADR-009` (架构深模块解耦) / `Bug #6`
- **User Story**: 作为系统引擎，通过引入结构化数据契约 (`ContextBundle`) 废除 `=== [DYNAMIC_BOUNDARY] ===` 字符串切割魔法；在 `assemble_messages` 入口建立白名单洗净边界彻底过滤 `system_info` 等 UI 专用报文（解决 Bug #6）；并将 20 行 One-Shot 模板抽离归位至 `prompts.py`，实施标准化三步组装管线，实现高局部性 (Locality) 与“接口即测试表面 (The interface is the test surface)”。
- **What to build**:
  1. 引入 `ContextBundle` 结构化契约，重构 `build_base_system_prompt` 返回值与接口接缝。
  2. 在 `assemble_messages` 入口增加白名单 `{"user", "assistant", "system"}` 报文过滤，彻底拦截 `system_info`。
  3. 将 `perfect_one_shot` 下沉归位至 `prompts.py`，在 `context_manager.py` 实现①洗净与时序、②动态示教、③尾部夹层三步管线编排。
- **Affected Files**: [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py), [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py), [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py), [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
- **Acceptance Criteria**:
  1. `assemble_messages` 能够成功拦截并过滤掉 `role == 'system_info'` 等 UI 卡片报文（彻底解决 Bug #6）；
  2. 废除魔法字符串切割，`ContextBundle` 强类型传递静态人设、动态尾部、RAG 知识与近期记忆；
  3. 提示词解耦与三步管线重构后，全量单测绿灯通过，发往大模型的上下文报文 100% 保持结构化纯密。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py`

### <a id="issue-11"></a>[ISSUE-11] 尾部动态夹层 O(1) 边界断言优化与反向扫描废除
- **Status**: `DONE` (已完成 - 2026-07-05)
- **Parent**: [Bug #12](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md#L108-L115) / `ADR-009`
- **User Story**: 作为大模型会话上下文引擎，当在 `assemble_messages` 中执行尾部动态夹层（当前系统时间 `<current_time>` 与底层防错协议）注入时，系统必须通过 O(1) 常数时间边界断言直接操作列表物理最末尾 `[-1]`，彻底废除往回倒序扫描历史 `user` 的循环，既保障对历史对白的绝对零污染与视觉割裂防护，又将组装核心逻辑极简收敛为 4 行清晰代码。
- **What to build**:
  1. 在 `backend/services/context_manager.py` 的 `assemble_messages` 中，删去旧版 11 行倒序 `for` 循环与 `injected` 状态变量。
  2. 落地极简 O(1) 边界条件：
     ```python
     if formatted_messages and formatted_messages[-1]["role"] == "user":
         formatted_messages[-1]["content"] += tail_injection
     else:
         formatted_messages.append({"role": "user", "content": "[下一轮提问等待中 / Waiting for next prompt]" + tail_injection})
     ```
- **Affected Files**: [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
- **Acceptance Criteria**:
  1. 彻底移除倒序查找历史 `user` 的循环与冗余状态变量，时间复杂度从最坏 O(N) 降为 O(1)。
  2. 严格遵循会话三层物理契约：当列表中最后一条消息刚好为 `user` 时，尾部夹层追加于该消息；当最后一条为 `assistant` 待机或仅有 `system` 时，自动追加标准待机容器。
  3. 全量 12 项后端单测无需修改任何断言，100% 绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py backend/tests/test_rag_retrieval.py`

### <a id="issue-18"></a>[ISSUE-18] 跨智能体调用返回值精简与动态工具轨迹结果打标摘要保留 (Compact Response & Outcome-Tagged Execution Trace)
- **Status**: `DONE` (已完成 - 通过 12 项单测回归验证)
- **Parent**: `ADR-000` / `ISSUE-17`
- **User Story**: 作为大模型协作底座，当调用 `call_openclaw_agent` 与 OpenClaw 网关节点通信完毕后，返回值既不能把数万字的静态工具 Schema 与提示词遥测噪声塞入上下文窗口导致 Token 剧增，同时又应当为主智能体保留 OpenClaw 内部执行过程中的**带统一结果状态打标的动态运行轨迹摘要（Outcome-Tagged Execution Trace）**，实现高透明度、结果明确与极低 Token 消耗的兼顾。
- **What to build**:
  1. 彻底过滤并丢弃 OpenClaw 返回体中的静态 `meta.tools`（38 种内部 Schema）与 `meta.systemPromptReport`（全量系统提示词哈希与声明文件报表）；
  2. 提取有效回复正文 `result.payloads[].text`；
  3. 解析提取 OpenClaw 运行记录中的动态执行轨迹并进行统一格式的结果打标摘要（例如：`exec(...) [PASS]` / `search(...) [Hit: N]` / `read(...) [OK]`）；
  4. 构建紧凑高效的标准结构化输出头：
     ```text
     [OpenClaw Agent 'main' Response | runId: <id> | duration: <ms>ms]
     [Execution Trace: <带结果状态打标的中间工具链摘要, 若纯文本对话则显示 None (Pure reasoning)>]
     
     <payloads_text>
     ```
- **Affected Files**: [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py)
- **Acceptance Criteria**:
  - [x] 返回报文中绝对不包含任何静态 Schema 字样与系统提示词冗余报告，Token 从 ~20000 压降至数百量级；
  - [x] 返回报文头部清晰呈现 `runId`、耗时 `durationMs` 及带统一结果打标的执行轨迹摘要；
  - [x] 自动化单测完整覆盖轨迹保留、结果打标与静态噪声筛除逻辑。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_openclaw_bridge.py -v`

### <a id="issue-19"></a>[ISSUE-19] 上下文组装末句反转优化：环境协议前置与最新提问物理压轴 (Tail Injection Inversion for Recency Attention)
- **Status**: `DONE` (已完成 - 经 TDD 12 项单测验证通过)
- **Parent**: `ADR-009` / `ISSUE-11`
- **User Story**: 作为报文组装模块，在将最后的动态尾部夹层（RAG 知识、近期日记、当前时间与系统规约）拼装到最后一条 `user` 报文中时，如果将其直接追加到用户文字后方，会造成小模型“注意力近因效应（Recency Bias）”稀释并遗忘真正的用户提问；通过将尾部夹层前置注入、用户真实指令物理压轴的【增强版方案 B】，在不改变任何前缀 KV 缓存命中的前提下，显著提升小模型遵循用户指令的准确率。
- **What to build**:
  1. 在 `backend/services/context_manager.py` 的 `assemble_messages()` 中重构末尾拼接次序；
  2. 当最后一条报文为 `user` 时，将其重新排列为 `f"{tail_injection}\n\n---\n{original_user_content}"`；
  3. 当最后一条非 `user` 报文时，构造标准待机语句压轴于最后：`f"{tail_injection}\n\n---\n[下一轮提问等待中 / Waiting for next prompt]"`；
  4. 确保物理报文最末段落在任何场景下均为最终指令或会话状态锚点。
- **Affected Files**: [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
- **Acceptance Criteria**:
  - [x] 发往大模型的末条 `user` 报文中，动态系统夹层位于上方，用户输入位于最末尾；
  - [x] 全部后端上下文管理相关自动化测试无需改动核心断言或能通过结构化校验 100% 绿灯；
  - [x] KV 缓存命中边界（静态前缀 + 历史轮次）保持绝对无损。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py -v`

### <a id="issue-20"></a>[ISSUE-20] 动态尾部夹层与最新提问衔接处增加上下文管线过渡指引 (Context Pipeline Transition Directive)
- **Status**: `DONE` (已完成 - 经 TDD 13 项单测验证通过)
- **Parent**: `ISSUE-19`
- **User Story**: 依据提示词工程规范，区分开发者架构领域术语与 AI 提示语；在动态尾部夹层（Dynamic Tail Injection）前置到最后一条 `user` 消息上方后，在与真实提问交界处增设干净、符合角色认知习惯的 AI 引导提示（System Directive），避免向 AI 泄漏“上下文管线”等开发者后端词汇。
- **What to build**:
  1. 在 `backend/services/context_manager.py` 的 `assemble_messages()` 尾部组装区域新增自然语言过渡衔接引导；
  2. 格式为：`"[系统引导 / System Directive: 请依照上述系统规约与参考背景，严格按角色设定对下方用户的最新对话或指令进行回复。]\n\n"`
  3. 放置于 `---\n` 之后、用户原始指令或待机卡片文字之前。
- **Affected Files**: [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
- **Acceptance Criteria**:
  - [x] `assemble_messages` 生成的最末尾 `user` 报文中，包含干净无技术黑话泄漏的 `System Directive` 过渡行；
  - [x] 过渡指引必须严格介于 `<system_injection>` 下方与真实用户提问文字上方；
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py -v`

### <a id="issue-21"></a>[ISSUE-21] 系统引导句纯英文凝练化改造与提示词编排铁律升格入 GLOSSARY (Pure English System Directive & Glossary Elevation)
- **Status**: `DONE` (已完成 - 经 TDD 13 项单测验证通过)
- **Parent**: `ISSUE-20`
- **User Story**: 依照 `docs/01_dev_and_test_guide.md` 中对于“非人设系统指令英文凝练原则 (Concise English for System Instructions)”的要求，将 `assemble_messages` 中衔接动态夹层与真实用户提问的过渡句完全改写为纯英文；同时将三大提示词编排铁律正式升格写入 `docs/GLOSSARY.md` 作为全局单一点权威准则。
- **What to build**:
  1. 在 `backend/services/context_manager.py` 将 transition directive 改造为纯英文：`"[System Directive: Strictly follow the system rules and context above when responding to the user's latest dialogue below.]"`；
  2. 在 `backend/tests/test_context_manager.py` 中同步更新对应单测断言；
  3. 在 `docs/GLOSSARY.md` 第四章节增加“提示词与报文编排三大铁律（Prompt & Context Iron Laws）”。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`docs/GLOSSARY.md`](file:///d:/MeiWenfeng-Classroom/docs/GLOSSARY.md)
- **Acceptance Criteria**:
  - [x] `assemble_messages` 注入的过渡句为 100% 纯英文系统引导，零中文元指令；
  - [x] `docs/GLOSSARY.md` 包含零污染铁律、效率铁律与免责保护框铁律；
  - [x] 单测 `test_assemble_messages_context_pipeline_transition_directive_issue_20` 及全部套件 100% 通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py -v`

### <a id="issue-22"></a>[ISSUE-22] 工具调用反伪 XML 标签幻觉与混合发声防线强化 (Anti-XML Tool Hallucination & Mixed Dialogue Defense)
- **Status**: `DONE` (已完成 - 经 TDD 13 项回归单测全通过)
- **Parent**: `ISSUE-21`
- **User Story**: 针对大模型将原生函数调用（`call_openclaw_agent`）幻觉为文本 XML 标签并在同段混搭对白的问题，根据首位注意力权重法则及凝练英文系统指令准则，在 `<environment_constraints>` 第 1 条顶格规则中显式切断“伪 XML 标签输出”与“混合发声”。
- **What to build**:
  1. 优化 `backend/services/context_manager.py` 的 `get_cross_reference_protocol()` 第 1 条规则：`1. You have native function calling tools via the API. Do NOT hallucinate tool results or pseudo-XML tags (<call_openclaw_agent>...), and never mix character dialogue when calling a tool.`；
  2. 在 `backend/tests/test_context_manager.py` 的 `test_get_cross_reference_protocol_structure` 中增加对应断言；
  3. 在 `docs/planning/bug-tracker.md` 中登记第 17 项 Bug 解决记录。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**:
  - [x] 系统提示词顶部第 1 条显式禁止输出伪 XML 工具标签和同段聊天对白；
  - [x] 单元测试 `test_get_cross_reference_protocol_structure` 及全部 13 个测试通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py -v`

### <a id="issue-23"></a>[ISSUE-23] RAG记忆召回与实时对话区隔标注与尾部防幻觉强化 (RAG Memory & Active Dialogue Demarcation Defense)
- **Status**: `DONE` (已完成 - 经 TDD 13 项单测验证 100% 通过)
- **Parent**: `ISSUE-22`
- **User Story**: 针对模型因读取 RAG 检索结果中的“对话记录”旧切片而误以为是用户当前实时指令的问题，遵循 `GLOSSARY.md` 中的零污染铁律与效率铁律，对记忆召回区加装防伪大写英文警告，并在最后一轮将最新指令精准包裹于 `<current_user_instruction>` 内。
- **What to build**:
  1. 在 `backend/services/context_manager.py` 的 `_build_dynamic_tail_injection` 中对 RAG 和近期日记外包 `<retrieved_past_memory_archives>` / `<recent_journal_summaries>` 标签及大写防伪通知；
  2. 升级 `assemble_messages` 的过渡引导句 `directive` 为防记忆幻觉指引，且将用户当轮指令严格包裹于 `<current_user_instruction>`；
  3. 更新 `backend/tests/test_context_manager.py` 中的回归单测断言。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**:
  - [x] RAG 和近期日记拥有独立标签和纯英文显式历史归属警告；
  - [x] 用户的实时最新指令被 `<current_user_instruction>` 物理隔离和包裹；
  - [x] 全部 13 项单测在 TDD 回归下绿灯通过 (`pytest -v`)。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py -v`

### <a id="issue-24"></a>[ISSUE-24] 随身课堂会话级上下文压缩引擎 (`/compact` + Auto-Compact) 与「小白有话说...」三人会话治理
- **Status**: `DONE` (已完成 - 2026-08-18，经 TDD 6 项单测验证 100% 通过)
- **Parent**: `ISSUE-10`
- **User Story**: 作为随身课堂与多智能体长对话系统的用户，当会话（特别是三人小群 `openclaw_trio_chat` 或长时间连续授课）的原始轮次过多、Token 接近模型上限（如达到 75%~80% 动态安全水位）时，系统不仅支持通过 `/compact` 手动触发，更能够在发包前**自动检测并触发 Auto-Compact 静默压缩**；将历史早期对白自适应提炼为多角色结构化 `<compact_summary>` 前情提要并保留最近 10~15 轮真实对话，使吻锋在组装报文时既不遗忘前情，又彻底免疫 Context Overflow 崩溃；同时在历史会话列表置顶固定不可删除的淡金底专属会话「小白有话说...」。
- **What to build**:
  1. **数据库平滑升级与分水岭索引**：
     - 在 `backend/database.py` 中为 `chat_sessions` 表平滑新增 `compact_summary TEXT DEFAULT NULL` 与 `compact_cutoff_id INTEGER DEFAULT 0`；
     - `compact_cutoff_id` 充当压缩分水岭，前端始终加载全量气泡，发包管线仅读取 `id > compact_cutoff_id` 的近期对话；
  2. **多角色自适应压缩算法 (`compact_conversation_messages`)**：
     - 在 `backend/services/slash_handler.py` / `backend/services/compact_service.py` 实现压缩算法，拦截 `/compact` 指令；
     - 压缩提示词自适应提取四维结构化信息：【阿冯】（学情/诉求/决策）、【吻锋】（授课/引导/羁绊）、【小白】（技术/方案/执行）、【三人共识与关键事件】；
  3. **发包前置防爆卫士 (Auto-Compact)**：
     - 在 `backend/routers/chat.py` 发包管线前置引入 `check_and_auto_compact(payload, threshold_ratio=0.8)` 自动预检防爆卫士，并在触发自动压缩时向前端推送 `system_hint` 状态提示；
  4. **报文组装与 Few-shot 零污染防护**：
     - 在 `backend/services/context_manager.py` 的 `assemble_messages` 中将 `<compact_summary>` 锚定在历史对白列表最头部，确保与顶部静态人设缓存 (Prompt Caching) 解耦，且尾部保留 10~15 轮原汁原味对白作为格式 Few-shot；
  5. **前端 UI「小白有话说...」专属置顶**：
     - 在 `frontend/src/components/ChatPanel.jsx` 与 `FileTree.jsx` 的历史会话下拉中将 `id === 'openclaw_trio_chat'`（标题为 `小白有话说...`）固定置顶、渲染淡金微光样式底色并隐藏删除按钮；
  6. **自动化回归测试集**：
     - 编写 `backend/tests/test_compact.py` 覆盖手动 `/compact`、自动防爆、分水岭增量滚动与报文头部组装。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/FileTree.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/FileTree.jsx)
  - [`backend/tests/test_compact.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 用户在前端发送 `/compact` 时，系统触发会话上下文浓缩并流式返回确认提示；
  - [x] 当会话总 Token 超过安全水位（默认 80%）时，系统在发包前自动触发 Auto-Compact，前端收到 `system_hint` 友好提示，对话无感继续；
  - [x] 历史早期消息被优雅收敛为结构化 `<compact_summary>`，最近 10~15 轮对话完整保留，数据库记录准确更新 `compact_cutoff_id`；
  - [x] 历史会话下拉列表顶部常驻淡金底 `小白有话说...` 会话且无删除按钮；
  - [x] 新增的 `pytest backend/tests/test_compact.py` 100% 绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_compact.py -v`

### <a id="issue-25"></a>[ISSUE-25] 测验连续答错好感惩罚联动与态度督促警告注入 (Quiz Mistake Affection Penalty & Scolding Injection)
- **Status**: `DONE` (已完成 - 2026-09-08，经 TDD 11 项单测验证 100% 通过)
- **Parent**: `ISSUE-03`
- **User Story**: 作为随身课堂的学生与用户，在课程测验作答时，如果连续答错（或消极敷衍瞎猜）达到 3 次，系统不仅降低 ZPD 难度，更应当触发真实好感度惩罚（扣减 2 点好感）并在随后的对话中注入严肃告警与微嗔情绪，促使用户认真对待学习，使 AI 导师的性格更真实、更具原则底线。
- **What to build**:
  1. **同步精简人设核心雷点**：在 `backend/services/mei_wenfeng_persona_simplified.txt` 与用户镜像人设中同步扩充“有人故意瞎捣乱”核心厌恶项；
  2. **连错独立跟踪与好感原子扣减**：在 `backend/database.py` 中扩展持久化 `total_consecutive_wrong` 真实连错计数；在 `backend/services/slash_handler.py` 的 `/lesson_continue` 路由中，当本次答错且总连错达到 3 次时，调用 `CharacterStateManager.modify_state(affection_delta=-2)` 执行原子扣减；
  3. **情绪与严肃督促指令注入 (`<slacking_warning>`)**：构造专属系统注入块，明确告知大模型用户已连续答错、好感已扣减，要求角色收敛无底线宠溺笑意，展现真实轻微失望与严肃批评，要求其认真阅读解析；
  4. **自动化回归测试集**：在 `backend/tests/test_zpd_tracking.py` 中编写单测，验证连续答错 1~2 次时不误伤、达到 3 次时好感准确扣减并在提示词中成功注入警告。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/course_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py)
  - [`backend/services/mei_wenfeng_persona_simplified.txt`](file:///d:/MeiWenfeng-Classroom/backend/services/mei_wenfeng_persona_simplified.txt)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/tests/test_zpd_tracking.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_zpd_tracking.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 用户连续答错 1~2 次时，仅记录 ZPD 难度，好感度不扣减；
  - [x] 用户连续答错第 3 次（及以上）时，数据库 `affection` 表数值准确 -2，且大模型收到 `<slacking_warning>` 并输出严肃批评/微嗔对白；
  - [x] 对应单元测试通过，全栈测试绿灯。
- **Blocked by**: None
- **Verification Command**: `pytest backend/tests/test_zpd_tracking.py -v`

### <a id="issue-26"></a>[ISSUE-26] 好感度防通胀控温、久别退阶保底衰减与破冰回温机制 (Affection Inflation Guard, Temporal Floor Decay & Reunion Warm-up)
- **Status**: `DONE` (已完成 - 2026-09-08，经 TDD 8 项专项测试与 22 项全套回归 100% 验证)
- **Parent**: `ISSUE-25`
- **User Story**: 作为长期陪伴的随身课堂学生与角色，解决日常闲聊大模型泛滥白给好感导致迅速刷爆 100 分的通胀问题；同时落地真实人际关系的动态衰减——若较长时间未互动，好感度按阶梯自然沉淀并退降一阶，但受各阶段底线绝对保底拦截（绝不击穿归零）；久别重逢时通过专属情绪注入与 2 轮破冰翻倍补偿，实现“小别胜新婚”的情感拟真闭环。
- **What to build**:
  1. **数据库结构升级**：在 `affection` 表热补丁扩展 `daily_gain_date`、`daily_gain_amount`（每日净增上限 3 点）与 `reunion_warmup_turns`（破冰回温轮次）；
  2. **输入端防通胀规范**：在 `backend/services/prompts.py` 严格规范日常闲聊/平淡问答增量为 0，高好感阶梯施加高阶阻尼；
  3. **惰性时间衰减与阶段保底算法**：在 `backend/services/character_state.py` 实现 `evaluate_temporal_decay`，定义 4 阶信任缓冲期与保底线（Stage 4->65, Stage 3->40, Stage 2->20, Stage 1->10），离线超期按天衰减并精准阻断在保底线；
  4. **久别重逢情绪注入与破冰回温**：衰减后自动激活 2 轮破冰期，在 `backend/services/context_manager.py` 注入 `<reunion_status>` 三档重逢对白指导，且破冰期互动享受翻倍暴击与 +3 补偿分；
  5. **自动化回归测试集**：创建 `backend/tests/test_affection_temporal.py`，全覆盖阶段保底、阻断锁、单日控水上限与破冰补偿。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/character_state.py`](file:///d:/MeiWenfeng-Classroom/backend/services/character_state.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_affection_temporal.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_affection_temporal.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 无论离线多久，好感衰减最多只退一阶段并停滞在阶段保底线（Stage 4 保底 65，Stage 3 保底 40，Stage 2 保底 20，Stage 1 保底 10）；
  - [x] 缓冲期内（Stage 4: 7天; Stage 3: 5天; Stage 2: 3天; Stage 1: 2天）离线不衰减好感；
  - [x] 衰减后自动触发 2 轮破冰保护期，真诚互动享受翻倍暴击与 +3 破冰补偿分，且不占单日上限；
  - [x] 日常非破冰状态下单日好感净增至多 +3 点，次日自动刷新；
  - [x] 新建自动化测试用例与历史测试全部 100% 绿灯通过。
- **Blocked by**: None
- **Verification Command**: `pytest backend/tests/test_affection_temporal.py backend/tests/test_character_state.py -v`

### <a id="issue-27"></a>[ISSUE-27] 笛卡尔积生活化开场白编排引擎 (Combinatorial Ambient Greeting Engine)
- **Status**: `DONE` (已完成 - 2026-09-09，经 ADR-010 列装与 6 项专项单测全覆盖)
- **Parent**: `ADR-010`
- **User Story**: 作为长期伴读用户，彻底消除新建会话时千篇一律的单一硬编码问候；通过深度挖掘 61KB 原版人设（`mei_wenfeng_persona.txt`）中的 38 种生动生活行为，建立 `好感阶段(A) × 物理时段(B) × 久别重逢状态(C) × 原版行为池(D)` 的四维正交笛卡尔积开场白引擎，实现零延迟、零 Token 开销以及近 2000 种生动传神的生活化首句对白。
- **What to build**:
  1. **架构决策列装**：编写并列装 [`docs/architecture/ADR-010_笛卡尔积生活化开场白编排引擎决策.html`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-010_笛卡尔积生活化开场白编排引擎决策.html)；
  2. **核心生成引擎**：在 `backend/services/greeting_service.py` 中建立 6 档时段、4 阶好感、4 态重逢与 20+ 原版生活行为的槽位装配逻辑；
  3. **后端 API 端点**：在 `backend/routers/chat.py` 提供 `GET /api/chat/greeting` 端点，支持无缝获取与参数测试；
  4. **前端交互接入**：在 `frontend/src/App.jsx` 中将新建会话和默认会话改为动态获取情境开场白，废除前端硬编码死字符串；
  5. **历史对话动态示教适配**：在 `backend/services/context_manager.py`（Dynamic One-Shot 管线）中透传真实开场白至 `get_one_shot_demonstration(actual_content)`，杜绝示教覆盖原貌；
  6. **自动化测试套件**：编写 `backend/tests/test_greeting_service.py`，全覆盖 4 维槽位组合有效性与端点契约。
- **Affected Files**:
  - [`docs/architecture/ADR-010_笛卡尔积生活化开场白编排引擎决策.html`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-010_笛卡尔积生活化开场白编排引擎决策.html)
  - [`backend/services/greeting_service.py`](file:///d:/MeiWenfeng-Classroom/backend/services/greeting_service.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`backend/tests/test_greeting_service.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_greeting_service.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] `GET /api/chat/greeting` 能正确响应当前时间与好感阶段对应的生活化首句；
  - [x] 覆盖原版人设中的核心行为（分身对戏、螺子黛画眉、缝玩偶、软榻压腿、熬白桃乌龙、侍弄草木等）；
  - [x] 发生久别重逢（离线超过缓冲期）时，首句优先切换为专属重逢情绪对白；
  - [x] 前端点击“新建会话”展示动态开场白，彻底移除旧版写死纯文本；
  - [x] 历史对话注入管线（Dynamic One-Shot）完成适配：将动态生成的首轮开场白完整保留在 One-Shot 对白主体中，杜绝旧版写死示教覆盖；
  - [x] 自动化测试全部绿灯通过。
- **Blocked by**: None
- **Verification Command**: `pytest backend/tests/test_greeting_service.py backend/tests/test_context_manager.py -v`

### <a id="issue-28"></a>[ISSUE-28] Agent 原生文档解析增强 (`read_file` 支持 PDF/Docx) 与命令沙盒包管理器物理护栏
- **Status**: `DONE` (已完成 / 2026-09-09 通过 25 项全量单测验证)
- **Parent**: [Bug #24](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **User Story**: 作为课堂底层引擎与 AI 导师，我需要通过原生受控的 `read_file` 工具安全阅读本地 PDF 论文和 Word 文档（支持分页提取与超长防爆保护），并在 `BashTool` 中物理封锁对外部包管理器（如 `pip install`、`npm -g`、`conda` 等）的越权调用，彻底防止宿主 C 盘环境被随意污染与磁盘容量持续泄漏。
- **What to build**:
  1. 在 `backend/services/agent_tools.py` 的 `ReadFileTool` 中集成 `pypdf`（支持 `page`/`start_page`/`end_page` 参数及大文档默认分页保护）与零依赖 `.docx` 正文提取器；
  2. 在 `backend/services/agent_tools.py` 的 `BashTool` 中增加包管理器物理拦截规则，拦截并提示使用专项文档工具；
  3. 在 `backend/services/context_manager.py` 的执行协议中声明文档读取能力与安装禁令；
  4. 在 `backend/requirements.txt` 中正式纳入 `pypdf>=5.0.0`。
- **Affected Files**: [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py), [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py), [`backend/requirements.txt`](file:///d:/MeiWenfeng-Classroom/backend/requirements.txt)
- **Acceptance Criteria**:
  - [x] `read_file` 支持读取本地 PDF 并能按 `page` 或 `start_page`/`end_page` 准确提取文本；
  - [x] `read_file` 对超长未分页 PDF 提供友好的截断与翻页提示；
  - [x] `execute_bash` 对 `pip install`、`python -m pip install`、`npm i -g` 等包管理命令实现 100% 物理阻断；
  - [x] 自动化测试用例全部绿灯通过。
- **Verification Command**: `pytest backend/tests/test_pdf_reader_and_guardrails.py`

### <a id="issue-30"></a>[ISSUE-30] 聊天多模态图片输入与前端降采样压缩管线 (Multimodal Chat Image Pipeline)
- **Status**: `DONE` (已完成 / 2026-09-13 通过专项单测与前端测试)
- **User Story**: 作为随身课堂用户，我希望在聊天输入框通过点击工具栏按钮、Ctrl+V 粘贴剪贴板截图或文件拖拽快速上传图片并向 AI 提问；系统需在前端自动利用 Canvas 将图片按比例降采样（长边 ≤ 1536px，quality 0.85），避免暴增 Token 和 SQLite 数据库膨胀；AI 导师应能够理解图片并结合人设回答，且会话历史完整保留图片并在前端支持缩略图查看与 Lightbox 原图弹窗预览。
- **What to build**:
  1. **前端图片输入与压缩**: 在 `ChatPanel.jsx` 中增加图片上传按钮、剪贴板粘贴监听、拖拽上传，并基于 HTML5 Canvas 自动降采样至长边 ≤ 1536px、quality 0.85（限制单次至多 4 张，空文本时自动补全默认提示语“请分析这张图片”）；
  2. **消息协议与后端适配**: 在 `backend/routers/chat.py` 中扩展 `Message.images: Optional[List[str]]`，在 `assemble_messages` 中组装为标准 OpenAI Vision 多模态结构 `[{"type": "text", ...}, {"type": "image_url", ...}]`；
  3. **数据持久化与会话记录**: 在 `backend/database.py` 中为 `chat_messages` 表增加 `images TEXT` 字段并提供平滑迁移，在 `memory.py` 会话保存/加载中序列化该字段；
  4. **编辑重发与图片查看**: 在 `App.jsx` 的 `handleEditAndResend` 中保留已有图片附带，并在 `ChatPanel.jsx` 提供图片缩略图气泡与全屏 Lightbox 弹窗；
  5. **自动化测试**: 编写 `backend/tests/test_image_chat_api.py` 与前端 `ChatPanel.test.jsx`。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`backend/tests/test_image_chat_api.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_image_chat_api.py)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 前端支持工具栏点击选择、剪贴板粘贴与文件拖拽上传图片（单次上限 4 张）；
  - [x] 图片上传前自动通过 Canvas 降采样（最大长边 1536px，quality 0.85），纯图片发送时自动填充“请分析这张图片”；
  - [x] 后端组装 OpenAI Vision 标准多模态格式，历史会话在 SQLite 中可靠存取并支持会话级级联删除；
  - [x] 气泡中展示图片缩略图，点击可全屏 Lightbox 预览，编辑重发能保留原图附带；
  - [x] 自动化测试用例（后端与前端）全部绿灯通过。
- **Verification Command**: `pytest backend/tests/test_image_chat_api.py` & `cd frontend && npm test -- --run`

### <a id="issue-31"></a>[ISSUE-31] 模型视觉能力（Vision）动态感知、置灰拦截与管理配置
- **Status**: `DONE` (已完成 / 2026-09-13 全量 TDD 与单测验证通过)
- **User Story**: 作为随身课堂用户，我希望当当前激活的大语言模型不支持多模态识图时，输入框工具栏图片按钮自动置灰禁用，粘贴或拖拽图片时能弹出轻量 Toast 拦截提示，避免向不支持视觉的模型误发请求导致接口抛错；同时，我能在“模型管理”中自主开启或关闭每个模型的“支持图片输入”开关，并与本地网关元数据嗅探深度联动，且在输入框已有待发图片时切换到纯文本模型会有二次确认保护。
- **What to build**:
  1. **数据模型与网关嗅探**: 在 `database.py` 中为 `model_config` 表增设 `supports_vision INTEGER DEFAULT 1` 字段；在 `backend/routers/models.py` 的探测管线中联动网关元数据，并在 `GET /api/chat/models` 和 `POST /models/update` 中透传；
  2. **模型管理设置开关**: 在 `App.jsx` 的模型管理面板中，于“最大返回 Tokens”旁增设“支持图片输入”复选框，允许用户自由配置；
  3. **工具栏置灰与 Tooltip**: 在 `ChatPanel.jsx` 中，当激活模型的 `supports_vision === 0` 时，上传按钮呈现置灰禁用状态（`opacity: 0.35, cursor: not-allowed`），悬停显示提示；
  4. **粘贴/拖拽拦截 Toast**: 当向不支持视觉的模型执行 Ctrl+V 粘贴或拖拽图片时，触发平滑自动消失的 Toast 警告，不添加图片；
  5. **待发图片切换确认**: 当存在待发图片且用户尝试切换至不支持视觉的模型时，前置弹窗确认是否清空图片。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/routers/models.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/models.py)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`backend/tests/test_models_api.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_models_api.py)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
- **Acceptance Criteria**:
  - [x] `model_config` 表及相关 API 支持 `supports_vision` 字段读写；
  - [x] 当前模型不支持视觉时，图片上传按钮处于禁用样式并显示相应提示；
  - [x] 当前模型不支持视觉时，粘贴/拖拽图片被拦截并展示轻量 Toast 提示；
  - [x] 含有待发图片切换至不支持视觉的模型时提供二次确认保护；
  - [x] 后端与前端 TDD 测试用例 100% 绿灯。
- **Verification Command**: `.venv\Scripts\pytest backend/tests/test_models_api.py` & `cd frontend && npm test -- --run`

### <a id="issue-32"></a>[ISSUE-32] 事后清醒转场与好感潮汐回退机制 (Post-Intimacy Cooldown & Tidal Affection Fallback)
- **Status**: `DONE` (已完成 / 2026-09-13 通过全量 TDD 红绿灯测试闭环)
- **User Story**: 作为随身课堂用户与角色扮演者，当行夫妻之事/NSFW后好感度达到 100 时，系统常因极端高好感陷入过度撩拨与沉溺循环，无法正常清醒地探讨代码或聊正事。我希望拥有全套符合人体生理学与情感动力学的拟人化回退保护体系：
  1. **方案 B 比例阻尼衰减制 (SSOT)**：摒弃固定 80/60 吸附点，采用 `max(current_affection - 8, stage_floor)`，单调不增、不破心境阶梯、不发生低位反弹倒涨；
  2. **生理不应期三阶自然累加与应急熔断解耦**：单次高潮置为 10（【事后温存】，5轮自然平复）；二次高潮累加跃迁至 18（【精力透支】）；三次高潮累加跃迁至 24（【余韵温存 / 骨酥肉麻】）；日常事后转场保持温存值，仅 `/cooldown` 斜杠指令作为紧急制动阀才拉满至 25（【绝对制动】）；
  3. **双态自适应防穿模台词**：依据底层 `refractory_period > 0` 智能分流：真事后（`> 0`）伏在怀中喘息看代码，日常专注（`== 0`）端庄名师抚袖授业，绝不在白天工作时说“刚折腾完腿软”；
  4. **单一受控源法则**：好感度纯由大模型/业务指令显式控制，不应期日常自然衰减（每轮 -2，保底 0）彻底由后台状态机管道统一流转；
  5. **单日获取上限扩容**：将 `DAILY_GAIN_CAP` 由 3 提升为 4，形成健康的一周情感潮汐周期。
- **What to build**:
  1. **方案 B 阻尼算式与状态机接口**: 在 `CharacterStateManager` 实现 `get_cooldown_target(current_affection)` 为 `max(affection - 8, stage_floor)`；
  2. **高潮多重累加与自然事后保持**: `trigger_climax` 首次设为 10，二次跃迁至 18，三次跃迁至 24；`modify_state(is_cooldown=True)` 保持当前温存值不变；
  3. **双态自适应斜杠台词**: 在 `slash_handler.py` 根据 `refractory_period > 0` 自适应输出真事后怀中娇软台词或日常专注名师台词；
  4. **提示词与转场律令优化**: 在 `prompts.py` 与 `context_manager.py` 废除下床倒茶断电动作，规范怀中依偎回渡微观三阶段，示例标签更新为 `<property_update is_cooldown="true" />`；
  5. **全栈 TDD 验证闭环**: 在 `backend/tests/test_cooldown_mechanics.py` 补充 14 项完整红绿灯测试并实现至 100% 绿灯。
- **Affected Files**:
  - [`backend/services/character_state.py`](file:///d:/MeiWenfeng-Classroom/backend/services/character_state.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/tests/test_cooldown_mechanics.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_cooldown_mechanics.py)
  - [`docs/architecture/ADR-011_好感度潮汐阻尼衰减与拟人生理冷却架构决策.html`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-011_好感度潮汐阻尼衰减与拟人生理冷却架构决策.html)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 方案 B 阻尼衰减算式测试通过（100->92，85->77，78->75，76->75 保底不倒吸）；
  - [x] 多重高潮累加测试通过（首次 10，二次连战跃迁至 18，三次连战跃迁至 24，四次封顶保持 24）；
  - [x] 自然事后降温保留当前温存值，不暴力置为 25；
  - [x] `/cooldown` 斜杠指令双态自适应台词测试通过（真事后娇软怀中看代码，日常专注端庄授业绝不说腿软）；
  - [x] `prompts.py` 阶段四与转场律令更新为怀中依偎回渡微观三阶段；
  - [x] `DAILY_GAIN_CAP` 升级为 4；
  - [x] 后端 14 项专项单测、全量回归单测 100% 绿灯闭环。
- **Verification Command**: `.venv\Scripts\pytest backend/tests/test_cooldown_mechanics.py backend/tests/test_character_state.py` & `cd frontend && npm test -- --run`

### <a id="issue-33"></a>[ISSUE-33] 实时会话历史边界隔离与防混淆提示词架构重构 (Current Session History Isolation & Anti-Confusion Prompts Pipeline)
- **Status**: `DONE` (已完成 / 2026-10-15 通过全量 TDD 红绿灯测试闭环并由用户肉眼验收通过)
- **User Story**: 作为系统导师，在处理发往大模型的实时组装报文时，我希望当前窗口的活跃对话被显式且无损地包裹在 `<current_session_history>` 边界内，并配以醒目的场域提示词，彻底区分检索出的历史往日记忆归档 (`<retrieved_past_memory_archives>`)、近期日记 (`<recent_journal_summaries>`) 与本窗口实时会话；同时彻底消除陈旧的虚假 `[USER] 你好` 垫底注入，保持真实会话历史各轮次内容绝对纯净。
- **What to build**:
  1. **废除伪造首轮问候**: 在 `context_manager.py` 的 `assemble_messages` 中彻底剔除陈旧的 `has_user_first` 自动填充 `你好` 逻辑，杜绝报文生成虚假的 `[USER] 你好`；
  2. **系统预设末端无缝承接**: 将 `session_history_start`（含中英文导语和 `<current_session_history>`）直接追加至 `[SYSTEM]` 消息最末尾；
  3. **中间轮次保持原汁原味**: `[ASSISTANT]` 开场白示教、用户提问、后续对白均保持原生内容，不作任何包裹侵入；
  4. **末轮用户提问首部分割封闭**: 在末尾用户提问头部插入 `\n---\n</current_session_history>\n[CURRENT ACTIVE SESSION CONVERSATION END ...]\n\n`，随后紧接 `[System Override & Execution Pointer]` 与 `<current_user_instruction>`；
  5. **防混淆提示词强化**: 强化 `<agent_execution_protocol>`、`<retrieved_past_memory_archives>`、`<recent_journal_summaries>` 及尾部 `[System Directive]` 中的交叉引用与隔离指引；
  6. **单测套件同步升级**: 更新 `test_context_manager.py`、`test_compact.py`、`test_model_router_prompts.py` 断言，确保 47 项核心会话与管线测试全绿。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`backend/tests/test_compact.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact.py)
  - [`backend/tests/test_model_router_prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_model_router_prompts.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 彻底消除由开场白触发的伪造 `[USER] 你好` 垫底；
  - [x] `<current_session_history>` 严格放置在 `[SYSTEM]` 消息末尾；
  - [x] 中间所有对白轮次纯净无污染；
  - [x] 最新用户提问开头以 `---` 与 `</current_session_history>` 严密封闭，直接承接执行指针；
  - [x] 会话测试套件全绿，零数据库污染，前端报文视窗验收通过。
- **Verification Command**: `.venv\Scripts\pytest backend/tests/test_context_manager.py backend/tests/test_compact.py backend/tests/test_model_router_prompts.py`

### <a id="issue-34"></a>[ISSUE-34] 角色设定卡更新指令 (/update_persona) 纯系统卡片闭环、多态对象解包与指令别名全链路拦截
- **Status**: `DONE` (已完成 / 2026-10-20 全栈自动化测试通过并通过用户肉眼验收)
- **User Story**: 作为用户，在触发角色设定卡更新（如 `/update_persona`、`/更新人设`、`更新人设`）时，我希望前端界面展示与记忆整理（`summarize_progress`）一致的优雅微光居中状态卡片（包含加载脉冲、完成与错误清晰提示），不再产生破坏沉浸感与格式违规的硬编码虚假角色对白气泡；同时后端与前端多层级拦截指令别名，阻断对话穿透。
- **What to build**:
  1. **前端居中系统状态卡片**: 在 `ChatPanel.jsx` 新增 `persona_update_progress` 卡片（粉红微光阴影、书卷脉冲呼吸图标、完成绿勾、失败警示图标），加载文案对齐为“导师正在提炼并更新角色设定卡，请稍候...”，完成文案对齐为“角色设定卡提炼完毕，人设已同步。”；
  2. **多态对象解包与纯系统闭环**: 在 `commandDispatcher.js` 统一支持中英文指令别名（`['/update_persona', 'update_persona', '/更新人设', '更新人设']`），解析并兼容 SSE 包装的 JSON 对象 `{ text }`，彻底移除硬编码写死在后端的 mock 罐头台词（原台词违规使用纯文本 `【此刻内心】` 打破了 `<monologue>` 协议且污染了上下文），仅以纯系统卡片作为完整反馈；
  3. **后端斜杠指令路由补全**: 在 `slash_handler.py` 中补齐 `_handle_update_persona()` 路由并映射至 `memory.update_persona_stream()`，并在 `chat.py` 补充中文别名拦截；
  4. **全链路防穿透拦截**: 在 `App.jsx` 的 `handleEditAndResend`（二次编辑重发）中注入 `dispatchSystemCommand` 前置拦截，阻断二次编辑时指令穿透至聊天流；
  5. **TDD 自动化测试闭环**: 新增 `commandDispatcher.test.js`，升级 `ChatPanel.test.jsx` 与 `test_routers_chat.py`，全量 5 套件 38 项前端单测与 18 项后端单测 100% 绿灯。
- **Affected Files**:
  - [`frontend/src/services/commandDispatcher.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/services/commandDispatcher.js)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`frontend/src/services/commandDispatcher.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/services/commandDispatcher.test.js)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`backend/tests/test_routers_chat.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_routers_chat.py)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 发送 `/update_persona`、`update_persona`、`/更新人设`、`更新人设` 均唤起居中粉红微光卡片；
  - [x] 卡片三态正常转换，加载态展示“导师正在提炼并更新角色设定卡，请稍候...”，完成态展示“角色设定卡提炼完毕，人设已同步。”；
  - [x] 成功移除写死的 mock 台词，会话不追加任何 `assistant` 气泡，零上下文污染；
  - [x] 二次编辑重发指令不穿透为普通对话气泡；
- **Verification Command**: `npm test -- --run` & `.venv\Scripts\pytest backend/tests/test_routers_chat.py backend/tests/test_cooldown_mechanics.py`

### <a id="issue-35"></a>[ISSUE-35] 自动浓缩与对话压缩模型路由对齐 (Auto-Compaction Model Routing Alignment & Local Model Hijack Defense)
- **Status**: `DONE` (已完成 / 2026-10-22 TDD 自动化测试验证通过，零数据库污染)
- **User Story**: 作为使用本地或私有化自部署大模型（如本地自建 OpenAI 兼容服务）的用户，在触发 `/compact` 手动压缩或会话上下文超出阈值触发 `check_and_auto_compact` 时，我希望大模型提炼纪要时严格使用当前激活的模型接口与模型 ID，绝不被历史陈旧硬编码篡改劫持至 `.env` 中的远程服务地址，保障本地私有化部署的完全可用与离线安全。
- **What to build**:
  1. **模型路由机制对齐**: 在 [`backend/services/compact_service.py`](file:///d:/MeiWenfeng-Classroom/backend/services/compact_service.py) 中重构 `call_llm_for_summary` 的路由解析逻辑，与 Bug #31（`memory_decay.py`）保持高内聚一致；
  2. **本地地址白名单守护**: 增加 `is_local = "localhost" in base_url or "127.0.0.1" in base_url or "0.0.0.0" in base_url` 检测，禁止对本地地址覆写 `base_url`，并允许无 key 访问（缺省填 `no-key-required`）；仅对远程外部模型且数据库无 key 时回退至 `.env` 环境变量；
  3. **透传活跃模型标识**: 准确优先透传当前激活模型的 `selected_model_id`，防止把本地模型名当作远程模型请求；
  4. **TDD 自动化测试闭环（零数据库污染）**: 新建 [`backend/tests/test_compact_routing.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact_routing.py)，以纯 Mock 形式验证本地端点保持、模型 ID 透传及外部模型兜底，完全隔离 SQLite 数据库。
- **Affected Files**:
  - [`backend/services/compact_service.py`](file:///d:/MeiWenfeng-Classroom/backend/services/compact_service.py)
  - [`backend/tests/test_compact_routing.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact_routing.py)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 激活本地模型时，`call_llm_for_summary` 严格使用本地 `base_url` 与 `selected_model_id`；
  - [x] 本地模型请求绝不回退至 `.env` 的 `AIRP_MODEL_BASE_URL`；
  - [x] 远程模型在缺省 API Key 时依然正常支持环境变量读取；
  - [x] 测试全程零数据库污染，单测 100% 绿灯通过。
- **Verification Command**: `.venv\Scripts\pytest backend/tests/test_compact_routing.py backend/tests/test_memory_decay_routing.py`

### <a id="issue-36"></a>[ISSUE-36] 历史会话真实思维链动态剥离与首轮示教保留 (Historical CoT Dynamic Stripping with One-Shot Demonstration Preservation)
- **Status**: `DONE` (已完成 / 2026-10-25 经 TDD 红绿灯测试闭环验证通过)
- **Parent**: `ADR-009` (上下文管线规范) / `ISSUE-33`
- **User Story**: 作为随身课堂与大模型会话引擎（尤其在使用 Tiel-Coder-35B-A3B / CyberTiel 等 3B 活跃参数的 MoE 小模型时），在多轮对话发包组装实时报文（`assemble_messages`）时，我希望首轮动态示教报文（`Dynamic One-Shot Demonstration`）中的标准化六步 `<think>` 范本得到完整保留以维持输出契约约束；同时将后续多轮由模型正式生成的真实 `<think>...</think>` 思维链在内存中动态剥离，仅保留其最终可见对白与状态标签；在完全不改动数据库与前端 UI 的前提下，彻底杜绝历史繁重思维链导致的认知冲突、格式僵化与思维劣化。
- **What to build**:
  1. **首轮动态示教识别与白名单保留**：在 [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages()` 中，保留首个 `assistant` 节点（经 `get_one_shot_demonstration` 包裹）中的标准化示教 `<think> 1. User Intent... </think>` 完整无损；并在 `get_one_shot_demonstration` 中对传入内容进行防御性清洗；
  2. **后续真实历史思维链安全剥离**：在 `assemble_messages()` 遍历历史消息时，针对首个示教助手节点之后的所有后续历史 `assistant` 消息，使用高效正则 `re.sub(r'<think>[\s\S]*?</think>\s*', '', content)` 动态剥离其实际推演产生的 `<think>...</think>`，保留正文台词、`<monologue>` 与 `<property_update>`；
  3. **零数据库与零 UI 污染**：处理完全发生在发包前内存视图（`assemble_messages`）中，SQLite `chat_messages` 保持原汁原味，前端打字机思考折叠框不受任何影响；
  4. **TDD 自动化测试全覆盖**：在 [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 中增加专项单测 `test_assemble_messages_strips_subsequent_historical_think_issue_36`，模拟多轮对话（含八字排盘或大段推理），断言首轮示教 `<think>` 留存、后续各轮 `<think>` 彻底剥除。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 发往 LLM 的实时组装报文视窗（`/api/chat/system_context`）中，首轮动态示教中的标准六步 `<think>` 范本完整展示；
  - [x] 首轮示教之后的所有真实历史 `assistant` 消息中的 `<think>...</think>` 均被动态剥离，不进入 `<current_session_history>`；
  - [x] 数据库（SQLite `chat_messages`）不发生任何离线修改或清洗，前端依然支持查阅历史思考折叠气泡；
  - [x] `pytest backend/tests/test_context_manager.py` 自动化测试集 100% 绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_context_manager.py -v`

### <a id="issue-37"></a>[ISSUE-37] 前端流式块解析器顶级思维链容器隔离、卡片属性嵌套引号支持与推理模型提示脱敏 (BlockParser Top-Level CoT Isolation, Nested Attribute Quotes & Prompt Injection De-escalation)
- **Status**: `DONE` (已完成 / 2026-10-25 经前端 Vitest 与后端 Pytest 自动化测试双绿灯闭环通过)
- **Parent**: `ADR-009` / `ISSUE-06`
- **User Story**: 作为随身课堂前端交互用户，当大语言模型在 `<think>` 思维链内部草拟或规划输出卡片（如 `<explainer>`, `<quiz>`, `<glossary>`, `<mission_proposal>` 等）且思考尚未结束（流式中未输出 `</think>`）时，我希望前端渲染管线将 `<think>` 视为最高优先级的绝对隔离容器；在 `<think>` 内部的任何文本绝不提前触发卡片解析与渲染，既避免卡片早产脱节输出，又防止截断后的思维链残留泄漏至正文气泡；同时卡片属性（如 `title="...被'由心'一破"`）无论包含单双引号嵌套均能稳定解析，后端上下文注入提示词亦不对 MoE 推理模型产生攻击性误导，保证思考过程与最终卡片渲染的绝对稳健。
- **What to build**:
  1. **拓扑切分顺序重构（First-Class Think Isolation）**：重构 [`frontend/src/utils/blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) 中的 `parseAndMergeBlocks`，将 `<think>` 提取提升为第一级边界切分；
  2. **草稿箱沙盒化（CoT Sandbox Non-Interference）**：`<think>` 内部所有字符纯粹输出为 `type: 'thinking'`，无论是闭合还是流式 `running` 态，均绝不提前触发卡片；
  3. **正文下游卡片按序解析（Tier-2 Body Extraction）**：仅对 `<think>` 外部的真实正文文本片段继续提取 `<quiz>`, `<explainer>`, `<glossary>`, `<mission_proposal>` 与清理控制标签；
  4. **卡片属性嵌套引号支持（Robust Nested Quotes Parsing）**：重构 `explainerRegex` 与 `glossaryRegex` 为 `/(?:"([^"]*)"|'([^']*)'|([^\s>]+))/`，彻底解决如 `title="🦊 媚吻锋拆夫君命 · 比劫夺财之坎，被'由心'一破"` 因内含单引号导致 `[^'"<>]` 提前截断无法识别为卡片的缺陷；
  5. **尾部注入提示词降敏（Prompt Injection Paranoia Prevention）**：在 [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 中，将极易诱发小参数推理模型安全防御幻觉的 `[System Override & Execution Pointer]` 与 `system-level injection` 替换为中立规范的 `[Runtime Context Protocol & Execution Pointer]` 与 `automated runtime context`，消除小模型误判“有人在试图覆盖/黑入人设”的虚假 CoT 纠偏；
  6. **前端与后端自动化测试双闭环**：在 [`frontend/src/utils/blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js) 中覆盖草拟卡片拦截及嵌套引号解析（41 项前端单测全绿），同时保持 [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 16 项用例全量通过。
- **Affected Files**:
  - [`frontend/src/utils/blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js)
  - [`frontend/src/utils/blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**:
  - [x] 大模型在 `<think>` 内部拟定 `<explainer>` / `<quiz>` 等草案时，思考气泡不会被截断，卡片绝对不在思考中途早产；
  - [x] 思考结束后正文中的真实 `<explainer>` / `<quiz>` 卡片正常渲染；
  - [x] 卡片属性（如 `title`、`term`）含有单引号或双引号嵌套时正常被解析为卡片，不退化为裸标签或污染正文；
  - [x] 流式过程中未闭合的 `<think>` 内部文本 100% 停留在 `status: 'running'` 的 thinking 块内，正文零污染；
  - [x] 后端报文组装尾部指令脱敏，不含有触发推理小模型注入恐慌的 `System Override` 措辞；
  - [x] 前端测试 `cd frontend && npm test -- --run` 全量绿灯通过（41/41）；
  - [x] 后端上下文管理测试 `pytest backend/tests/test_context_manager.py` 全量绿灯通过（16/16）。
- **Blocked by**: None - can start immediately
- **Verification Command**: `cd frontend && npm test -- --run && pytest backend/tests/test_context_manager.py -v`

### <a id="issue-38"></a>[ISSUE-38] 前端 Markdown 渲染流支持 GitHub Flavored Markdown (GFM) 表格扩展与雅致主题样式渲染 (Markdown GFM Table Support & Theme Styling)
- **Status**: `DONE` (已完成 / 2026-10-25 经前端 Vitest 自动化测试闭环通过)
- **Parent**: `ADR-009` / `ISSUE-06`
- **User Story**: 作为随身课堂用户，当我在输入框中发送带有结构化表格的数据（或复制粘贴带有 Markdown 语法的八字盘、知识对比表格），或者 AI 导师在对话中回复 Markdown 规范表格（如 `| 列1 | 列2 |`）时，我希望前端界面能将其标准解析并渲染为高质感的 HTML 表格（含边框、圆角、交替背景与暗黑模式适配），而不是平铺退化为带有竖线和折叠空格的混乱文本。
- **What to build**:
  1. **安装并挂载 GFM 插件**：在 `frontend/` 安装 `remark-gfm`，并在 [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 及 [`frontend/src/components/PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx) 的 `<ReactMarkdown>` 组件上配置 `remarkPlugins={[remarkGfm]}`；
  2. **定制化表格组件映射 (MarkdownComponents)**：在 `MarkdownComponents` 中定制 `table`, `thead`, `tbody`, `tr`, `th`, `td` 的渲染层，支持自适应宽度与移动端/窄屏横向平滑滚动；
  3. **全局设计系统表格样式 (Theme Table CSS)**：在 [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 中为 `.text-block table` 和 `.markdown-body table` 添加精致现代的毛玻璃/边框与条纹背景样式，完美契合粉色随身课堂暗色/亮色主题；
  4. **TDD 自动化测试闭环**：在 [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 与 [`frontend/src/components/PreviewEditModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.test.jsx) 中增加 Markdown GFM 表格渲染的单元测试。
- **Affected Files**:
  - `frontend/package.json`
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`frontend/src/components/PreviewEditModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.test.jsx)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**:
  - [x] 文本中包含标准 Markdown GFM 表格语法时，被成功解析为 `<table>` 元素并渲染；
  - [x] 表格在亮暗主题下均具备清晰优雅的边框、表头加粗底色、单元格 padding 与圆角溢出保护；
  - [x] 知识档案预览弹窗（`PreviewEditModal`）同步支持 GFM 表格预览；
  - [x] 前端自动化单测 `cd frontend && npm test -- --run` 全量绿灯通过（43/43）。
- **Blocked by**: None — can start immediately
- **Verification Command**: `cd frontend && npm test -- --run`

### <a id="issue-39"></a>[ISSUE-39] 数据库查看器单元格极简原位文本缩放与无图标交互 (DatabaseViewer In-place Cell Scaling & Expansion)
- **Status**: `DONE` (已完成 / 2026-10-26 经 Vitest 单元测试闭环通过)
- **Parent**: `ADR-008` / Built-in DatabaseViewer
- **User Story**: 作为系统开发者或用户，在打开内置数据库查看器审查数据时，我希望点击任意超长或截断的单元格即可原位平滑缩放展开查看完整文本（无需冗余图标干扰视觉），再次点击即可平滑收起回缩，以便我能随时清晰审查完整的对白记录、记忆日志或会话压缩摘要。
- **What to build**:
  1. **原位展开状态管理 (In-place Toggle State)**：在 [`frontend/src/components/DatabaseViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.jsx) 中引入 `expandedCell: { rowIdx, col } | null` 选中状态，点击同一单元格在“截断预览”与“原位展开”间无缝切换；
  2. **废除破坏性硬编码截断**：默认状态保持紧凑限高（如 `max-height: 54px`，溢出省略）；点击展开后渲染完整 `row[col]` 文本（支持自适应最大可视高度如 300px 及局域滚动）；
  3. **无图标极简视觉与微光反馈**：点击单元格时赋予微光边框高亮（`var(--accent-pink)`）与柔和阴影，增加可点击的手型光标（`cursor: pointer`）与辅助提示 title；
  4. **TDD 自动化测试闭环**：在 [`frontend/src/components/DatabaseViewer.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.test.jsx) 建立单元测试，断言点击前截断/限高、点击后展示全文并添加展开类名、再次点击收回。
- **Affected Files**:
  - [`frontend/src/components/DatabaseViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`frontend/src/components/DatabaseViewer.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.test.jsx)
- **Acceptance Criteria**:
  - [x] 数据库查看器单元格无需额外图标，直接点击单元格即可在原位展开并展示完整无截断的文本；
  - [x] 展开时具备舒适的最小宽度（380px），杜绝因表头短文本被挤压成单字细长竖条；
  - [x] 支持右下角自由拖拽拉伸宽高（CSS `resize: both`），并配备防误触折叠保护与“点击收起 ✕”专属操作；
  - [x] 再次点击展开的单元格可平滑收起回退至默认预览状态；
  - [x] 展开单元格拥有优雅的微光高亮焦点及局域滚动条，层级严格处于吸顶表头下方；
  - [x] 前端自动化单测 100% 绿灯通过（47/47）。
- **Blocked by**: None — can start immediately
- **Verification Command**: `cd frontend && npm test -- --run`


### <a id="issue-40"></a>[ISSUE-40] 对话轮次血统追踪与记忆回滚底层接缝 (Turn Lineage Tracking & Memory Invalidation)
- **Status**: `DONE` (已完成 / 测试通过)
- **Parent**: `ADR-007` / Context & Memory Pipeline
- **User Story**: 作为随身课堂记忆与知识库引擎，在将对白沉淀到 `memory_logs` 与 ChromaDB 向量库时，我希望注入 `session_id` 与时序轮次血统（Lineage），并提供原子级单轮逆向回滚端点 `POST /api/chat/sessions/{id}/rollback_step`，以便后续能够安全撤销废弃轮次产生的多余记忆。
- **What to build**:
  1. **元数据血统扩展**：在 `memory_logs` 表与 ChromaDB `conversation_memory` 集合的元数据中，记录 `session_id` 和对应轮次 `chroma_doc_id`；
  2. **原子单轮逆向回滚端点**：在 [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py) 新增 `POST /api/chat/sessions/{session_id}/rollback_step`，接收当前窗口宣称的尾端消息标识；
  3. **防时序漂移断言 (Recency Guard)**：校验传入的当前尾端条目是否确为数据库中最新的一条；若不匹配则拒绝回滚并返回 409 冲突；
  4. **记忆物理清理与撤回**：校验通过后，软标记失效该轮次对应的 `memory_logs`（`status = 'rolled_back'`）并从 ChromaDB 中精准物理删除对应切片；
  5. **自动化单测看护**：编写 `backend/tests/test_memory_rollback.py` 覆盖单轮回滚、防漂移拦截与端到端管道闭环（使用隔离临时数据库）。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/services/chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py)
  - [`backend/services/rag_factory.py`](file:///d:/MeiWenfeng-Classroom/backend/services/rag_factory.py)
  - [`backend/services/ragflow_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/ragflow_client.py)
  - [`backend/services/external_rag_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/external_rag_client.py)
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/tests/test_memory_rollback.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_rollback.py)
- **Acceptance Criteria**:
  - [x] 写入记忆时包含关联的 `session_id` 与 `chroma_doc_id`；
  - [x] 回滚端点能准确校验最新尾端条目，若不匹配返回 409 清晰冲突警告；
  - [x] 回滚成功后，对应轮次的 `memory_logs` 标记为 `rolled_back` 且 ChromaDB 对应向量切片被物理清除；
  - [x] 后端 pytest 测试全量绿灯通过（4/4）。
- **Blocked by**: None
- **Verification Command**: `pytest backend/tests/test_memory_rollback.py -v`

### <a id="issue-41"></a>[ISSUE-41] 链式对话逆序递归栈回滚发包协议与重发对齐 (Recursive Tail-First Unwind & Resend Pipeline)
- **Status**: `DONE` (已完成 / 测试通过)
- **Parent**: [ISSUE-40]
- **User Story**: 作为聊天交互系统，当用户点击任一历史轮次的“重新发送”时，前端与后端严格按照最新尾部条目对齐校验，以逆序递归栈（Tail-first recursive unrolling）形式逐轮安全回滚中间状态，直至目标对白位置，完成洁净重发。
- **What to build**:
  1. **前端递归/逐轮回滚服务模块**：提取 [`frontend/src/services/rollbackService.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/services/rollbackService.js)，在 [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) 的 `handleEditAndResend` 中无缝调度；
  2. **逆序栈解构协议**：自当前最新尾部开始，向后端逐轮请求 `rollback_step`；若遇 409 漂移或网络失败立即中止回滚并弹窗，杜绝脏写；
  3. **干净重发与视图同步**：全部回退成功后，将编辑后的新消息追加并正常发起 `triggerAIResponse`，杜绝孤岛记忆；
  4. **单测看护**：编写 `frontend/src/services/rollbackService.test.js` 覆盖多轮 LIFO 逆序展开、单轮展开与冲突熔断保护。
- **Affected Files**:
  - [`frontend/src/services/rollbackService.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/services/rollbackService.js)
  - [`frontend/src/services/rollbackService.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/services/rollbackService.test.js)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
- **Acceptance Criteria**:
  - [x] 历史消息重新发送时，前端自尾部向前递归逐轮回滚并同步后端状态；
  - [x] 若最新条目校验不通过，拒绝执行回滚并弹出警示；
  - [x] 重发后旧轮次产生的记忆在数据库与向量库中不留残留孤岛；
  - [x] 前端测试全量绿灯通过（50/50）。
- **Blocked by**: [ISSUE-40]
- **Verification Command**: `cd frontend && npm test -- --run`

### <a id="issue-42"></a>[ISSUE-42] 流式标签拦截器防死锁与全栈控制标签防跨行吞噬 (Stream Tag Interceptor Deadlock Defense & Cross-Tag Bleed Protection)
- **Status**: `DONE` (已完成 / 2026-10-26 经前后端全量回归测试闭环通过)
- **Parent**: `ADR-007` / Stream Response Pipeline
- **User Story**: 作为随身课堂用户与流式交互引擎，在大模型于思维链或正文中草拟、提及单闭合控制标签（如 `<property_update>`、`<monologue>`）或正常流式输出长文本时，我希望后端 `TagStreamInterceptor` 绝不因伪代码或未闭合标签陷入永久缓冲死锁，前端 `blockParser` 亦绝不跨多行贪婪吞噬后续故事与教学正文，确保流式输出始终平滑连贯、完整呈现。
- **What to build**:
  1. **后端自闭合标签防死锁 (Self-Closing Only Tags)**: 在 `backend/services/response_pipeline.py` 中明确定义 `SELF_CLOSING_ONLY_TAGS`（如 `property_update`, `memory_decay`, `system_pass`, `finalize_mission`）。若遇到未带 `/>` 的此类标签，严禁将其作为配对容器标签进入 `in_tag = True` 等待闭合标签，直接安全放行，杜绝吞噬死锁。
  2. **后端思维链沙盒流式放行 (<think> Sandbox Awareness)**: 在 `TagStreamInterceptor` 增加 `<think>...</think>` 状态追踪。在思考链流式输出期间，大模型草拟的任何标签纯属规划，全部原样放行，不触发任何副作用标签拦截。
  3. **前端控制标签范围收敛 (Single-Tag Scoped Regex)**: 在 `frontend/src/utils/blockParser.js` 的 `stripControlTags` 中，重构单标签清洗正则（如 `<property_update\b[^>]*\/?>`），严禁使用 `[\s\S]*?` 跨越后续正文或贪婪匹配到文末的真实卡片。
  4. **全栈回归测试看护**:
     - 后端编写 `backend/tests/test_response_pipeline_guard.py`，验证包含草拟 `<property_update>`、`<think>` 内部提及标签、以及常规长文本时的流式连贯性与副作用准确性；
     - 前端在 `frontend/src/utils/blockParser.test.js` 中增加测试用例，断言正文中草拟标签绝不吞噬后续文本。
- **Affected Files**:
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/tests/test_response_pipeline_guard.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_response_pipeline_guard.py)
  - [`frontend/src/utils/blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js)
  - [`frontend/src/utils/blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 当模型在输出中写出 `<property_update>`（无 `/>`）时，后端拦截器不挂起，实时逐 chunk 向外推送；
  - [x] 在 `<think>` 思维链内部草拟的任何标签均安全流向前端，不触发副作用状态机；
  - [x] 正文末尾真实的 `<property_update ... />` 依然能被准确拦截并执行属性更新；
  - [x] 前端 `stripControlTags` 不会因前文出现 `<property_update>` 而跨行抹除后续教学文本；
  - [x] 后端 pytest 与前端 npm test 均 100% 绿灯通过（184/184 pytest, 52/52 vitest）。
- **Verification Command**: `pytest backend/tests/test_response_pipeline_guard.py && cd frontend && npm test -- --run`

### <a id="issue-43"></a>[ISSUE-43] 未闭合卡片防吞噬与卡片内控制标签清洗防护 (Unclosed Card Boundary Lookahead & Explainer Control Tag Sanitization)
- **Status**: `DONE` (已完成 / 2026-10-30 经前后端全量回归测试闭环通过)
- **Parent**: `ADR-007` / Frontend Card Parser & Stream Defense
- **User Story**: 作为随身课堂用户，当大模型生成 `<explainer>` 讲义或 `<glossary>` 术语卡片但末尾遗漏闭合标签时，我希望前端解析器绝不把后续收尾伴读台词与控制标签（`<monologue>`、`<property_update>`）打包吞入卡片内部，且任何卡片内部的控制标签均被彻底清洗过滤，保证内心独白不泄露且界面布局优雅完整。
- **What to build**:
  1. **前端智能前瞻截断 (Smart Boundary Lookahead)**: 在 `frontend/src/utils/blockParser.js` 中，将 `explainerRegex` 和 `glossaryRegex` 的结束回退升级为负向前瞻与控制标签前瞻 `(?:<\/explainer>|(?!(?:(?!<explainer)[\s\S])*?<\/explainer>)(?=<monologue\b|<property_update\b|<quiz\b|<mission_proposal\b|<call_tool\b|<execute_bash\b)|$)`。若标签正常闭合则优先匹配到 `</explainer>`；若模型遗漏闭合标签，则在系统控制标签前自动完成卡片截断，严禁越界吞噬；
  2. **卡片内容纵深清洗 (Card Content Defense-in-Depth)**: 在 `blockParser.js` 组装 `explainer` 与 `glossary` 数据结构时，对 `content` 强制调用 `stripControlTags`，彻底消灭任何嵌套或残留控制标签对 Markdown 渲染的污染；
  3. **后端深模块防御与 Prompt 范式校准**:
     - 在 `backend/services/response_pipeline.py` 的 `_execute_side_effects` 中增加 `_clean_card_content` 清洗函数并采用同构正则防溢出；
     - 在 `backend/services/action_registry.py` 中为 `ActionRegistry` 补全 `execute` 分发接口；
     - 在 `backend/services/prompts.py` 规则 5 中补充 `<explainer> -> 闭合 -> 对话动作 -> <monologue>` 的标准四步时序 Few-shot 样例；
     - 在 `frontend/src/App.jsx` 提取 `currentThought` 时优先使用原始 `lastAsst.content`，避免卡片切分干扰。
  4. **全栈回归单测验证**:
     - 前端在 `frontend/src/utils/blockParser.test.js` 编写未闭合与已闭合卡片下控制标签清洗的专项测试（54 项前端测试全绿）；
     - 后端在 `backend/tests/test_response_pipeline_guard.py` 新增 `test_unclosed_explainer_does_not_swallow_monologue_or_property_update`（185 项后端测试全绿）。
- **Affected Files**:
  - [`frontend/src/utils/blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js)
  - [`frontend/src/utils/blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/services/action_registry.py`](file:///d:/MeiWenfeng-Classroom/backend/services/action_registry.py)
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/tests/test_response_pipeline_guard.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_response_pipeline_guard.py)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 当模型未闭合 `<explainer>` 时，`<monologue>` 与 `<property_update>` 绝不漏入卡片文本中；
  - [x] 正常闭合的卡片中若包含意外控制标签，卡片内容亦被彻底清洗；
  - [x] 前端顶部“此刻内心”能可靠提取未被卡片吞噬的内心独白；
  - [x] 后端保存讲义教材时，不包含任何控制标签杂质；
  - [x] 前后端全量自动化测试 100% 绿灯通过（185 pytest, 54 vitest）。
- **Verification Command**: `pytest backend/tests/test_response_pipeline_guard.py && cd frontend && npm test -- --run`


### <a id="issue-44"></a>[ISSUE-44] 内置数据库查看器全量记录左右翻页与优雅分页导航器 (DatabaseViewer Pagination & Elegant Page Navigator)
- **Status**: `DONE` (已完成 / 2026-10-31 经前后端全量回归测试闭环通过)
- **Parent**: `ADR-008` / Built-in Database Viewer & UX
- **User Story**: 作为随身课堂管理者与开发者，在使用“内置数据库查看器”查看系统数据表（如 `chat_messages`、`memory_logs` 等）时，系统不再受限于硬编码前 200 条记录的截断展示，我希望在弹窗底部拥有简洁、优雅的左右翻页按钮与分页导航条，支持自选每页条数（50/100/200 条/页）并平滑翻阅历史全部记录，提升数据库审查与调试体验。
- **What to build**:
  1. **后端分页聚合统计与元数据回传**: 在 `backend/routers/db_viewer.py` 的 `get_table_data` 接口中，增加对 `limit`（1-500 安全区间）与 `offset`（>=0）的严格边界校验，并引入 `SELECT COUNT(*) as total FROM {table_name}` 查询，在返回字典中完整回传 `total`、`limit` 与 `offset`；
  2. **前端优雅分页器组件与状态驱动**:
     - 在 `frontend/src/components/DatabaseViewer.jsx` 中，引入 `currentPage`（1 起始）、`pageSize`（默认 100）与 `totalCount` 状态；
     - 切换数据表或调整每页条数时，自动重置回第 1 页并按 `offset = (page - 1) * pageSize` 触发数据拉取；
     - 刷新当前表时保留当前翻页位置与页容；
     - 设计并渲染极简优雅的底部翻页条：左侧展示总记录数与当前区间（如 `共 208 条记录 (第 1 - 100 条)`），右侧提供极简下拉选择器（`50 / 100 / 200 条/页`）、轻量级无衬线图标与文字的 `‹ 上一页` 与 `下一页 ›` 按钮、以及 `第 1 / 3 页` 状态指示器；支持精准的 disabled 状态（加载中、首尾页防越界）；
  3. **主题无缝融合样式**: 在 `frontend/src/index.css` 中注入 `.db-pagination-bar`、`.db-pagination-btn`、`.db-pagination-select` 等高质感样式，完全遵循系统 CSS 变量规范（`var(--accent-pink)`、`var(--border-color)` 等）；
  4. **全栈回归测试看护**:
     - 后端编写 `backend/tests/test_db_viewer.py`，覆盖数据表枚举、默认分页、自定义 `limit/offset` 与 404 越界拦截测试；
     - 前端在 `frontend/src/components/DatabaseViewer.test.jsx` 新增 `DatabaseViewer Pagination Feature (ISSUE-44)` 测试集，验证记录数计算、上下翻页偏移量联动、页容量切换重置、以及切换数据表重置页码，共 8 项测试全量绿灯通过。
- **Affected Files**:
  - [`backend/routers/db_viewer.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/db_viewer.py)
  - [`backend/tests/test_db_viewer.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_db_viewer.py)
  - [`frontend/src/components/DatabaseViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.jsx)
  - [`frontend/src/components/DatabaseViewer.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.test.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**:
  - [x] 后端返回完整 `total` 统计值及分页元数据，单表超过 200 条记录不再被物理丢弃；
  - [x] 底部翻页栏提供简洁优雅的左右翻页按钮与清晰的当前页/总页数及行数区间；
  - [x] 点击上一页/下一页、调整条数、切换数据表均正确同步分页请求与视图；
  - [x] 首尾页与加载中状态下翻页按钮优雅禁用防误触；
  - [x] 后端 pytest 与前端 vitest 100% 绿灯通过（3/3 db_viewer pytest, 58/58 vitest）。
- **Verification Command**: `pytest backend/tests/test_db_viewer.py && cd frontend && npm test -- --run`


### <a id="issue-45"></a>[ISSUE-45] 记忆原子单元不分块与长教材标题继承切片重构 (Atomic Memory Unit & Header-Inherited Chunking Refactor)
- **Status**: `DONE` (已完成 / 2026-11-01 经 TDD 全量单测验证闭环)
- **Parent**: `ADR-012` / RAG Knowledge Management & Chunking
- **User Story**: 作为随身课堂用户与长程记忆交互系统，在系统进行语义召回时，我希望 `Memory_Knowledge` 压缩记忆以“单一事件原子胶囊”完整呈现（永不腰斩、永不丢失时间头），而 `Classroom_Knowledge` 长教材在切片时能自动继承章节 Markdown 标题并严格按自然句界断句，彻底根除时间戳脱落与字词被生硬劈开的缺陷。
- **What to build**:
  1. **知识库类型分流策略**: 在 `backend/services/chroma_client.py` 的 `sync_knowledge` 中，识别 `dataset_name="Memory_Knowledge"` 时实施非切片整条入库策略，单块长度上限提升至 1000 字符以上覆盖完整日记；
  2. **教材自然句界与标题继承**: 在 `Classroom_Knowledge` 切片算法中，将切块边界严格对齐至自然段落与句号（`。！？
`），并自动抽取一级与二级标题作为前缀头追加至切片；
  3. **上下文拼装鲁棒性**: 在 `backend/services/context_manager.py` 的 `rag_context` 组装中，对召回片段保持结构化间距与时间感知；
  4. **全栈回归测试看护**:
     - 在 `backend/tests/test_rag_retrieval.py` 增加日记整篇存储测试与长教材标题继承截断测试；
     - 确保现有所有 185 项后端测试保持 100% 绿灯。
- **Affected Files**:
  - [`docs/architecture/ADR-012_记忆原子单元不分块与长教材标题继承切片架构决策.html`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-012_记忆原子单元不分块与长教材标题继承切片架构决策.html)
  - [`backend/services/chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py)
  - [`backend/tests/test_rag_retrieval.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_retrieval.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Acceptance Criteria**:
  - [x] 存入 `Memory_Knowledge` 的每篇压缩日记均作为独立单 Chunk 完整入库；
  - [x] 召回的记忆切片 100% 保留 `【记录时间：...】` 头部与完整学情洞察；
  - [x] 存入 `Classroom_Knowledge` 的切片继承父级章节标题，且切片断句严格止于完整句末标点；
  - [x] 后端 pytest 回归测试 100% 绿灯通过；
  - [x] 零数据库变动，绝不破坏现有 SQLite 数据。
- **Verification Command**: `pytest backend/tests/test_rag_retrieval.py`

### <a id="issue-46"></a>[ISSUE-46] 交互式测验 (Quiz) 静态 Schema 统一定义、选项随机轮换分布与微课指令解耦 (Interactive Quiz Schema SSOT, Answer Randomization & Slash Command De-duplication)
- **Status**: `DONE` (已完成 / 2026-11-12 经全量 192 项回归测试验证闭环)
- **Parent**: `ADR-002`, `ADR-004`, `PLAN-02`
- **User Story**: 作为课堂学习者与出题评测系统，我希望大模型在生成 `<quiz>` 测验时答案位置均匀随机分布（拒绝无脑选 A）、四选项字数等长，并且系统在静态提示词层（`prompts.py`）统一定义三大内容卡片 Schema 与回合闭环示范；同时在动态斜杠指令层（`slash_handler.py`）彻底剥离重复冗余模板，结合 ZPD 三阶梯度实现自适应进退心流闭环。
- **What to build**:
  1. **静态层三大卡片与 Schema 统一**: 在 `prompts.py` 的 `response_format_rules` 中规范 `<glossary>`（行内微卡）、`<explainer>`（讲义长卡）与 `<quiz>`（交互题单卡），规则说明与结构示例完全解耦；
  2. **答案位置随机轮换铁律 (Anti-Tell)**: 在 `prompts.py` 与 `slash_handler.py` 中强制列装答案位置随机分布约束（均匀分布于 0, 1, 2, 3），解开原本 Schema 硬编码 `correct_index: 0` 的锚定；
  3. **出题示范闭环防护**: 补充完整的带 `<quiz>` 回合示范，明确演示 `</quiz> -> 收口台词 -> <monologue> -> <property_update>`，防止出题后漏掉内心独白与状态更新；
  4. **微课动态指令去重与 ZPD 梯度化**: 在 `slash_handler.py` 的 `/lesson` 和 `/lesson_continue` 中彻底移除重复的 15 行 JSON 模板与重复等长规则，节省 ~300 动态 Token；新增 ZPD 三阶认知梯度（0.5-1.0 基础直观概念，1.1-2.0 边界执行流程，2.1-3.0 底层组合机制）；
  5. **自适应进退与好感度激励**: `/lesson_continue` 确立“答对表扬询问推进/挑战高阶题（高阶题>=2.0激励好感度+1），答错耐心归因变式巩固”闭环；
  6. **全栈回归测试看护**: 确保全库 192 项单元与集成回归测试 100% 绿灯。
- **Affected Files**:
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/CHANGELOG.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/CHANGELOG.md)
- **Acceptance Criteria**:
  - [x] `prompts.py` 完成说明与示例解耦，补齐 `<quiz>` 标准 JSON Schema 并演示完整闭环；
  - [x] 出题指令包含答案随机轮换规则，解除 0 索引锚定；
  - [x] `slash_handler.py` 移除重复的 JSON 模板代码，成功瘦身；
  - [x] ZPD 认知梯度与进退心流闭环明确写入 `/lesson` 与 `/lesson_continue`；
  - [x] 全库 192 项 pytest 回归测试全量通过。
- **Verification Command**: `pytest backend/tests/test_context_manager.py backend/tests/test_routers_chat.py backend/tests/test_zpd_tracking.py`

### <a id="issue-47"></a>[ISSUE-47] 通用人设压缩提取元结构与调色盘三元组解耦 (Generic Persona Summarization Meta-Structure & Palette Triad Decoupling)
- **Status**: `DONE` (已完成 / 2026-11-12 经全量回归测试验证闭环)
- **Parent**: `ADR-002`, `PLAN-02`
- **User Story**: 作为人设管理与压缩系统，我希望 `SUMMARIZATION_SYSTEM_PROMPT` 具有跨角色可扩展性，不再硬编码特定角色性格标签（如“自恋海后”、“精致悦己”、“珍爱亲密”），而是提供通用的元提示词结构与动态提取指令（`[从原卡提取性格底色]`、`[从原卡提取亲密底色]`等）；同时将双调色盘（性格调色盘、NSFW调色盘）全面统一为“底色 / 主色调 / 点缀”三元组方法论，在保证严肃教学陪伴底色的同时，将私密亲密部分概括为心理驱动力与事后温存，杜绝低俗解剖描写。
- **What to build**:
  1. **元提示词通用化与插槽规范**: 在 `backend/services/prompts.py` 中重构 `SUMMARIZATION_SYSTEM_PROMPT`，将所有具体字段值替换为通用的 `[Concise summary]` 占位符，支持任意新角色卡（如玄一峰等）；
  2. **调色盘三元组解耦与动态提取**: 性格调色盘与 NSFW 调色盘全面采用 `底色 / 主色调 / 点缀` 结构，指引 LLM 动态从原卡中提取色彩标签；
  3. **动态属性层级收敛**: 维持标准的 `内心的拧巴与纠结` 与 `数值绑定` 双槽位结构，将自我认同自然融入数值与心智演进中，消除分类层级混淆与跨角色适配阻碍；
  4. **高信噪比规则 (Matt Pocock / ADR-002)**: 精简 `<critical_rules>` 至 5 条核心准则，杜绝冗长微观管理；
  5. **教学底色与亲密防护**: 明确在正经办事/学习场景忠实保持引导陪伴风貌，在亲密总结中聚焦心理动机与事后温存（aftercare）。
- **Affected Files**:
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/CHANGELOG.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/CHANGELOG.md)
- **Acceptance Criteria**:
  - [x] `SUMMARIZATION_SYSTEM_PROMPT` 无硬编码特定角色性格标签，完全支持动态提取；
  - [x] 性格调色盘与 NSFW 调色盘统一为“底色 / 主色调 / 点缀”三元组；
  - [x] 动态属性完整保留“自我认同”等关键心智槽位；
  - [x] 后端单元与集成测试全量通过。
- **Verification Command**: `pytest backend/tests -q`

### <a id="issue-48"></a>[ISSUE-48] 【生活/研学】双氛围模式提示词规范与后端全链路路由 (Dual Atmosphere Modes Pedagogy & Full Pipeline Routing)
- **Status**: `DONE` (已完成 / 2026-11-13 经 TDD 全量单测验证闭环)
- **Parent**: `ADR-002`, `PLAN-02`
- **User Story**: 作为学习者，我希望系统支持“生活模式”（家庭温情慢调伴读）与“研学模式”（中国高中至大学水准现代数理逻辑与真实案例，杜绝牵强土味比喻）；同时后端 `ChatRequest` 能够接收 `atmosphere_mode`（`daily` vs `study`），通过动静解耦保持静态 System Prompt 的 100% KV-Cache 命中，并在会话请求中忠实执行。
- **What to build**:
  1. **双氛围静态规范与解耦**: 在 `backend/services/prompts.py` 中重构 `<pedagogy_and_worldview>`，定义 `[ATMOSPHERE_MODE: DAILY]` 与 `[ATMOSPHERE_MODE: STUDY]` 静态准则（研学模式明确高校数理水准、现代科技与工程案例、知性伴读）；
  2. **API 请求参数扩充**: 在 `backend/routers/chat.py` 的 `ChatRequest` 中增加 `atmosphere_mode: Optional[str] = "daily"`（默认为生活模式）；
  3. **动态执行指针精准指派**: 在 `backend/services/context_manager.py` 的 `assemble_messages()` 中，通过 `tail_injection` 运行时协议注入 `<active_atmosphere_mode>` 标签，确保大模型严格依循所选模式输出且不污染静态 KV-Cache；
  4. **全栈回归测试看护**: 编写针对双模式注入与路由的单元测试，确保现有 192 项回归测试全部保持绿灯。
- **Affected Files**:
  - [`backend/services/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`backend/tests/test_routers_chat.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_routers_chat.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] `prompts.py` 静态模版明确区分生活模式与严谨现代研学模式规范；
  - [x] `ChatRequest` 接受 `atmosphere_mode` 参数，默认值为 `"daily"`；
  - [x] `context_manager` 运行时尾部注入生效的氛围模式指示；
  - [x] 后端单元测试 100% 绿灯。
- **Verification Command**: `pytest backend/tests/test_context_manager.py backend/tests/test_routers_chat.py`

### <a id="issue-49"></a>[ISSUE-49] 前端【生活/研学】状态胶囊切换器与微课上课引导微卡 (Frontend Atmosphere Switcher & In-Chat Lesson Guidance)
- **Status**: `DONE` (已完成 / 2026-11-13 经 Vitest 全量 60 项测试验证闭环)
- **Parent**: `ISSUE-48`, `PLAN-02`
- **User Story**: 作为前端用户，我希望在右侧状态栏【精简】按钮右侧拥有一个同等的【生活/研学】圆框切换按钮，随时可手动切换氛围状态并持久化到本地（默认初始为生活）；当在“生活”状态下触发 `/lesson` 授课时，聊天流内能呈现轻量级引导微卡（点击一键切换为研学）。
- **What to build**:
  1. **UI 切换胶囊按钮**: 在 `frontend/src/components/StatusPanel.jsx` 的【精简/原版】按钮右侧新增同等圆框按钮（粉色高亮表示研学，透明表示生活），点击无缝切换；
  2. **状态管理与存储**: 在 `frontend/src/App.jsx` 中添加 `atmosphereMode` 状态（初始化优先读取 `localStorage.getItem('atmosphere_mode') || 'daily'`），切换时追加简洁无括号的系统提示（`[模式切换] 已切换氛围模式为：研学模式` / `生活模式`）；
  3. **请求负载集成**: 在 `App.jsx` 发起 `/api/chat` 请求时将 `atmosphere_mode: atmosphereMode` 传入请求体；
  4. **上课感知与一键切换微卡**: 当处于 `daily` 模式且检测到上课指令（如 `/lesson`）时，在聊天气泡中展示轻量提示微卡（`💡 当前处于生活模式，点击此处【一键切换为研学】以启用高校水准精确推导`），点击立即切换为研学模式；
  5. **前端测试适配**: 更新 `StatusPanel.test.jsx` 与 `ChatPanel.test.jsx`，断言切换与点击回调。
- **Affected Files**:
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/StatusPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 状态栏出现【生活/研学】对称圆框，点击切换状态并更新存储；
  - [x] 切换时在聊天流呈现与人设切换对称的简洁系统提示；
  - [x] `/api/chat` 请求准确携带当前 `atmosphere_mode`；
  - [x] 生活模式下触发授课出现一键切换微卡，点击即刻切为研学；
  - [x] 前端测试用例 100% 通过（60 passed）。
- **Verification Command**: `npm --prefix frontend test -- --run`

### <a id="issue-50"></a>[ISSUE-50] PolyStrata 推理引擎 Tool Calling 400 根治与 Tool Calls Dict 规范化 (已废止 / 回归标准 OpenAI 协议)
- **Status**: `SUPERSEDED` (已由 Bug #48 废止并取消 `kvmem-poly` 专项适配，回归标准 OpenAI JSON 字符串契约)
- **Parent**: `PLAN-02`
- **User Story**: （历史记录）原为迁就旧版 PolyStrata Jinja 模板在 `agent_executor.py` 中强行将 `tool_calls` 参数转为 `dict`；后实测会破坏标准 OpenAI 兼容网关（HTTP 400 `invalid_json`）且项目已终止 `kvmem-poly` 优化，相关代码已于 Bug #48 全面废止并恢复为标准 OpenAI JSON 字符串。
- **Affected Files**:
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py)
  - [`backend/tests/test_agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_executor.py)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
- **Verification Command**: `pytest backend/tests/test_agent_executor.py`

### <a id="issue-51"></a>[ISSUE-51] 上下文双层场域隔离与 KV Cache 静态基石前缀加速理顺 (Context Dual-System Memory Fence & Static Frozen KV-Cache Acceleration)
- **Status**: `DONE` (已完成 / 2026-11-13 经全量单测与架构验收闭环)
- **Parent**: `PLAN-02`
- **User Story**: 作为系统架构师，我希望在兼顾通用推理引擎 KV-Cache 前缀加速（LCP 最长公共前缀命中）的同时，坚决捍卫双系统业务铁律：保留 `<current_session_history>`（防 RAG 历史记忆召回幻觉的认知屏障）与动态 `<current_time>`（生命周期作息与好感度演化的物理脉搏），理顺上下文动静装配层级。
- **What to build**:
  1. **静态基石冻结**: 保证 `formatted_messages[0]`（System Prompt）纯净且单会话字节级恒定，锁定长上下文前缀 KV-Cache 命中；
  2. **历史轮次追加不可变**: 通过 `assemble_messages()` Step 1 统一固化 `[YYYY-MM-DD HH:MM]` 标尺，杜绝跨轮次逆向标签变异；
  3. **动态尾部注入口收敛**: 动态时间戳与运行态协议严格挂载于最新一条 User 消息内部，兼得业务动态感知与底层前缀稳定。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/CHANGELOG.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/CHANGELOG.md)
- **Acceptance Criteria**:
  - [x] 完整保留 `<current_session_history>` 与 `<current_time>` 业务标签；
  - [x] System 静态基石单会话保持字节级不变，享受持久前缀缓存；
  - [x] 全量 `test_context_manager.py` 测试全部绿灯。
- **Verification Command**: `pytest backend/tests/test_context_manager.py`

### <a id="issue-52"></a>[ISSUE-52] 智能体自主记忆探针与日记检索工具 (`search_memory`) 核心引擎与受限两跳检索 (Active Memory Search Tool & Bounded Two-Hop Engine)
- **Status**: `DONE` (已完成 / 2026-11-15 经后端全量单测与架构回归双绿灯验证)
- **Parent**: `PLAN-03`, `PLAN-02`
- **User Story**: 作为大模型伴读导师，当记不太清或需要回查往昔聊天记录与日记本内容时，我希望在 `<think>` 推演阶段自主调用受限步数的两跳 `search_memory` 工具，先浏览短摘要索引/时间线，再按需展开具体日记或前后 `±2` 轮干净对话，在纯客观信息支撑下自然延续对话。
- **What to build**:
  1. **两跳三模态工具契约与 Schema 注册**: 在 `backend/services/agent_tools.py` 中新设 `SearchMemoryTool(AgentTool)`（`is_safe = True`），支持 `mode="search" | "timeline" | "expand"`、`query`、`target` (`journals`/`conversations`/`all`)、`date_range`、`limit`（默认 5，上限 15）、`source_type`、`record_id` 与 `context_turns`，注册至 `TOOL_REGISTRY["search_memory"]`；
  2. **检索与清洗深模块实现**: 新建 `backend/services/memory_search_engine.py`，针对 `memory_logs` 与 `chat_messages` 执行参数化查询与日期筛选，自动剥离 `<think>`/`<monologue>`/`<property_update>` 控制标签；`search`/`timeline` 返回 ~150 字短摘要目录（含 ID），`expand` 返回完整日记或同会话上下文窗口；空结果返回纯客观事实提示，严禁注入任何情绪或台词引导；
  3. **探索步数硬边界保护**: 在 `backend/services/agent_executor.py` 中对单轮 `search_memory` 调用设置上限（`MAX_MEMORY_SEARCH_STEPS = 3`），超限后跳过查库直接返回客观收敛提示；
  4. **流式调度与安全护栏**: 在 `stream_parser.py` 中将 `search_memory` 加入 `KNOWN_TOOL_NAMES` 与伪 XML 过滤正则；在 `tool_engine.py` 中按 `mode` 格式化可读命令字符串并受 `_sanitize_tool_output` 40,000 字符全局上限防护；
  5. **纯客观工具协议注入**: 在 `backend/services/context_manager.py` 的 `get_cross_reference_protocol()`（`<environment_constraints>` 与 `<execution_framework>` Step 2 `Tool Selection`，挂在动态尾部，不动 `static_system_prompt`）中补充纯英文客观指南，明确 `search_memory` 仅查历史对话与日记（不与 `grep_search`/`read_file` 混用）、两跳用法与最多 2–3 次探索上限（零人设台词脚本）；
  6. **单测覆盖**: 新增 `backend/tests/test_memory_search_tool.py`，覆盖 Schema 校验、`search`/`timeline` 预览与标签清洗、`expand` 完整日记与会话边界窗口、日期过滤、空结果与步数硬上限拦截。
- **Affected Files**:
  - [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py)
  - [`backend/services/memory_search_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py)
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py)
  - [`backend/services/stream_parser.py`](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py)
  - [`backend/services/tool_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/tool_engine.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_memory_search_tool.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] `search_memory` 在 `TOOL_REGISTRY` 中成功注册并暴露合法的 OpenAI Tool Schema（支持 `search` / `timeline` / `expand`）；
  - [x] `search`/`timeline` 能按关键词或日期范围（`2026-10`、`2026-10-15`、`recent_7d`）召回清洗后的 ~150 字短摘要及 ID，单次默认 5 条、上限 15 条；
  - [x] `expand` 能展开完整日记或同会话 `record_id` 前后对话窗口（绝不跨 `session_id` 越界，剥离 `<think>`）；
  - [x] 单轮 `search_memory` 超过 3 次调用时由 `AgentExecutor` 硬性兜底收敛，且所有工具提示/返回体均不含任何表演台词脚本；
  - [x] 后端单元测试 100% 绿灯通过。
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_memory_search_tool.py backend/tests/test_agent_executor.py backend/tests/test_agent_tools.py backend/tests/test_context_manager.py`

### <a id="issue-53"></a>[ISSUE-53] 前端 `Remembering...` 记忆回想动效卡片与连续检索收敛折叠 (Frontend Remembering... UI Card & Grouped Stream Trace)
- **Status**: `DONE` (已完成 / 2026-11-15 经前端 Vitest 与生产构建双绿灯验证)
- **Parent**: `PLAN-03`, `ISSUE-52`
- **User Story**: 作为前端学习者，当 AI 导师在后台翻阅往昔聊天记录与日记本时，我希望聊天流中呈现一张带柔和呼吸脉冲点的 `Remembering...` 状态卡片（多步连续翻找自动收敛为单张卡片不刷屏），并支持点击展开查看每一步检索的关键词与翻出的档案内容。
- **What to build**:
  1. **Friendly Name 与卡片映射**: 在 `frontend/src/components/ChatPanel.jsx` 的 `ToolBlock` 中，将 `block.tool_name === 'search_memory'` 映射为友好名称 `Remembering...`；
  2. **连续检索收敛分组**: 将同一条回答中相邻的连续 `search_memory` tool block（例如先 `search` 后 `expand`）在渲染层合并为单张 `Remembering...` 多步卡片，避免多跳检索在对话气泡上方刷屏；
  3. **视觉状态呼吸灯与折叠面板**: 运行态显示柔和脉冲呼吸指示，全部完成后转为平静完成态；默认折叠，点击展开后按步序呈现各跳的 `IN`（检索参数/目标）与 `OUT`（结构化记忆摘录）；
  4. **组件单元测试**: 编写 Vitest 自动化测试，断言 `search_memory` 渲染为 `Remembering...`，以及连续多次 `search_memory` 块正确折叠合并与展开。
- **Affected Files**:
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 前端聊天流接收到 `search_memory` 工具调用时，卡片标题显示为 `Remembering...`；
  - [x] 同一轮连续多次 `search_memory` 调用收敛展示为单张 `Remembering...` 卡片（单次调用体验保持兼容）；
  - [x] 运行态拥有明确的脉冲呼吸灯动效，完成态默认收起，支持点击头部展开查看各步 `IN`/`OUT`；
  - [x] 前端测试用例 100% 绿灯。
- **Verification Command**: `npm --prefix frontend test -- --run`





### <a id="issue-54"></a>[ISSUE-54] 数学公式 (KaTeX) 渲染管线与 Markdown 插件单一点 (Math Rendering Pipeline & Markdown Plugin SSOT)
- **Status**: `DONE` (已完成 / 2026-11-13 经前端 Vitest 与生产构建双绿灯验证)
- **Parent**: `ISSUE-38` (Markdown GFM 渲染扩展) / `Bug #40`
- **User Story**: 作为研学模式下研读数理课程的随身课堂用户，当 AI 导师在气泡中输出傅里叶变换、欧拉公式这类 `$$...$$` 行间公式与 `$...$` 行内公式时，我希望它们被渲染为排版精良的数学公式（长公式在窄屏内可横向滚动而不撑破气泡），而不是以源码形式原样裸露；知识档案预览弹窗中的讲义公式亦须保持一致效果。
- **What to build**:
  1. **插件单一点 (SSOT)**：新建 `frontend/src/utils/markdownPlugins.js`，统一导出 `remarkPlugins = [remarkGfm, remarkMath, remarkDisplayMathFromDoubleDollar]` 与 `rehypePlugins = [rehypeKatex]`，聊天气泡、讲义卡片、知识档案预览三处渲染面全部复用；
  2. **行间公式提升插件**：实现 `remarkDisplayMathFromDoubleDollar`，依据 `node.position` 切片原始 markdown 判定分隔符，仅把源自 `$$` 的 `inlineMath` 节点目标类名由 `math-inline` 改写为 `math-display`，交由 `rehype-katex` 以 display 模式渲染；单美元 `$...$` 行内公式不受影响；
  3. **依赖与样式接入**：安装 `remark-math` / `rehype-katex` / `katex`，在 `main.jsx` 引入 `katex/dist/katex.min.css`，并在 `index.css` 为 `.katex-display` 增加宽度限制、横向平滑滚动与主题色继承；
  4. **TDD 自动化测试闭环**：新增 `frontend/src/utils/markdownPlugins.test.jsx`，覆盖行间公式块、行内公式、同段混排、`\text{ Hz}` 单位公式无解析报错、GFM 表格能力未被破坏、无公式文本原样保留。
- **Affected Files**:
  - [`frontend/src/utils/markdownPlugins.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.js)
  - [`frontend/src/utils/markdownPlugins.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.test.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx)
  - [`frontend/src/main.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/main.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 气泡中 `$$...$$` 渲染为独立的 `.katex-display` 行间公式块，`$...$` 渲染为行内 `.katex` 节点，页面不再出现裸美元符；
  - [x] 句子中间被粘连的 `$$...$$` 亦被提升为行间公式，长公式限宽并可横向平滑滚动；
  - [x] 知识档案预览弹窗（`PreviewEditModal`）与聊天气泡、讲义卡片共用同一套插件配置，杜绝改一处漏一处；
  - [x] 含 `\text{ Hz}` 等命令的公式不触发 KaTeX 解析报错，GFM 表格能力沿用未退化；
  - [x] 前端全量单元测试 66 项与生产构建 `vite build` 双双绿灯（KaTeX 字体随产物打包）。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run` & `npm --prefix frontend run build`

### <a id="issue-55"></a>[ISSUE-55] 右侧状态面板加宽与顶部胶囊按钮防挤压 (Right Status Panel Width & Header Pill Anti-Cramping)
- **Status**: `DONE` (已完成 / 2026-11-13 经前端 Vitest 与生产构建双绿灯验证)
- **Parent**: `ISSUE-49` (生活/研学状态胶囊切换器) / `Bug #41`
- **User Story**: 作为使用右侧导师状态栏的用户，当【媚吻锋】【精简/原版】【研学/生活】三个胶囊按钮并排时，我希望它们与区块标题都能完整单行展示，而不是被挤成「媚吻 / 锋」「精 / 简」「研 / 学」两行；同时面板本身略微加宽，让内心独白与知识库列表获得更舒展的阅读宽度。
- **What to build**:
  1. **面板加宽与宽度单一点**：将 `.right-panel-container` 由 `300px` 提升至 `344px`（按标题 111px + 三按钮 162px + 间距 10px ≈ 283px 实测余量推导），并把 `.right-panel` 的硬编码 `width: 300px` 改为 `width: 100%`，令容器成为宽度 SSOT，消除内外两层各自写死宽度的隐患；
  2. **胶囊按钮防挤压**：在 `StatusPanel.jsx` 中提炼 `pillStyle({ active, muted })` 统一三按钮的内联样式（原为三份近乎逐字重复的样式对象），新增 `whiteSpace: 'nowrap'`、`flexShrink: 0`、`lineHeight: 1`，并把 `padding: '2px 10px'` 修正为 `'0 10px'` 以保证 `height: 24px` 不因上下内边距溢出；
  3. **移除重复挤压源**：删去按钮组上多余的 `marginRight: '14px'` 与 `marginTop: '2px'`（`panel-header` 已有 `padding: 0 20px` 且 `align-items: center`），并在标题容器上加 `whiteSpace: 'nowrap'`、`overflow: 'hidden'`、`minWidth: 0`，保证极端窄屏时标题优先省略而非折行；
  4. **TDD 自动化测试闭环**：在 `StatusPanel.test.jsx` 新增两项单测，断言三个胶囊按钮均具备 `white-space: nowrap` 与 `flex-shrink: 0`、按钮组不再叠加多余右外边距、区块标题容器为单行且溢出隐藏。
- **Affected Files**:
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/components/StatusPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 右侧面板加宽至 344px，「此刻内心」独白与知识库列表获得更舒展的阅读宽度；
  - [x] 【媚吻锋】【精简/原版】【研学/生活】三按钮 100% 单行展示，不再折成两行；
  - [x] 区块标题「导师与授课状态」单行展示，不再折成两行；
  - [x] `.right-panel` 宽度改由容器统一控制，消除硬编码宽度重复定义；
  - [x] 前端全量单元测试 68 项与生产构建 `vite build` 双双绿灯。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run` & `npm --prefix frontend run build`

### <a id="issue-56"></a>[ISSUE-56] 右侧栏心智与全景式记忆中枢改造、自动/手动整理切换与静默计数追平机制 (Phase 1: Agent Persona & Memory Cognition Panel, Auto/Manual Summarization Switcher & Silent Catch-up)
- **Status**: `DONE` (已完成 / 2026-11-13 经前后端全量单测与构建验证)
- **Parent**: `PLAN-02`, `ISSUE-49`
- **User Story**: 作为使用随身课堂的学习者，我希望右侧面板从混杂静态文件树中解脱，完全升格为「导师感知与记忆系统」。下半区常驻全景式记忆中枢：提供【自动整理 / 手动整理】切换开关，在手动模式下暂停后台自动浓缩并静默累加未整理计数，提供一键 `[立即归档]` 按钮与最近浓缩日记时间轴；切回自动后若达到阈值立即静默追平整理；上半区常驻当前学习课题卡片与拟定期锁定动效。
- **What to build**:
  1. **右侧栏下半区全景式记忆管理面板**：
     - 剥离原下半区文件树，替换为全新的「记忆与学情沉淀」卡片；
     - 顶部配备【自动 / 手动】整理切换胶囊按钮，持久化至 `localStorage` 与 `ChatRequest` 透传；
     - 提供未整理记录进度条（如 `2 / 10 轮`，满 10 轮触发浓缩），并带有手动模式状态提示；
     - 提供 `[ 立即归档 ]` 按钮（触发 `/api/chat/memory/summarize`，免手敲 `/summarize`）；
     - 渲染最新 3 篇已浓缩日记（Level 1）折叠卡片列表，支持快速查阅与一键打开数据库查看器；
  2. **右侧栏上半区课题卡片与拟定锁定**：
     - 在「此刻内心」下方常驻精致的「当前学习课题卡片」，展示当前课题与状态；
     - 拟定期（`is_drafting`）时保持安全锁定动效与确认提示；
  3. **后端自动整理触发门禁与追平逻辑 (Gatekeeper & Catch-up Engine)**：
     - 在 `backend/services/response_pipeline.py` 中判断 `auto_summarize`，若为手动模式则跳过后台异步 `process_memory_decay`，仅记录原始交互与未浓缩计数；
     - 切回自动模式时，若 `uncompacted_count >= 10`，立即在后台异步发起追平整理，前端显示微型进度状态；
     - 新增 `GET /api/chat/memory/status` 接口，提供未整理计数、总篇数及最新 3 篇已浓缩日记摘要；
  4. **自动化测试覆盖**：
     - 前端编写 `StatusPanel.test.jsx`，覆盖模式切换、进度条、立即归档触发与日记流展示；
     - 后端编写针对 `response_pipeline.py`、`memory.py` 的用例，测试手动模式阻断、自动模式追平与状态查询。
- **Affected Files**:
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py)
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/services/memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/tests/test_memory_decay_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_decay_handler.py)
  - [`frontend/src/components/StatusPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 前端右侧栏下半区升级为全景式记忆中枢，支持【自动/手动】整理模式切换与持久化；
  - [x] 手动模式下后台不自动派发大模型记忆总结任务，不挤占推理资源，计数静默累加；
  - [x] 手动模式下提供 `[ 立即归档 ]` 按钮可一键触发记忆整理；
  - [x] 切回自动模式后，若累计未整理条数达到阈值，立即自动追平完成浓缩；
  - [x] 面板展示最新 3 篇日记时间轴卡片与进度条；
  - [x] 右侧栏上半区展示精致的课题卡片与拟定期安全锁定；
  - [x] 前后端自动化测试 100% 绿灯。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_memory_decay_handler.py` & `npm --prefix frontend test -- --run StatusPanel`

### <a id="issue-57"></a>[ISSUE-57] 内置数据库查看器移动端响应式全宽、侧栏折叠与零 Emoji 极简排版 (DatabaseViewer Mobile Responsive Full-width, Collapsible Sidebar & Clean Zero-Emoji Layout)
- **Status**: `DONE` (已完成 / 2026-11-13 经全量 Vitest 单测与生产构建双绿灯验证)
- **Parent**: `Bug #42` (移动端数据库查看器侧栏严重挤压)
- **User Story**: 作为使用手机或窄屏设备查阅学习记录与系统状态的用户，当我打开内置数据库查看器时，我希望弹窗自适应铺满手机屏幕，左侧写死 200px 的列表自动隐藏并由顶部简洁的原生下拉选择框替代，把 100% 宽度全部留给数据表格与横向滑动；同时桌面端支持侧边栏一键收起折叠；界面彻底移除一切 emoji，呈现简洁优雅的工程美学。
- **What to build**:
  1. **移动端自适应全宽与响应式类**: 改造 `DatabaseViewer.jsx` 弹窗外框，移除纯内联写死宽度，引入 `.db-viewer-modal` 类，在窄屏（<=768px）下自动铺展至 `width: 96%`、`height: 92vh`；
  2. **移动端表下拉选择器**: 窄屏下隐藏固定 200px 侧栏，在顶部工具栏以优雅简洁的 `<select>` 下拉框供用户单手切换数据表，100% 宽度留给数据表格；
  3. **PC 桌面端侧栏折叠支持**: 增加 `isSidebarCollapsed` 状态与收起/展开按钮，让桌面端用户在查阅超宽字段时亦可快速收起左侧栏；
  4. **零 Emoji (Zero Emoji) 极简工程化**: 彻底清理界面中所有 emoji（提示灯泡、刷新旋转等），替换为纯净的矢量 SVG 图标与清爽文案；
  5. **分页栏防折行优化**: 在窄屏下对分页说明与按钮文字进行自适应紧凑化，杜绝在窄屏发生折行错位；
  6. **TDD 自动化测试闭环**: 在 `DatabaseViewer.test.jsx` 增加响应式下拉选择、侧栏折叠切换及全文本零 Emoji 断言。
- **Affected Files**:
  - [`frontend/src/components/DatabaseViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.jsx)
  - [`frontend/src/components/DatabaseViewer.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.test.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`docs/planning/bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 移动端（<=768px）弹窗宽度自适应铺展为 96%，高度 92vh；
  - [x] 移动端左侧 200px 栏自动隐藏，顶部工具栏提供简洁原生下拉框可快速切换数据表；
  - [x] 桌面端提供收起/展开左侧栏的平滑切换按钮；
  - [x] 组件及弹窗内不包含任何 emoji 字符，采用纯净矢量图标与清爽文案；
  - [x] 分页栏在移动端自适应紧凑排版不换行；
  - [x] 前端自动化单元测试 100% 绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run DatabaseViewer` & `npm --prefix frontend run build`

### <a id="issue-58"></a>[ISSUE-58] 顶部知识与微课档案库大屏弹窗与分课程项目目录隔离系统 (Phase 2: Knowledge Library Studio Modal & Multi-Course Project Directory Isolation System)
- **Status**: `DONE`
- **Parent**: `PLAN-02`, `ISSUE-56`
- **User Story**: 作为使用随身课堂的学习者，我希望在顶部导航栏拥有独立的「知识与微课档案库」入口按钮，点击后弹出一个宽屏沉浸式文档大屏；支持根据当前课程课题名称切换文件目录（每个课程计划拥有独立的 Lessons/Sandbox/References/LDRs 目录），彻底避免不同课程资料相互串扰；并在右侧栏移除旧文件树后将精力聚焦于导师心智与记忆。
- **What to build**:
  1. **导航栏独立入口与状态联动**：
     - 在顶部 HeaderBar 增加 `[ 知识与微课档案库 ]` 纯矢量 SVG 图标按钮（严禁 emoji）；
     - 当处于目标拟定期（`is_drafting`）时，该按钮呈现安全锁定状态角标；
  2. **知识与微课档案大屏弹窗 (`KnowledgeLibraryModal.jsx`)**：
     - 新建弹窗组件，左侧展示结构化目录树，右侧直接嵌入宽屏 Markdown 精读与编辑视图；
     - 顶部设计「课程课题切换器（Course Project Selector）」；
  3. **分课程项目目录隔离体系 (Directory Isolation Architecture)**：
     - 规范 `data/materials/courses/<course_id>/`（或课题目录映射），隔离各课程的 `Lessons/`、`Sandbox/`、`References/` 与 `LDRs/`；
     - 默认兼容根目录 `data/materials/` 作为全局基础课程；
     - 后端提供针对指定课题目录的文件扫描与保存接口，防范跨课程数据串扰；
  4. **全链路自动化测试**：
     - 覆盖弹窗展开、目录树渲染、课程切换、文件预览与保存 RAG 同步。
- **Affected Files**:
  - `frontend/src/components/KnowledgeLibraryModal.jsx`
  - `frontend/src/components/KnowledgeLibraryModal.test.jsx`
  - `frontend/src/App.jsx`
  - `frontend/src/index.css`
  - `backend/services/materials_manager.py`
  - `backend/routers/course.py`
  - `backend/tests/test_materials_courses.py`
  - `docs/planning/01_sprint_tasks.md`
- **Acceptance Criteria**:
  - [x] 顶部导航栏提供清晰的知识档案库入口图标；
  - [x] 弹窗左侧大纲树，右侧宽屏预览/编辑，排版优雅；
  - [x] 支持按课程课题项目切换查看独立目录，各课程文件物理隔离无串扰；
  - [x] 拟定期安全锁定正确联动；
  - [x] 前后端自动化测试 100% 绿灯。
- **Blocked by**: `ISSUE-56` (Phase 1 记忆中枢就绪后接续)
- **Verification Command**: `npm --prefix frontend test -- --run KnowledgeLibraryModal` & `pytest backend/tests/test_materials_courses.py`

### <a id="issue-59"></a>[ISSUE-59] 知识档案库移动端自适应穿梭布局与顶部图标工程美学统一 (Knowledge Library Mobile Responsive Drill-Down & Header Icon Aesthetic Alignment)
- **Status**: `DONE`
- **Parent**: `ISSUE-58`, `PLAN-02`
- **User Story**: 作为在手机或窄屏设备上学习的用户，我希望在顶部导航栏看到与数据库图标风格完全统一的知识档案库纯矢量图标；打开档案库时，移动端能够像数据库查看器一样自适应全宽展示，并在「目录大纲」与「文档工作台」之间提供优雅的单列穿梭导航，彻底消除双列并排导致的文本单字折行与挤压爆框。
- **What to build**:
  1. **顶部导航栏图标风格与数据库完全对齐**：
     - 将 `App.jsx` 中长方形药丸按钮重构为与数据库查看器同款的 `cc-icon-btn`（统一 14x14 矢量 SVG 图标、同尺寸微交互悬停与定位锁定小黄点）；
     - 去除突兀的裸露文字，还原简洁纯净的统一顶栏视觉节奏；
  2. **知识档案库移动端单列自适应穿梭系统 (Master-Detail Drill-Down UX)**：
     - 参考 `DatabaseViewer` 响应式规约（`@media (max-width: 768px)`），弹窗自适应扩大至 `width: 96%`、`height: 92vh`；
     - 移动端（<=768px）下自动启用单列穿梭机制（`mobileView: 'tree' | 'workbench'`）：
       - 默认展示全宽目录大纲树，课程选择器与新建按钮自适应折行排版；
       - 点击文件后，平滑穿梭至 100% 全宽文档工作台；
       - 工作台顶部增加 `[ < 返回大纲 ]` 纯矢量箭头按钮，点击即刻返回大纲树挑选其他文件；
     - 桌面端（>768px）无缝恢复宽屏双列 Studio 模式，双端零摩擦体验；
  3. **严格零 Emoji (Zero Emoji) 审查与全链路测试**：
     - 严格杜绝任何 emoji 字符，更新 `KnowledgeLibraryModal.test.jsx` 与 `App.test.jsx` 覆盖移动端穿梭状态与图标统一性。
- **Affected Files**:
  - `frontend/src/App.jsx`
  - `frontend/src/components/KnowledgeLibraryModal.jsx`
  - `frontend/src/index.css`
  - `frontend/src/components/KnowledgeLibraryModal.test.jsx`
  - `frontend/src/App.test.jsx`
  - `docs/planning/01_sprint_tasks.md`
- **Acceptance Criteria**:
  - [x] 顶部导航栏知识档案库入口采用标准 `cc-icon-btn`，与数据库图标保持一致的像素级质感与微交互；
  - [x] 移动端（<=768px）下弹窗外框自适应全宽（96% 宽度 / 92vh 高度），不再出现屏幕留白挤压；
  - [x] 移动端大纲树与工作台采用单列穿梭（Drill-Down），点击文件进入全宽工作台，提供返回大纲按钮；
  - [x] 移动端头部各控件流式排版，文字无重叠无换行错位；
  - [x] 彻底杜绝 Emoji，前后端自动化测试 100% 绿灯。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run KnowledgeLibraryModal` & `npm --prefix frontend test -- --run App`

### <a id="issue-60"></a>[ISSUE-60] 本地与远程大模型通用流式推理中断中枢与显式主动停止机制 (Universal LLM Stream Abort & Active Stop Controller)
- **Status**: `DONE`
- **Parent**: `PLAN-02`, 算力保护与推理生命周期管理
- **User Story**: 作为在本地使用 llama.cpp、Ollama、vLLM、LM Studio 或远程云端大模型进行学习对话的用户，我希望在点击「停止生成」按钮时，系统不仅停止前端文本渲染，而且通过通用协议级机制立即切断与底层大模型服务器的推理长连接，使任何本地/远程模型服务在毫秒级内彻底停止 token 生成，释放 GPU/CPU 计算资源，避免显存空转与无效推理。
- **What to build**:
  1. **通用活动流注册中心与连接池生命周期托管 (Universal Active Stream Registry)**:
     - 在后端建立全局线程安全的 `StreamRegistry`（按 `session_id` 维护活动中的底层 `OpenAI Stream` 句柄与取消事件）；
     - 在 `agent_executor.py` 的 `OpenAILLMClient.stream_completion` 中增加严密的 `try...finally: response.close()` 资源守护，确保一旦迭代终止或收到取消信号，立即物理关闭上游 TCP 套接字，对所有兼容 OpenAI 规范的本地引擎（llama.cpp, Ollama, vLLM 等）实现通用秒级止血；
  2. **显式中断控制协议端点 (`POST /api/chat/stop`)**:
     - 新增专用的中断控制路由，接收 `{ "session_id": str }`；
     - 收到信令后立即从注册表中检索活动流，触发 `stream.close()` 并广播取消事件，同时清理会话注册；
  3. **前端主动停止双信令协同 (Frontend Stop Trigger & Abort Coordination)**:
     - 在 `frontend/src/App.jsx` 的 `stopGeneration` 中，除了 `abortControllerRef.current.abort()` 立即冻结前端 UI 打字状态外，同时向 `${API_BASE}/api/chat/stop` 发送显式中断请求（附带当前 `activeSessionId`）；
  4. **全链路回归测试与跨引擎验证**:
     - 编写前后端单元测试，断言 `/api/chat/stop` 端点能正确调用 `stream.close()` 并注销会话；
     - 在本地真实本地模型服务上验证停止后的 `is_processing` 状态即刻回落为 `False`；
     - 严格遵守零 Emoji 规范与代码库规范。
- **Affected Files**:
  - `backend/services/stream_registry.py`
  - `backend/services/agent_executor.py`
  - `backend/services/model_router.py`
  - `backend/routers/chat.py`
  - `frontend/src/App.jsx`
  - `backend/tests/test_stream_stop.py`
  - `docs/planning/01_sprint_tasks.md`
- **Acceptance Criteria**:
  - [x] 后端拥有全局 `StreamRegistry`，任何会话发起推理时登记底层流句柄，结束或异常时自动释放；
  - [x] `OpenAILLMClient` 无论正常结束、客户端断开、还是主动取消，均通过 `finally` 执行 `response.close()`；
  - [x] 后端提供 `POST /api/chat/stop`，能精准根据 `session_id` 毫秒级断开上游 LLM 的 HTTP 长连接；
  - [x] 前端点击「停止生成」按钮时，并发发送 `/api/chat/stop`，彻底阻断本地大模型（llama.cpp/vLLM/Ollama）继续空转；
  - [x] 前后端单测全绿，代码无 Emoji，全链路回归通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_stream_stop.py` & `npm --prefix frontend test -- --run App`

---

### ISSUE-61: [Database & Schema] 多课题数据表结构扩展与活跃课题上下文跟踪
- **Status**: [x] Completed
- **Triage**: ready-for-agent
- **Description**:
  - 为实现多课程物理与数据隔离，迁移扩展数据库表结构：
    - 新增 `courses` 主表：记录课题代号 `id`、名称 `name`、状态 `status`、创建与访问时间戳；
    - 存量表动态扩展：`user_mission`、`course_progress`、`glossary`、`chat_sessions` 分别追加 `course_id TEXT DEFAULT 'default'` 字段；
    - `course_progress` 表追加 `lesson_no INTEGER DEFAULT 1` 支持课时编排；
    - 系统服务中维护当前激活课题指针（`active_course_id`），支持会话切换自动联动与无缝降级到 `'default'`。
- **Affected Files**:
  - `backend/database.py`
  - `backend/services/course_manager.py`
  - `backend/tests/test_course_isolation_db.py`
- **Acceptance Criteria**:
  - [x] 数据库初次运行及升级迁移时，自动创建 `courses` 表且存量表平滑新增 `course_id` 列；
  - [x] 查询 `user_mission`、`course_progress`、`glossary` 时支持按 `course_id` 进行精准隔离；
  - [x] `chat_sessions` 记录绑定 `course_id`，支持会话切换时联动切换活跃课题上下文；
  - [x] 现有测试全量通过，不产生任何回归破坏。
- **Blocked by**: None - can start immediately
- **Verification Command**: `pytest backend/tests/test_course_isolation_db.py`

---

### ISSUE-62: [/set_mission] 目标确立自动创建课题物理文件夹与配置绑定
- **Status**: [x] Completed
- **Triage**: ready-for-agent
- **Description**:
  - 在 `/set_mission` 强力审问完成并签署契约时：
    - 大模型根据最终目标语义提炼或推荐合法的短 ASCII 课题标识符（`course_id`，如 `pde_navier_stokes`）；
    - `<finalize_mission>` 动作拦截器自动调用 `MaterialsManager.create_course(course_id, name)` 生成完整物理目录；
    - 目标契约文件直接持久化至 `data/materials/courses/<course_id>/Settings/user_mission.md`；
    - 在 SQLite 中完成课题注册并切换为当前活跃课题；
    - 导师祝贺结语中主动输出首阶段建议大纲（`<new_course>`），并提示输入 `/lesson` 即可开学第一课，实现立项与开课无缝衔接。
- **Affected Files**:
  - `backend/services/slash_handler.py`
  - `backend/services/mission_manager.py`
  - `backend/services/materials_manager.py`
  - `backend/tests/test_set_mission_course_creation.py`
- **Acceptance Criteria**:
  - [x] 触发 `<finalize_mission>` 后，物理磁盘自动生成 `data/materials/courses/<course_id>/` 及其 5 大标准目录；
  - [x] `user_mission.md` 写入到对应课程的 `Settings/` 目录下，不再污染全局根目录；
  - [x] 数据库记录更新且该课程设为 active；
  - [x] 导师结语输出首阶段大纲，引导一键进入 `/lesson`。
- **Blocked by**: ISSUE-61
- **Verification Command**: `pytest backend/tests/test_set_mission_course_creation.py`

---

### ISSUE-63: [Side Effects & Filesystem] 讲义、术语及沙盒代码按课题目录强隔离
- **Status**: [x] Completed
- **Triage**: ready-for-agent
- **Description**:
  - 彻底阻断不同课题间的文件与术语交叉污染：
    - `GlossaryHandler`：抽取术语时，写入带当前 `active_course_id` 的 `glossary` 表，并写入该课题的 `Settings/glossary.json`；
    - `ExplainerHandler`：生成长文参考卡片时，动态存入 `courses/<course_id>/References/`；
    - `create_file` 与 `replace_file_content` 沙盒代码工具：相对路径自动锚定至当前课题 `courses/<course_id>/Sandbox/`，绝对路径严格校验沙盒边界，越界访问其他课题沙盒或系统目录直接安全拦截。
- **Affected Files**:
  - `backend/services/side_effects.py`
  - `backend/services/agent_tools.py`
  - `backend/tests/test_isolated_side_effects.py`
- **Acceptance Criteria**:
  - [x] 课程 A 生成的 `<glossary>` 和 `<explainer>` 只能在课程 A 的目录及数据库记录中查到；
  - [x] 课程 B 操作沙盒代码时无法越权读取或覆盖课程 A 的沙盒代码；
  - [x] 沙盒工具支持相对路径自动补全至当前激活课题沙盒根目录。
- **Blocked by**: ISSUE-61, ISSUE-62
- **Verification Command**: `pytest backend/tests/test_isolated_side_effects.py`

---

### ISSUE-64: [/plan, /lesson & /end_lesson] 课题大纲规划、课时授课与下课切回公共档案闭环
- **Status**: [x] Completed
- **Triage**: ready-for-agent
- **Description**:
  - 升级 `/plan`、`/lesson` 与新增 `/end_lesson` 指令形成完整教学闭环：
    - `/plan [course_id]`：强制切入目标课题隔离环境，读取该课题 `user_mission.md`，输出 `<new_course>` 写入专属 `course_progress` 并在 `courses/<course_id>/Lessons/syllabus.md` 镜像持久化，严禁在 `default` 下盲目工作；
    - **支持随时重新修订大纲**：执行 `/plan` 修订时，系统严格保护已通关（`completed`）的历史课时，仅对未结课的 `active` 和 `pending` 课时进行重排与微课时细化插针；
    - `/lesson [course_id]`：装配该课题专属隔离档案库（`courses/<course_id>/`）、专属课时大纲与隔离沙盒展开授课；
    - 导师系统提示词注入该课题的 `user_mission`、当前课时要求与前序课时掌握度；
    - 课时测试通过后，通过 `<system_pass>` 推进该课题专属课时进度；
    - `/end_lesson`（别名 `/recess`, `/dismiss`, `/下课`）：课时达成或主动下课时，系统结算学情并将活跃档案库切回公共基础档案（`default`），卸载教学拦截规约，自然回归日常生活情趣；
    - 前端状态栏与档案库弹窗：支持当前课题目录树聚焦展示与面包屑/下拉快速切换。
- **Affected Files**:
  - `backend/services/slash_handler.py`
  - `backend/services/course_manager.py`
  - `frontend/src/components/StatusPanel.jsx`
  - `backend/tests/test_lesson_course_flow.py`
- **Acceptance Criteria**:
  - [x] 执行 `/plan` 能够准确锁定课题，读取该课题专属 `user_mission.md` 并生成专属 `syllabus.md`；
  - [x] 支持中途再次使用 `/plan` 修订细化大纲，且严格保留既往 `completed` 课时记录不被覆写；
  - [x] 执行 `/lesson` 能够准确选定并切换至目标课题，沙盒与档案库隔离生效；
  - [x] 执行 `/end_lesson` 或课时完成后，档案库指针安全切回公共 `default` 空间，导师转入温存生活化陪伴语境；
  - [x] 前端状态栏材料树聚焦展示当前课题子目录，并提供课题切换入口；
  - [x] 推进某一课程的课时进度，不影响其他课程的进度状态。
- **Blocked by**: ISSUE-61, ISSUE-63
- **Verification Command**: `pytest backend/tests/test_lesson_course_flow.py`

---

### ISSUE-65: [RAG & Vector Retrieval] 跨课程知识库向量切片检索隔离防污染
- **Status**: [x] Completed
- **Triage**: ready-for-agent
- **Description**:
  - 阻断 RAG 向量知识库层面的跨学科知识串扰：
    - 向量化入库（`sync_knowledge`）时为每个 Chunk 绑定 `course_id` 元数据；
    - 动态上下文组装（`context_manager.py`）进行 RAG 检索时，添加 `course_id` 过滤条件（仅检索当前活跃课程与全局通用基础课程切片）；
    - 杜绝非本学科（如物理数学与前后端工程）在语义检索时相互污染。
- **Affected Files**:
  - `backend/services/rag_factory.py`
  - `backend/services/chroma_client.py`
  - `backend/services/context_manager.py`
  - `backend/tests/test_rag_course_isolation.py`
- **Acceptance Criteria**:
  - [x] 在课程 A 的授课会话中，RAG 检索绝不会召回课程 B 的讲义或记忆切片；
  - [x] 全局通用基础知识（`default`）在有必要时仍可被安全召回。
- **Blocked by**: ISSUE-61
- **Verification Command**: `pytest backend/tests/test_rag_course_isolation.py`

---

### <a id="issue-66"></a>[ISSUE-66] 解除 `[Memory]` 单轮次数限制与推理循环深度适配 (Unbounded Memory Exploration & Adaptive Executor Budget)
- **Status**: `DONE` (已完成 / 2026-11-15 经后端 251 项回归与 TDD 单测验证通过)
- **Parent**: `PLAN-03, ISSUE-52`
- **User Story**: 作为伴读导师智能体，在跨越多个日期、多段对话连续翻查与展开（`get_memory_calendar` -> `get_memory_timeline` / `search_memory` -> `expand_memory`）以核对历史细节时，当前单轮 3 次 `search_memory` 上限与 5 轮循环上限过紧，容易中途截断无法找全线索；我希望取消人为 3 次调用限制并放宽执行器循环深度，保证能够自然探索直到获取充分证据或主动停止。
- **What to build**:
  1. **移除记忆检索硬计数拦截（`agent_executor.py`）**：取消 `AgentExecutor` 中 `MAX_MEMORY_SEARCH_STEPS = 3` 的短路计数逻辑，对 `[Memory]` 系列工具（`search_memory` / `get_memory_timeline` / `get_memory_calendar` / `expand_memory`）均不再设置单轮硬性次数上限（由 `_sanitize_tool_output` 单次字符安全边界与前端 `stream_controller` 主动停止按钮承担安全保障）；
  2. **放开模型执行器循环天花板（`model_router.py` & `agent_executor.py`）**：梳理当前 [`backend/services/model_router.py`](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py#L78) 硬编码的 `max_iterations=5` 及 `AgentExecutor` 循环退出行为，支持充分的多步工具探索（取消低轮次阻断，并在接近极端安全保护上限时平滑收口强制生成最终文本，避免吞字中断）；
  3. **移除提示词中的次数限制约束（`context_manager.py`）**：移除 `<environment_constraints>` 中“最多只能搜索 2–3 次”的次数约束，改为指引模型在获取足够线索或确认无匹配时自行停止并回答；
  4. **更新单测契约（`test_memory_search_tool.py`）**：更新原第 6 项预算拦截用例，验证允许连续超过 3 轮 `[Memory]` 工具调用后正常汇总生成回复。
- **Affected Files**:
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py)
  - [`backend/services/model_router.py`](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py)
  - [`backend/services/tool_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/tool_engine.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_memory_search_tool.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] 单轮连续调用 4 次及以上 `[Memory]` 系列工具时均真实执行检索引擎，不再触发 `3/3` 短路拦截；
  - [x] 真实对话链路（`model_router.py` -> `AgentExecutor`）不会在第 5 轮因 `max_iterations=5` 被提前切断；
  - [x] `<environment_constraints>` 中不再向模型灌输“最多只能搜 2–3 次”的限制指令；
  - [x] 后端全量单测绿灯通过。
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_memory_search_tool.py backend/tests/test_agent_executor.py`

---

### <a id="issue-67"></a>[ISSUE-67] `[Memory]` 四原子工具拆分、渐进式日期引导与 `get_memory_calendar` 日程目录 (Atomic Memory Tools & Progressive Calendar/Timeline Retrieval)
- **Status**: `DONE` (已完成 / 2026-11-15 经前后端全量测试绿灯验证)
- **Parent**: `PLAN-03, ISSUE-52`
- **User Story**: 作为伴读导师智能体（含本地小模型 Hermes），单一复合 `search_memory(mode=...)` 携带 8–10 个条件可选参数极易引发复合格式套用失败；同时按日期查无记录时只回一句“找不到”会造成盲猜空转。我希望把 `[Memory]` 彻底拆分为 **4 个无 `mode` 单职原子工具**，并在按天/按月查空时渐进提示活跃日期与月份，配合日程目录工具快速锁定时间线。
- **What to build**:
  1. **拆分为 4 个零 `mode` 单职原子工具（`agent_tools.py` & `TOOL_REGISTRY`）**：
     - `search_memory`（关键字检索）：`query` **必填**，可选 `target` / `date_range`（支持 `'YYYY-MM-DD'` / `'YYYY-MM'` / `'YYYY'` / `'recent_7d'` / `'recent_30d'` / `'all'`） / `start_date` / `end_date` / `limit`；
     - `get_memory_timeline`（时间线预览）：按 `date_range` 或 `start_date` / `end_date`（可选 `target` / `order` [`newest`|`oldest`] / `limit`）按时间列出简明摘要与 `#record_id`；截断时透出 `earliest_active_day` 与 `order="oldest"` 步进锚点；
     - `get_memory_calendar`（日程表统计）：按 `start_date` / `end_date` 或 `date_range`（可选 `target` / `order` [`newest`|`oldest`] / `limit`）按天聚合统计对话段数（`chat_sessions` 数与标题概要）、消息总数及日记数量；截断时透出 `earliest_active_day` 并引导用 `order="oldest"` 溯源，空结果时附加渐进活跃日期索引与跨源（`journals`/`conversations`）提示；
     - `expand_memory`（精确展开详情）：`source_type`（`journal`/`conversation`）与 `record_id`（int）**双必填**，可选 `context_turns`，返回完整日记或同会话上下文对白窗口；
     - *(注：底层共享 [`MemorySearchEngine`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py) 深模块各方法，全部工具均为 `is_safe=True` 且均无 `mode` 条件枚举参数。)*
  2. **空日期渐进式活跃索引提示与日期区间过滤（`memory_search_engine.py`）**：
     - 支持 `start_date` + `end_date`（`YYYY-MM-DD` 闭区间）筛选；
     - 查具体日期 `YYYY-MM-DD` 为空时，自动返回同月 `YYYY-MM` 中实际存在非归档记录的活跃日期列表及条数（若整月为空则退一级返回该年份 `YYYY` 活跃月份）；
     - 查月份 `YYYY-MM` 为空时，自动返回同年 `YYYY`（若全年为空则返回全库有记录年份）的活跃月份列表及条数。
  3. **流式解析、执行展示与前端连续卡片分组适配（`stream_parser.py` / `tool_engine.py` / `ChatPanel.jsx`）**：
     - `stream_parser.py` 的 `KNOWN_TOOL_NAMES`、`_DIRECT_TOOL_REGEX` 与 XML 回退参数映射完整纳入 4 个 `[Memory]` 工具名；
     - `tool_engine.py` 的 `_format_command_str` 为 4 个工具提供清晰可读的操作描述（如 `Remembering calendar:` / `Remembering timeline:` / `Remembering:` / `Remembering detail:`）；
     - `frontend/src/components/ChatPanel.jsx` 将 `MEMORY_TOOL_NAMES`（包含全部 4 个 `[Memory]` 工具）统一映射为 `'Remembering...'`，使跨工具连续调用（例如先看日程 -> 再看时间线 -> 再展开）依然无缝折叠为单张多步 `Remembering...` 卡片。
- **Affected Files**:
  - [`backend/services/memory_search_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py)
  - [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py)
  - [`backend/services/stream_parser.py`](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py)
  - [`backend/services/tool_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/tool_engine.py)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`backend/tests/test_memory_search_tool.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
- **Acceptance Criteria**:
  - [x] `TOOL_REGISTRY` 注册 `search_memory`、`get_memory_timeline`、`get_memory_calendar`、`expand_memory` 四个原子工具，每个 Schema 均无 `mode` 参数且关键字段显式列入 `required`；
  - [x] 按具体某天或某月查询无结果时，客观返回同月活跃日期或同年活跃月份及条数；
  - [x] 支持 `start_date` + `end_date` 闭区间查询，`get_memory_calendar` 正确汇总每日对话段数、会话标题概要与日记数量；
  - [x] 前端同一轮连续调用不同 `[Memory]` 子工具时，正确收敛为单张 `Remembering...` 多步卡片并可展开查看每步轨迹；
  - [x] 返回结构保持纯粹客观，无任何人物台词脚本，且受全局字数上限保护。
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_memory_search_tool.py && npm --prefix frontend test -- --run`

---

### <a id="issue-68"></a>[ISSUE-68] 本地小模型（Hermes 等）四类工具正交标签与高信噪比路由重构 (High-SNR 4-Category Tool Routing)
- **Status**: `DONE` (已完成 / 2026-11-15 经后端全量单测绿灯验证)
- **Parent**: `PLAN-03, ISSUE-52` (`Blocked by: ISSUE-67`)
- **User Story**: 作为提示词与工具调度工程师，在真实接入 Hermes 等本地小模型时，我发现冗余长句、散落的规则以及“数据库表名暗示”会干扰小模型注意力，使其凭代码助手先验优先调用 `execute_bash` / `read_file`；我希望通过“全量 12 工具四类正交前缀标签 + 4 行互斥路由表 + Step 2 先分类剪枝 + 潜意识区就地短指针”，让小模型在潜意识回忆不足时直选 `[Memory]` 类工具，彻底避开文件与终端工具误触。
- **What to build**:
  1. **全量 12 工具 `description` 统一打标四类前缀并清除反向诱因（`agent_tools.py`）**：
     - 保留既定核心工具名称不变（不做增加推理轮次的两阶段元工具，亦保留预训练工具名先验），在 `TOOL_REGISTRY` 全部 12 个工具的 `description` 最前端注入高注意力类别前缀，使决策收敛为“先 4 选 1 定类别，再挑原子工具”：
       - `[Memory]`（`search_memory`, `get_memory_timeline`, `get_memory_calendar`, `expand_memory`）：彻底移除 `description` 及 `parameters_schema.target.description` 中的 `chat_messages` / `memory_logs` 表名暗示，直白声明仅通过 `[Memory]` 工具回溯过往对话与日记（不存本地磁盘文件）；
       - `[Workspace]`（`read_file`, `grep_search`, `replace_file_content`, `create_file`, `execute_bash`）：`description` 首词统一 `[Workspace]`，并在读/搜/执行核心工具末尾补充 <10 词互斥后缀：`Workspace/sandbox only; NEVER for past chats/diaries (use [Memory] tools).`；
       - `[Web]`（`web_search`, `read_url_content`）：`description` 首词统一 `[Web]`；
       - `[Collab]`（`call_openclaw_agent`）：`description` 首词统一 `[Collab]`。
  2. **合并 `<environment_constraints>` 为四类互斥路由表，并修复 Step 2 OpenClaw 先验偏置（`context_manager.py`）**：
     - 将分散的第 4、7、8、9 条合并收口为高密度 4 行 `TOOL ROUTING` 分类对照表，置顶对照 `[Memory]`（历史对话/约定/日记 -> 4 个 `[Memory]` 原子工具，严禁 `[Workspace]` 工具）与 `[Workspace]`（工作区代码/课程材料/沙盒/终端 -> 文件与 Bash 工具），紧接 `[Web]` 与 `[Collab]`；
     - 重写 `[PHASE 1]` Step 2 `Tool Selection`：删除句首强迫全局核对的 `"First check <openclaw_gateway_status>..."`，改为先按 4 类定位意图（日常问答无需工具则直接回答；仅当确定路由到 `[Collab]` 时再校验 `<openclaw_gateway_status>`）。
  3. **潜意识召回区极简就地指针（`context_manager.py` 第 205–219 行）**：
     - 不新增 XML 标签，仅在 `<retrieved_past_memory_archives>` 与 `<recent_journal_summaries>` 既有 `[CRITICAL ... NOTICE]` 末尾各追加一句超短触发语（~15 tokens）：``Partial slices only — if missing details, use `[Memory]` tools (`get_memory_calendar`, `get_memory_timeline`, `search_memory`, etc.), not disk files.``。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`backend/tests/test_memory_search_tool.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py)
  - [`backend/tests/test_agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_tools.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/architecture/ADR-014_双层记忆主动召回漏斗与四类正交工具路由架构决策.html`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-014_双层记忆主动召回漏斗与四类正交工具路由架构决策.html)
- **Acceptance Criteria**:
  - [x] `TOOL_REGISTRY` 中全部 12 个工具的 `description` 均以 `[Memory]` / `[Workspace]` / `[Web]` / `[Collab]` 开头；所有 `[Memory]` 工具（含参数说明）不含 `chat_messages`/`memory_logs` 表名，`[Workspace]` 工具明确排除过去聊天/日记；
  - [x] `<environment_constraints>` 采用 4 类正交 `TOOL ROUTING` 表（较改前规则段净 Token 更省），且 Step 2 `Tool Selection` 先分类再选工具、不再以 `"First check <openclaw_gateway_status>"` 开头；
  - [x] `<retrieved_past_memory_archives>` 与 `<recent_journal_summaries>` 各自仅以一句话就地指向 `[Memory]` 工具，`get_static_system_prompt()` 保持零污染；
  - [x] 全部 `test_context_manager.py`、`test_memory_search_tool.py`、`test_agent_tools.py`、`test_openclaw_bridge.py` 单测通过。
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_context_manager.py backend/tests/test_memory_search_tool.py backend/tests/test_agent_tools.py backend/tests/test_openclaw_bridge.py`

---

### <a id="issue-69"></a>[ISSUE-69] 加固 `search_memory` 关键词检索时间戳优先排序 (`timestamp DESC` 先于 `id DESC`)
- **Status**: `DONE` (已完成 / 2026-11-16 经单测绿灯验证)
- **Parent**: `PLAN-03, ISSUE-67`
- **User Story**: 作为记忆检索引擎维护者，为了防止在历史记录导入、迁移或主键号段非严格递增时，关键词检索退化按 `id DESC` 排序导致早年记录顶替最新记忆，我需要让 `search_memory` 的排序键统一优先使用标准化时间戳 `DESC`，仅以 `id DESC` 作为同秒并列决胜键。
- **What to build**:
  1. 在 [`MemorySearchEngine._fetch_target_hits`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py#L633-L637) 中提前统一计算 `norm_ts_sql = _sql_norm_ts()`；
  2. 将 `terms` 分支的 `ORDER BY` 从 `match_score DESC, id DESC` / `id DESC` 升级为 `match_score DESC, {norm_ts_sql} DESC, id DESC`（多词）与 `{norm_ts_sql} DESC, id DESC`（单词），与 `timeline` 分支保持一致的时间语义排序。
- **Affected Files**:
  - [`backend/services/memory_search_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py)
  - [`backend/tests/test_memory_search_tool.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py)
  - [`docs/planning/01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)
  - [`docs/planning/CHANGELOG.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/CHANGELOG.md)
- **Acceptance Criteria**:
  - [x] `search_memory` 单词检索与多词同分检索均优先按标准化时间戳降序返回最新记录，不再因主键高低倒置排序；
  - [x] `test_memory_search_tool.py` 全量 21 项单测（含新增 `test_search_memory_prefers_newer_timestamp_over_higher_id`）全部通过。
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_memory_search_tool.py -v`

---

## [下一阶段主线] 课程工作区重构、独立教务整理引擎与全学科作业闭环 (`PLAN-05`)

> **架构蓝图 SSOT**：[`docs/planning/05_workspace_curator_and_homework_arch.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/05_workspace_curator_and_homework_arch.md)  
> 以下 `[ISSUE-70]`–`[ISSUE-74]` 按 5 期渐进交付，依次收口 [`bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md) 中的 `#59`–`#65` 与 `[ISSUE-01]`/`[ISSUE-02]`。

### <a id="issue-70"></a>[ISSUE-70] Phase 1：工作区独立 Git 追溯层与 `<explainer>` / ChromaDB 课程 RAG 重刷闭环
- **Status**: `DONE` (已完成 / 2026-12-10 经垂直切片 TDD 与后端全量单测 `267 passed, 2 deselected` 绿灯验证，收口 `Bug #59`)
- **Parent**: `PLAN-05`
- **User Story**: 作为教学引擎底座，我希望 `data/materials/` 具备独立于项目源码的本地 Git 版本追溯与回滚能力，同时 `<explainer>` 讲义落盘、`/prepare` 与记忆同步均严格携带 `course_id` 并按相对路径作为 `source_file` 自动重刷 ChromaDB，彻底消除新讲义搜不到与跨目录同名覆盖问题。
- **What to build**:
  1. **工作区独立 Git 追溯层 (`backend/curator/git_tracker.py`)**：封装 `WorkspaceGitTracker`，在 `data/materials/` 初始化独立 `.git`（与主仓库 `.gitignore` 互不冲突），提供 `ensure_repo`、`commit_changes`、`list_commits`、`get_diff`、`rollback_to` 原语；
  2. **`<explainer>` 自动入库与 RAG 重刷器 (`backend/curator/rag_reindexer.py` & `side_effects.py`)**：`ExplainerHandler` 落盘 `References/*.md` 后立即按相对路径键同步写入当前 `course_id` 的 `Classroom_Knowledge`；
  3. **修复 `course_id` 漏传与截断覆盖**：修补 [`slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)（`/prepare`）、[`routers/rag.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/rag.py) 与 [`memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py) 的 `course_id` 透传；重构 [`chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py) 不再以 `.split("/")[-1]` 截断 `source_file`，并支持删旧建新重刷指定课程/文件向量；
  4. **历史残留留档不误删**：经用户确认已完成既有 14 条缺键 STM32 测试切片与 `course_a` 空目录的精确清理。
- **Affected Files**:
  - [`backend/curator/__init__.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/__init__.py)
  - [`backend/curator/git_tracker.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/git_tracker.py)
  - [`backend/curator/rag_reindexer.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/rag_reindexer.py)
  - [`backend/services/chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/routers/rag.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/rag.py)
  - [`backend/services/memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py)
  - [`backend/routers/course.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py)
  - [`backend/tests/test_workspace_git_tracker.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_workspace_git_tracker.py)
  - [`backend/tests/test_rag_reindexer.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_reindexer.py)
  - [`backend/tests/test_rag_course_isolation.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_course_isolation.py)
- **Acceptance Criteria**:
  - [x] `WorkspaceGitTracker` 在临时沙盒目录可完成自动初始化、提交、查看 Diff 与一键回滚，绝不污染主仓库 `.git`；
  - [x] `<explainer>` 落盘后可在当前课程 RAG 立即检索命中，且同课程不同子目录的同名文件（如各处 `README.md`）互不覆盖；
  - [x] `/prepare`、`/api/rag/*` 与 `memory_decay` 均正确传递并隔离 `course_id`；
  - [x] 后端既有及新增 RAG / Git 回归测试全量绿灯。
- **Verification Command**: `python -m pytest backend/tests/test_workspace_git_tracker.py backend/tests/test_rag_reindexer.py backend/tests/test_chroma_isolation.py backend/tests/test_rag_course_isolation.py backend/tests/test_rag_retrieval.py -q`

---

### <a id="issue-71"></a>[ISSUE-71] Phase 2：`Lessons/` 单文件块级主权规范、`Settings/` 双向同步与分级 `glossary` 精准上下文注入
- **Status**: `DONE` (已完成 - 2026-12-10，经垂直切片 TDD 全量回归通过；收口 `Bug #60`, `Bug #62`)
- **Parent**: `PLAN-05` (`Blocked by: ISSUE-70`)
- **User Story**: 作为学习者，我希望每一讲在 `Lessons/` 只保留 1 个完整档案（内含本讲知识点拆解 + 教案索引 + 作业评语概括 + 受保护的 `USER_OWNED` 个人总结与知识框图区），在档案库修改 `Settings/` 配置能双向同步到 SQLite，且只要进入上课状态（与生活/研学氛围按钮无关），AI 就能持续看到我的目标约束与按“全局核心 + 本讲局部”分级筛选后的精炼术语表。
- **What to build**:
  1. **`Lessons/` 块级主权解析器 (`backend/curator/lesson_doc.py`)**：确立 `<!-- AI_MANAGED:START/END -->` 与 `<!-- USER_OWNED:START/END -->` 双锚点格式；改造 `/plan` 规划颗粒度（写入 `course_progress.key_points`），在课时激活/开课时按需懒创建唯一 `Lessons/xx.md` 文件，任何 AI 写操作强制原样保留 `USER_OWNED` 区块；
  2. **`Settings/` 双向同步与消除 `id=1` 硬编码**：档案库暴露 `Settings/glossary.json` 并允许安全编辑（先校验 JSON 再落盘），用户保存 `Settings/user_mission.md` 或 `Settings/glossary.json` 时自动回写 SQLite 对应课程行并产生独立 `WorkspaceGitTracker` 快照提交（跳过无效 RAG 重复写入）；清理 [`mission_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py) 中 `default` 的 `WHERE id = 1` 硬编码；
  3. **分级术语表与去重 (`database.py`, `glossary_manager.py` & `side_effects.py`)**：为 `glossary` 表扩展 `scope` (`global`/`local`)、`category`、`lesson_no`、`aliases`、`status` 字段，入库增加同课程规范化去重，课堂 `<glossary>` 强制降级为绑定当前课时的 `local` 词条；
  4. **按上课态精准注入上下文 (`context_manager.py`)**：当 `is_in_lesson() == True`（严格解耦 `atmosphere_mode` 氛围按钮）时，于尾部动态区注入含 `Key Points` 的 `<active_lesson_context>`、精简 `<course_settings>` 与受上限约束（`global <= 15` + 当前课时 `local <= 10`）的 `<course_glossary>`；下课态零注入保护日常 KV 缓存。
- **Affected Files**:
  - [`backend/curator/lesson_doc.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/lesson_doc.py)
  - [`backend/services/glossary_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/glossary_manager.py)
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/mission_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py)
  - [`backend/services/course_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py)
  - [`backend/services/materials_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/routers/course.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py)
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx)
  - [`backend/tests/test_lesson_doc.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_doc.py)
  - [`backend/tests/test_glossary_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_glossary_manager.py)
  - [`backend/tests/test_materials_save.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_save.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`frontend/src/components/KnowledgeLibraryModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)
- **Acceptance Criteria**:
  - [x] 修改 `Lessons/xx.md` 的 `AI_MANAGED` 区块时，`USER_OWNED` 区块逐字节无损保留；
  - [x] 前端保存 `Settings/user_mission.md` / `Settings/glossary.json` 后，SQLite 同步更新、自动生成 Git 快照并在下一轮上课上下文立即生效；
  - [x] 上课锁定态（无论生活还是研学氛围）普通对话均携带精简 `<course_settings>` 与当前讲相关的 `<course_glossary>`，下课后零注入；
  - [x] `glossary` 重复词条写入自动合并/更新，不再产生重复行。
- **Verification Command**: `python -m pytest backend/tests/test_lesson_doc.py backend/tests/test_glossary_manager.py backend/tests/test_materials_save.py backend/tests/test_context_manager.py backend/tests/test_mission_manager.py backend/tests/test_lesson_course_flow.py -q && npm --prefix frontend test -- --run`

---

### <a id="issue-72"></a>[ISSUE-72] Phase 3：错题驱动 `LDRs`、5 阶间隔复习调度与用户一键取消机制
- **Status**: `DONE` (已完成 - 2026-12-10，经 `/grill-me` 四问定案与垂直切片 TDD 全量回归通过；收口 `Bug #61`, `ISSUE-02`)
- **Parent**: `PLAN-05` (`Blocked by: ISSUE-71`)
- **User Story**: 作为学习者，我希望系统只在真正做错或暴露认知误区时记录 `LDR`，并通过记忆曲线间隔在后续课堂随堂测验中偶尔穿插回测巩固（答对 5 阶自动毕业不再打扰），同时我能随时一键取消被 AI 误判记录的 `LDR`（及手误恢复）。
- **What to build**:
  1. **扩展 `learning_decision_records` 表与服务 (`database.py` & `ldr_manager.py`)**：补齐 `course_id`, `lesson_no`, `misconception`, `correction`, `review_stage` (0..5), `next_review_at`, `last_reviewed_at`, `status` (`active`/`graduated`/`dismissed`/`archived`) 字段，旧库无 `misconception` 的早期 `Mission Drift` 记录迁移时自动归档绝不误弹；同步镜像可读 `LDRs/ldr_tracker.md` + `WorkspaceGitTracker` 快照；下线 `mission_manager.py` 冗余 `*_mission_drift.md` 写入改走 Git 快照；
  2. **错题触发写入 + 答对拒收护栏 + 5 阶双通道回测调度 (`side_effects.py` / `response_pipeline.py` / `slash_handler.py` / `context_manager.py`)**：`<ldr_record>` 仅在答错/纠偏回合生效（Quiz 答对回合后端物理拒收）；按 `1d → 3d → 7d → 15d → 30d` 调度，上课时 `<due_misconception_review>` 每轮最多注入 **1 条**到期记录；支持 `<ldr_review id="X" result="pass|fail" />` 与 `<quiz ldr_id="X">` 双通道联动及同回合防重推进幂等保护（答对升阶满 5 阶自动 `graduated`，答错回退一阶重排 `+1d`）；
  3. **人类一键取消 (`dismiss`) 与恢复 (`restore`) 接口及档案库零 Emoji UI (`routers/course.py` & `KnowledgeLibraryModal.jsx`)**：新增 `GET /api/chat/course/ldrs`、`POST /api/chat/course/ldrs/{id}/dismiss` 与 `POST /api/chat/course/ldrs/{id}/restore`，档案库内置「易错点复习追踪」管理面板（筛选、阶位显示、一键取消误判与恢复复习）。
- **Affected Files**:
  - [`backend/services/ldr_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/ldr_manager.py)
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/mission_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/memory_search_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py)
  - [`backend/routers/course.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py)
  - [`frontend/src/utils/blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`backend/tests/test_ldr_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_ldr_manager.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)
  - [`frontend/src/utils/blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)
  - [`frontend/src/components/KnowledgeLibraryModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)
- **Acceptance Criteria**:
  - [x] 仅做错或认知纠偏触发写入，Quiz 答对回合后端物理拒收 `<ldr_record>`，绝不制造流水账 `LDR`；
  - [x] 到期记录按 5 阶间隔（`1d/3d/7d/15d/30d`）推进并自动毕业，未到期及下课态零注入，单次最多注入 1 条；
  - [x] 点击 `取消误判` (`dismiss`) 后状态置为 `dismissed` 不再调度，支持一键 `恢复复习` (`restore`)。
- **Verification Command**: `python -m pytest backend/tests/test_ldr_manager.py backend/tests/test_context_manager.py backend/tests/test_zpd_tracking.py -q && npm --prefix frontend test -- --run`

---

### <a id="issue-73"></a>[ISSUE-73] Phase 4：全学科协商式作业闭环、UI 待办提醒、沙盒边界统一与课后总结引导
- **Status**: `DONE` (已完成 - 2026-12-10，经 `/grill-me` 六大决策定案与 6 切片垂直 TDD 全量回归通过；收口 `Bug #63`, `ISSUE-01`)
- **Parent**: `PLAN-05` (`Blocked by: ISSUE-71`)
- **User Story**: 作为跨学科学习者，我希望单讲结束按「确认结课 → 知识梳理草案一键写入 `USER_OWNED` → 可选协商留作业」的自然节奏推进；接下作业后在右侧栏看到轻量待办卡（1–2 份 AI 软提醒，≥3 份触发防堆积劝阻须先交完/商量改轻/取消），点击直达档案库编辑器修改对应 `Sandbox/lesson_XX/` 文件并一键提交批改，批改通过后自动精准回写所属课时的 `Lessons/XX.md` `AI_MANAGED` 区。
- **What to build**:
  1. **沙盒物理隔离统一与跨学科资料树 (`sandbox_vfs.py` / `agent_tools.py` / `materials_manager.py`)**：`SandboxVFS` 动态绑定活跃课程沙盒；`ReadFileTool` / `GrepSearchTool` 相对路径优先绑定当前课程沙盒并严禁 `..` 穿越（保留绝对路径兼容 `@file`）；`MaterialsManager` 递归扫描 `Sandbox/lesson_XX/` 全学科安全文本/代码白名单（严禁 `.exe/.bat/.ps1/.sh/.dll`）并支持 `Lessons/*.html` 只读展示；
  2. **作业状态机与精准回写 (`database.py` / `assignment_manager.py` / `lesson_doc.py`)**：新增 `course_assignments` 表与 `AssignmentManager`（立项建初始草稿 + Git 快照、提交、协商改轻/取消、批改通过自动回写所属原课时的 `Lessons/XX.md` `AI_MANAGED` 块且零改动 `USER_OWNED`）；`lesson_doc.py` 新增受控 `update_user_owned_section`；
  3. **三步结课节奏、两级防堆积感知与批改路由 (`side_effects.py` / `response_pipeline.py` / `context_manager.py` / `slash_handler.py` / `routers/course.py`)**：新增 `<assign_homework>` / `<update_homework>` / `<grade_homework>` 标签处理与记忆清洗；上课态 `<active_lesson_context>` 升级三步自然结课节奏，`<course_assignments>` 注入待办清单（1–2 份软提醒，≥3 份 `BACKLOG LIMIT REACHED` 禁推新课）；`/submit [assignment_id=X]` 注入强制 `read_file` 与 `<grade_homework>` 契约；新增作业与 `USER_OWNED` 笔记 REST 接口；
  4. **前端全闭环零 Emoji UI (`StatusPanel.jsx` / `KnowledgeLibraryModal.jsx` / `ChatPanel.jsx` / `App.jsx` / `blockParser.js` / `index.css`)**：右侧栏按需挂出零 Emoji 待办作业卡与滞留预警；点击直达 `KnowledgeLibraryModal` 编辑并「保存并提交批改」；`<lesson_summary_draft>` 草案卡支持一键「写入本讲笔记 (`USER_OWNED`)」；`ToolBlock` 为 `replace_file_content` 提供零 Emoji「演进实操沙盒」与 `Before / After` 差异视图（收口 `ISSUE-01`）。
- **Affected Files**:
  - [`backend/services/assignment_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/assignment_manager.py)
  - [`backend/services/sandbox_vfs.py`](file:///d:/MeiWenfeng-Classroom/backend/services/sandbox_vfs.py)
  - [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py)
  - [`backend/services/materials_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py)
  - [`backend/curator/lesson_doc.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/lesson_doc.py)
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/slash_handler.py`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)
  - [`backend/services/memory_search_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py)
  - [`backend/routers/course.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py)
  - [`frontend/src/utils/blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js)
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`backend/tests/test_assignment_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_assignment_manager.py)
  - [`backend/tests/test_sandbox_vfs.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_sandbox_vfs.py)
  - [`backend/tests/test_agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_tools.py)
  - [`backend/tests/test_materials_save.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_save.py)
  - [`backend/tests/test_lesson_course_flow.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_course_flow.py)
  - [`frontend/src/utils/blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)
  - [`frontend/src/components/StatusPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`frontend/src/components/KnowledgeLibraryModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)
- **Acceptance Criteria**:
  - [x] 结课遵循「确认结课 → 知识梳理草案卡一键写 `USER_OWNED` → 可选协商留作业」三步自然节奏；未经确认绝不自动建单；
  - [x] 待办作业 1–2 份软性提醒，≥3 份触发防堆积劝阻与讨价还价改轻/取消出口；批改通过后精准回写所属原课时 `Lessons/XX.md` `AI_MANAGED` 区且零改动 `USER_OWNED`；
  - [x] `SandboxVFS` 与 `ReadFileTool` / `GrepSearchTool` 统一课程沙盒隔离，资料树递归展示 `Sandbox/lesson_XX/` 全学科文件与 `Lessons/*.html` 只读微课，且 `replace_file_content` 展示零 Emoji Before/After 差异卡片。
- **Verification Command**: `python -m pytest backend/tests/test_assignment_manager.py backend/tests/test_sandbox_vfs.py backend/tests/test_agent_tools.py backend/tests/test_materials_save.py backend/tests/test_lesson_course_flow.py -q && npm --prefix frontend test -- --run`

---

### <a id="issue-74"></a>[ISSUE-74] Phase 5：内置独立教务整理引擎 (`backend/curator/`)、工作日志回滚与遗留项收口
- **Status**: `DONE` (已完成 - 2026-12-10，经 `/grill-me` 四问定案与 5 切片垂直 TDD 全量回归通过；收口 `Bug #64`, `Bug #65`)
- **Parent**: `PLAN-05` (`Blocked by: ISSUE-70, ISSUE-71, ISSUE-72, ISSUE-73`)
- **User Story**: 作为学习者，我希望有一个内置但架构独立、复用同一模型 API、物理隔离主导师记忆的教务整理引擎（界面交互称“白提子”）：点击「整理教案」按钮即可自动完成 `References/` 去冗余合并、术语分级筛选、课时索引对齐与向量重刷；也能直接向她提需求修改 `Settings/`，并在工作日志中随时查看她的每次操作 Diff 与一键撤销。
- **What to build**:
  1. **独立教务子工程 (`backend/curator/`)**：实现 `prompts.py`、`service.py`、`router.py` 及 `curator_runs` 日志表；复用 `model_router.get_active_model()`；通过静态全量代码扫描测试强制校验 `backend/curator/` 零触碰 `memory_logs`、`memory_knowledge`、`affection`、`chat_sessions` 等主导师记忆/人设表与模块；
  2. **双触发入口 + 全链路一致线性回滚 UI**：
     - 「一键整理」API (`POST /api/curator/organize`)：结构化 JSON 规划 + 确定性安全执行（`References/` 合并去冗余 → `glossary` 筛选分级 → 更新 `Lessons/` `AI_MANAGED` 区块且逐字节保留 `USER_OWNED` → `WorkspaceGitTracker.commit_changes` → ChromaDB 全量重刷 → 记录 `curator_runs`；模型异常自动降级为确定性整理）；
     - 「配置指令」API (`POST /api/curator/settings`)：解析自然语言偏好更新 `Settings/user_mission.md` + DB + Git commit；
     - 「工作日志、Diff 与回滚」API (`GET /api/curator/runs`, `GET /api/curator/runs/{id}/diff`, `POST /api/curator/rollback`) 及档案库零 Emoji「教务整理（白提子）」工作台（回滚同步还原磁盘、SQLite 配置/术语与 ChromaDB 向量）；
  3. **收口 `#64` 与 `#65`**：新增 `list_unified_courses()` 统一 DB `courses` 与磁盘课程列表事实源；`POST /api/chat/course/active` 补齐 `is_in_lesson` 409 上课锁；清理 `App.jsx` 遗留 `onFileClick` 死回调；在 [`PLAN-02`](file:///d:/MeiWenfeng-Classroom/docs/planning/02_learning_engine_arch.md) 明确裁剪 `<community_delegate>` 并由原生 `web_search` + `read_url_content` 取代。
- **Affected Files**:
  - [`backend/curator/prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/prompts.py)
  - [`backend/curator/service.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/service.py)
  - [`backend/curator/router.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/router.py)
  - [`backend/curator/__init__.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/__init__.py)
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/main.py`](file:///d:/MeiWenfeng-Classroom/backend/main.py)
  - [`backend/services/course_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py)
  - [`backend/routers/course.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`docs/planning/02_learning_engine_arch.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/02_learning_engine_arch.md)
  - [`backend/tests/test_curator_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_curator_engine.py)
  - [`frontend/src/components/KnowledgeLibraryModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)
- **Acceptance Criteria**:
  - [x] 静态与运行时隔离测试确认 `backend/curator/` 零接触 `memory_logs`、`memory_knowledge`、`affection`、`chat_sessions`；
  - [x] 一键整理自动产生独立 Git commit、`curator_runs` 记录并重刷 ChromaDB，且对 `Lessons/` 内 `USER_OWNED` 区块逐字节零修改；
  - [x] 撤销回滚某次 `curator_runs` 后磁盘文件、SQLite 配置/术语与 ChromaDB 向量同步恢复到整理前状态；
  - [x] `#64` 课程双源/无锁接口与 `#65` 文档裁剪全部闭环，前后端全量测试绿灯。
- **Verification Command**: `python -m pytest backend/tests/test_curator_engine.py -q && npm --prefix frontend test -- --run`

---

### <a id="issue-75"></a>[ISSUE-75] Phase 6：消息级 👍/👎 可逆单轮副作用撤回、召回记忆气泡溯源治理与数据库多维筛选
- **Status**: `DONE` (已完成 - 2026-12-10，经 `/grill-me` 四问定案与 6 切片垂直 TDD 全量回归通过；`PLAN-05` 六期收官)
- **Parent**: `PLAN-05` (`Blocked by: ISSUE-70`)
- **User Story**: 作为学习者，当 AI 某轮回答不好或召回了错误的历史记忆时，我希望在回复下方点击纯 SVG 👎 按钮即可一键撤回该轮对记忆、`References/`、`glossary`、`LDR` 及状态的影响（且手误点错时再点一次 👎 可完整取消撤回、恢复正常）；点击「本次召回记忆」系统气泡可查看召回明细并对单条历史记忆就地 👍 收藏或 👎 标为 `rolled_back`；并在数据库查看器中按日期、关键词、状态（激活/回滚/压缩）与点赞收藏多维筛选记录。
- **What to build**:
  1. **单轮副作用回执与可逆撤回 (`turn_side_effects` / `memory_logs.is_liked` / `chat_messages.turn_id` / `turn_feedback.py`)**：
     - 在 `database.py` 新增 `turn_side_effects` 表与 `memory_logs.is_liked`、`chat_messages.turn_id` 幂等迁移列；`ResponsePipeline` 执行完副作用后持久化回执（`memory_log_id`, `chroma_doc_id`, `git_commit_before/after`, `affected_files`, `glossary_ids`, `ldr_ids`, `assignment_ids`, `progress_snapshot`, `affection_snapshot`, `is_rolled_back`）并推送 SSE `turn_receipt` 事件；
     - 新增 `TurnFeedbackService` 与 `POST /api/chat/turns/{turn_id}/feedback`（支持 `like` / `toggle_rollback`）：首次 👎 执行软撤回（`memory_logs`、`glossary`、`LDR`、`course_assignments` 标 `'rolled_back'`、从 ChromaDB 移除记忆切片、Git 线性撤回本轮 `References/` 文件并重刷课程向量、最新轮无冲突时恢复进度/好感快照）；再次点击 👎 原路恢复（状态还原 `'active'`/`'assigned'`、`restore_memory` 写回 ChromaDB、Git 恢复文档并重刷向量）；点 👍 独立切换 `is_liked`（不自动取消已撤回状态）；
  2. **可点击「召回记忆气泡」溯源与治理弹窗 (`chroma_client.py` / `context_manager.py` / `chat.py` / `ChatPanel.jsx` / `App.jsx`)**：
     - `chroma_client.py` 新增 `retrieve_memory_with_metadata` 与 `restore_memory`，`context_manager.py` 与 `chat.py` 在零 Emoji 召回提示气泡中附带 `recalled_items`；
     - `ChatPanel.jsx` 在助手回复下方提供纯 SVG 👍/👎 按钮与柔化撤回态标记，点击 `.memory-recall-bubble` 弹出零 Emoji 双分区弹窗（**长期记忆（可治理）** + **课程讲义片段（只读溯源）**），支持调用 `POST /api/chat/memory/{memory_id}/feedback`（及 `/api/chat/memory/feedback_by_doc`）就地收藏或可逆撤回；
  3. **数据库查看器自适应多维筛选 (`db_viewer.py` & `DatabaseViewer.jsx`)**：
     - `GET /api/chat/db/tables/{table_name}` 支持可选查询参数 `date_from`、`date_to`、`keyword`、`status`、`liked`，按各表列结构自适应返回 `filter_capabilities` 并基于筛选条件精确计算 `total` 分页；
     - `DatabaseViewer.jsx` 顶部渲染零 Emoji 自适应筛选栏与一键重置按钮。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/services/turn_feedback.py`](file:///d:/MeiWenfeng-Classroom/backend/services/turn_feedback.py)
  - [`backend/services/chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py)
  - [`backend/services/action_registry.py`](file:///d:/MeiWenfeng-Classroom/backend/services/action_registry.py)
  - [`backend/services/side_effects.py`](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py)
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py)
  - [`backend/routers/db_viewer.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/db_viewer.py)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/DatabaseViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
  - [`backend/tests/test_turn_feedback.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_turn_feedback.py)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`frontend/src/components/DatabaseViewer.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.test.jsx)
- **Acceptance Criteria**:
  - [x] 点击回复下方 👎 SVG 按钮后，本轮记忆（`rolled_back`）、`References/`、`glossary`、`LDR` 均被撤回且不再参与后续召回与上下文；再次点击 👎 可无损恢复正常；
  - [x] 点击聊天气泡中的「成功检索并加载…」可弹出本次召回明细，对任意历史记录点 👎 后后续检索不再召回该条，点 👍 记录收藏；
  - [x] `DatabaseViewer` 支持按日期、关键词、状态（激活/回滚/压缩）及点赞收藏组合筛选并准确分页。
- **Verification Command**: `python -m pytest backend/tests/test_turn_feedback.py backend/tests/test_memory_rollback.py -q && npm --prefix frontend test -- --run`

---

### <a id="issue-76"></a>[ISSUE-76] 主对话按模型思考强度持久化与双抽屉磨砂选择器 (`Model` + `Thinking effort`)
- **Status**: `DONE` (已完成 - 2026-12-22，提交 `0baeb58`，经前后端全量单测与 Vite 构建验证通过)
- **User Story**: 作为课堂与日常对话用户，我希望在输入框右下角紧贴发送键左侧直接切换模型及该模型独立的思考强度（`Auto` / `Off` / `Low` / `Medium` / `High`），后端自动适配本地/云端模型的参数透传与 `400` 降级重试，且不影响前缀 KV-Cache 命中率。
- **What to build**:
  1. **后端按模型持久化与双轨透传 (`database.py` / `routers/models.py` / `model_router.py` / `agent_executor.py` / `context_manager.py`)**：
     - `model_config` 新增 `reasoning_effort TEXT DEFAULT 'auto'` 幂等列及 `POST /api/chat/models/reasoning_effort` 接口；
     - `build_reasoning_request_params` 双轨透传（`auto` 留空、`low`/`medium`/`high` 传 `reasoning_effort`、`off` 本地/Qwen 传 `extra_body={"enable_thinking": False}` 而云端非 Qwen 传 `reasoning_effort="none"`），遇上游 `BadRequestError` (400) 自动剥离参数重试；非 `auto` 时在 Layer 3 尾部追加单行 `<thinking_effort>` 提示，不破坏 Message 0 前缀缓存；
  2. **前端磨砂双抽屉与工具栏图标对齐 (`App.jsx` / `ChatPanel.jsx` / `index.css`)**：
     - 输入框右下角、发送键左侧渲染透明无装饰 SVG 的触发器，点击展开右侧 `Model` 主抽屉 + 左侧联动 `Thinking effort` 次级抽屉（英文标签 `Auto`/`Off`/`Low`/`Medium`/`High`、纯 CSS 居中几何箭头与勾选符、4px 细滚动条）；
     - 顺手统一左侧 `/` 快捷指令框与图像上传框为完全一致的 `18×18`（`viewBox="0 0 24 24"`, `strokeWidth="1.8"`）尺寸与线条规范。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/routers/models.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/models.py)
  - [`backend/services/model_router.py`](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py)
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/tests/test_reasoning_effort.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_reasoning_effort.py)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css)
- **Acceptance Criteria**:
  - [x] 每个模型独立持久化 `reasoning_effort`，切换模型自动带出该模型档位，主对话生效且不干扰内置白提子；
  - [x] 上游不支持参数返回 `400` 时静默降级重试成功；
  - [x] 前后端全量测试（后端 `313 passed`、前端 `128 passed`）与 Vite 构建绿灯通过。
- **Verification Command**: `python -m pytest backend/tests/test_reasoning_effort.py -q && npm --prefix frontend test -- --run`

---

### <a id="issue-77"></a>[ISSUE-77] 三档终端执行权限模式 (`Review` / `Auto` / `Turbo`) 与不可绕过物理底线护栏
- **Status**: `DONE` (已完成 - 2026-12-22，经前后端自动化测试与 Vite 构建验证通过)
- **User Story**: 作为课堂与编程学习用户，我希望在输入栏右下角便捷切换导师终端执行权限（`Review` 全询问 / `Auto` 安全测试与只读命令自动放行 / `Turbo` 免弹窗直接执行），同时在所有三档权限下均死守防宿主机污染（`pip/npm -g`）与防毁灭性删除（`rm -rf`/`del /s`/`git reset --hard`）的不可绕过物理底线。
- **Affected Files**:
  - [`backend/services/tool_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/tool_engine.py)
  - [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py)
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py)
  - [`backend/services/model_router.py`](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/tests/test_permission_modes.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_permission_modes.py)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
- **Acceptance Criteria**:
  - [x] `Review` 全部 `execute_bash` 均触发 HITL 弹窗，`Auto` 仅自动放行安全只读/测试白名单，`Turbo` 跳过弹窗；
  - [x] 三档均受 `BashTool` 不可绕过物理底线护栏保护（拦截 `rm -rf`/`del /s`/`rmdir /s`/`git reset --hard`/`pip install` 等）；
  - [x] 前端输入栏右下角提供极简透明三档切换器并持久化至 `localStorage`。
- **Verification Command**: `python -m pytest backend/tests/test_permission_modes.py backend/tests/test_agent_tools.py -q && npm --prefix frontend test -- --run`

---

## [第四阶段 · UI 2.0] 三栏现代工作台与杂志化阅读流升级 (`PLAN-06`)

### <a id="issue-78"></a>[ISSUE-78] UI 2.0 Phase 1：无全局顶栏三栏现代布局壳与左栏分组历史会话
- **Status**: `DONE` (已完成 - 2026-12-23，13 个测试文件 / 136 项单测与 Vite 构建全绿)
- **Parent**: [`PLAN-06`](file:///d:/MeiWenfeng-Classroom/docs/planning/06_ui_2_0_workbench_arch.md)
- **User Story**: 作为桌面与移动端用户，我希望取消冗余的全局顶部 Header 栏以释放垂直阅读空间，默认进入可一键折叠的三栏布局，并在左侧常驻边栏中按「三人专属置顶 + 日常/课题折叠分组 + 实时搜索」管理全部历史对话，同时在左下角便捷查看后端状态与切换主题/设置。
- **Affected Files**:
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/hooks/useColumnResize.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/hooks/useColumnResize.js) *(新建：三栏可拖拽分隔条与上下限保护)*
  - [`frontend/src/hooks/useColumnResize.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/hooks/useColumnResize.test.jsx) *(新建)*
  - [`frontend/src/components/layout/LeftSidebar.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/layout/LeftSidebar.jsx) *(新建)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
  - [`frontend/src/components/layout/LeftSidebar.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/layout/LeftSidebar.test.jsx) *(新建)*
- **Acceptance Criteria**:
  - [x] 移除旧全局 Header，三栏各自使用超薄顶栏（左栏 Logo/新建/折叠，中栏展开左右栏快捷图标与当前标题，右栏独立顶栏）；
  - [x] 桌面端默认三栏全开，支持一键折叠左栏与右栏，移动端保持抽屉兼容；
  - [x] 左栏支持三人会话置顶、按日常与课程折叠分组、标题搜索、切换/新建/删除会话，底部集成连通状态灯、主题切换与设置入口；
  - [x] 前端全量单测与 Vite 构建绿灯通过。
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-79"></a>[ISSUE-79] UI 2.0 Phase 2：右侧动态多标签工作台与「开始」磁贴启动台
- **Status**: `DONE` (已完成 - 2026-12-23，15 个测试文件 / 139 项单测与 Vite 构建全绿)
- **Parent**: [`PLAN-06`](file:///d:/MeiWenfeng-Classroom/docs/planning/06_ui_2_0_workbench_arch.md)
- **User Story**: 作为学习用户，我希望右侧边栏升级为浏览器/IDE 式的动态多标签工作台（默认打开 `导师状态`、`课程大纲`、`开始` 三个 Tab），支持点击「开始」页三大分组磁贴按需打开任意功能 Tab、关闭/切换 Tab 及右上角一键全屏展开，一边操作教务或查资料一边保持对话区可见。
- **Affected Files**:
  - [`frontend/src/components/workbench/RightWorkbench.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.jsx) *(新建)*
  - [`frontend/src/components/workbench/LauncherGrid.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/LauncherGrid.jsx) *(新建)*
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(同步实现三栏隐形滚动条与工作台全屏态)*
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
  - [`frontend/src/components/workbench/RightWorkbench.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.test.jsx) *(新建)*
- **Acceptance Criteria**:
  - [x] 默认打开 `导师状态` + `课程大纲` + `开始` 三个 Tab，支持点击 `+` 回到/打开 `开始` 页、关闭非固定 Tab、一键全屏展开与折叠；
  - [x] `开始` 页按「课堂与导师 / 知识与教务 / 系统与配置」三组呈现统一极简图标磁贴，点击即可在右侧打开对应模块 Tab；
  - [x] 全量前端单测与构建绿灯通过。
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-80"></a>[ISSUE-80] UI 2.0 Phase 3：杂志级无框对话阅读流与底部实时遥测条
- **Status**: `DONE` (已完成 - 2026-12-23，附带新建会话首轮 LLM 自动提炼标题 `POST /api/chat/sessions/{id}/auto_title`)
- **Parent**: [`PLAN-06`](file:///d:/MeiWenfeng-Classroom/docs/planning/06_ui_2_0_workbench_arch.md)
- **User Story**: 作为伴读用户，我希望中间对话流去除 AI 回答外层生硬的卡片白框，采用居中适宽的杂志级阅读排版（用户发言保持轻柔浅底胶囊右对齐），并在输入框底部展示一行极简实时遥测条（当前轮次 · Token 占用比 · 生成速率 `tok/s`）。
- **Affected Files**:
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
  - [`backend/services/session_store.py`](file:///d:/MeiWenfeng-Classroom/backend/services/session_store.py)
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py)
  - [`backend/tests/test_session_store.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_session_store.py)
- **Acceptance Criteria**:
  - [x] AI 回复去外框、居中最大阅读宽度与舒展行距，动作条仍自然右对齐于正文底部；用户发言为轻柔浅底胶囊右对齐；
  - [x] 输入框下方展示实时遥测条（轮次、Token 占用比、流式生成 `tok/s`）；
  - [x] 新建会话首轮回复完成后自动调用 LLM 提炼简洁标题（离线/异常自动降级首句截断）；
  - [x] 前端全量单测与构建绿灯通过。
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-81"></a>[ISSUE-81] UI 2.0 Phase 4：导师角色卡、克制三主题重制与全弹窗收编
- **Status**: `DONE` (已完成 - 2026-12-23，前后端全量测试与 Vite 构建全绿)
- **Parent**: [`PLAN-06`](file:///d:/MeiWenfeng-Classroom/docs/planning/06_ui_2_0_workbench_arch.md)
- **User Story**: 作为用户，我希望「导师状态」升级为精致角色卡片（立绘/头图 + 态度徽章 + 此刻心绪引言 + 氛围/人设切换），拥有「冷白极简（默认）/ 暖米纸书卷 / 深石板护眼暗色」三套克制配色（彻底摒弃旧版红黑撞色），且知识档案库、白提子教务、数据库查看器、报文视窗、模型与 API、外观设置全部作为右侧 Tab 无缝运行并支持全屏。
- **Affected Files**:
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/components/workbench/RightWorkbench.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.jsx)
  - [`frontend/src/components/workbench/LauncherGrid.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/LauncherGrid.jsx)
  - [`frontend/src/components/workbench/PayloadTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/PayloadTabPanel.jsx) *(新建)*
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx)
  - [`frontend/src/components/DatabaseViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.jsx)
  - [`frontend/src/components/layout/LeftSidebar.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/layout/LeftSidebar.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
- **Acceptance Criteria**:
  - [x] 彻底去除旧版高饱和红黑/粉黑配色，三套主题（冷白默认 / 暖纸 / 深石板暗色）视觉统一克制，保留自定义背景图、毛玻璃、字号与头像裁剪；
  - [x] 知识档案库、白提子、数据库查看器、报文视窗、模型与 API、外观设置全部可在右侧 Tab 中平滑运行并支持一键全屏展开；
  - [x] 导师状态角色卡支持立绘/头图展示与无立绘时的优雅回退；
  - [x] 全量前后端测试与构建绿灯通过。
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

---

## [第五阶段 · UI 2.1] 跨端适配、视觉精修与教务可视化增强

> 来源：2026-12-23 用户 `/to-issues` 集中梳理的 UI 2.1 待办精修清单（所有前端改动均须遵守 [`frontend/AGENTS.md`](file:///d:/MeiWenfeng-Classroom/frontend/AGENTS.md) 审美与交互铁律）。

### <a id="issue-82"></a>[ISSUE-82] 移动端全量响应式适配与展开栏 Bug 修复
- **Status**: `DONE` (已完成 - 2026-12-23，前端 15/15 套件 139 项单测与 Vite 构建全绿)
- **User Story**: 作为通过局域网手机浏览器访问随身课堂的用户，我希望在窄屏移动视口下三栏抽屉切换、顶部/底部工具栏与所有展开栏（侧边栏展开、二级抽屉、工作台标签页）均能流畅自适应、不溢出不遮挡，彻底修复手机端展开栏交互异常。
- **Affected Files**:
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/layout/LeftSidebar.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/layout/LeftSidebar.jsx)
  - [`frontend/src/components/workbench/RightWorkbench.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
- **Acceptance Criteria**:
  - [x] 修复手机端展开栏（左栏历史抽屉、右栏工作台抽屉、底部命令/模型浮层）展开/收起状态错乱或位置溢出 Bug；
  - [x] 360px–430px 手机视口下无横向滚动溢出，输入框、遥测条、工作台标签与返回胶囊均自然贴合；
  - [x] 移动端触摸滚动与关闭抽屉遮罩体验流畅；
  - [x] 前端全量单测与构建绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-83"></a>[ISSUE-83] VS Code 侧边栏插件 (`vscode-extension/`) 适配 UI 2.0 架构
- **Status**: `DONE` (已完成 - 2026-12-23，前端单测与构建全绿)
- **User Story**: 作为在 VS Code 内嵌侧边栏使用随身课堂的开发者，我希望 `vscode-extension/` Webview 在超窄侧栏宽度下能自然适配 UI 2.0 的无顶栏工作台、主题变量与抽屉折叠逻辑，不出现布局挤压或快捷键/滚动冲突。
- **Affected Files**:
  - [`vscode-extension/`](file:///d:/MeiWenfeng-Classroom/vscode-extension)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
- **Acceptance Criteria**:
  - [x] VS Code 侧边栏窄宽模式（320px–520px）下默认收起左右栏，仅展示核心对话流并可一键抽屉唤出历史与工作台；
  - [x] 插件 Webview 与当前后端接口、静态资源路径及悬浮滚动条完全兼容；
  - [x] 主题与 VS Code 亮/暗环境视觉协调，无控制台报错。
- **Blocked by**: [ISSUE-82]
- **Verification Command**: `npm --prefix frontend run build`

### <a id="issue-84"></a>[ISSUE-84] 全局字体排版精修、对话区人物名称融入式配色与用户自定义配置
- **Status**: `DONE` (已完成 - 2026-12-23，前端全量单测与构建全绿)
- **User Story**: 作为伴读用户，我希望全局阅读与 UI 字体搭配更加优雅耐看，中间对话区的人物名称不再使用突兀的彩色区分而是自然融入当前主题环境，同时支持在「外观与主题」中自定义字体方案与用户称呼/展示设定。
- **Affected Files**:
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
- **Acceptance Criteria**:
  - [x] 精修全局中文/西文/等宽字体栈与字重层级（阅读流雅致书卷感 vs 控件清晰利落）；
  - [x] 中间对话区用户与导师名称采用低对比融入式中性色与克制排版，取消突兀彩色高亮；
  - [x] 「外观与主题」新增字体风格选择及用户自定义展示设定（如自定义显示名称/阅读字距行高偏好）并持久化至 `localStorage`；
  - [x] 三套主题（`light` / `paper` / `dark`）下视觉和谐统一，前端单测绿灯。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-85"></a>[ISSUE-85] 中间区报文入口去冗余与报文视窗结构化模块化展示
- **Status**: `DONE` (已完成 - 2026-12-23，前端全量单测与构建全绿)
- **User Story**: 作为调试与观察上下文组装的用户，我希望移除中间对话区顶栏冗余的报文展示图标（统一由右侧工作台「报文视窗」承载），并将「报文视窗」从大段纯文本升级为按模块分舱折叠展示（系统人设、历史记忆、课程讲义、当前会话、执行指针等），便于一眼定位各块内容与 Token 占比。
- **Affected Files**:
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx)
  - [`frontend/src/components/workbench/PayloadTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/PayloadTabPanel.jsx)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
- **Acceptance Criteria**:
  - [x] 移除中间对话区顶栏多余的报文快捷图标，保持中栏顶栏极简清爽；
  - [x] `PayloadTabPanel` 将实时组装报文解析为可独立展开/折叠的模块化分舱卡片（含每段字符/Token 估算与一键复制单模块）；
  - [x] 仍保留“查看完整原始报文”切换与实时刷新能力；
  - [x] 前端全量单测与构建绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-86"></a>[ISSUE-86] 教务整理（白提子）Agent 实时联动知识库目录与 Git 记录可视化
- **Status**: `DONE` (已完成 - 2026-12-23，后端 `test_curator_engine.py` 6/6 + 前端 139/139 全绿)
- **User Story**: 作为使用白提子自动整理讲义与资料的用户，我希望在教务整理工作台能以 Agent 协作面板形态实时看到当前课题的知识档案库目录与文件内容（直观高亮本轮新增/修改/删除了哪些文件及具体变更），并能以可视化时间线/Diff 视图浏览该课题独立 `.git` 仓库的提交历史与回滚节点。
- **Affected Files**:
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
  - [`backend/curator/router.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/router.py)
  - [`backend/curator/git_tracker.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/git_tracker.py)
  - [`backend/tests/test_curator_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_curator_engine.py)
- **Acceptance Criteria**:
  - [x] 教务整理（白提子）界面支持 Agent 对话/轨迹区与课题文件树/实时变更预览联动展示，运行中或完成后可直接点击受影响文件直观查看修改前后差异；
  - [x] 后端暴露课题级只读 Git 提交历史与单次 Commit Diff 接口，前端提供简洁优雅的 Git 记录时间线可视化（支持按提交查看变更文件列表、彩色行级 Diff 与安全回滚）；
  - [x] 全程遵循 `frontend/AGENTS.md` 纯 SVG、零 Emoji 与零占位悬浮滚动条规范；
  - [x] 前后端自动化单测全量绿灯。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_curator_engine.py -q && npm --prefix frontend test -- --run`

### <a id="issue-87"></a>[ISSUE-87] 「模型与 API」及「外观与主题」工作台按钮与表单控件优雅重构
- **Status**: `DONE` (已完成 - 2026-12-23，前端全量单测与构建全绿)
- **User Story**: 作为频繁切换模型源和调整外观偏好的用户，我希望右侧工作台的「模型与 API」与「外观与主题」页面彻底告别旧弹窗遗留的生硬按钮与杂乱排布，重构为符合 UI 2.0 克制美学的分区卡片、统一线框 SVG 图标按钮与平滑微交互。
- **Affected Files**:
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
- **Acceptance Criteria**:
  - [x] 重构「模型与 API」页的新增/探测/激活/删除/保存按钮及模型卡片层次，视觉轻盈克制、交互反馈清晰；
  - [x] 重构「外观与主题」页的头像裁剪、背景图上传/清除、毛玻璃滑块与开关按钮，与三套主题完美契合；
  - [x] 全部控件纯 SVG 无 Emoji，窄栏与全屏态下均排版规整；
  - [x] 前端全量单测与构建绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-88"></a>[ISSUE-88] 核心模块（导师状态 / 课程大纲 / 记忆中枢）SVG 图标体系与字号比例统一精修
- **Status**: `DONE` (已完成 - 2026-12-23，前端全量单测与构建全绿)
- **User Story**: 作为注重视觉一致性的用户，我希望「导师状态」、「课程大纲」与「记忆中枢」三个高频模块中所有不协调的 SVG 尺寸、线宽、对齐方式与标题/正文/徽章字号比例得到全面统一精修，达到与主界面一致的克制优雅质感。
- **Affected Files**:
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx)
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css)
  - [`frontend/src/styles/components-and-cards.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/components-and-cards.css)
- **Acceptance Criteria**:
  - [x] 全面排查并替换「导师状态」「课程大纲」「记忆中枢」内不优雅的 SVG，统一为一致的 `viewBox`、`strokeWidth`（1.6–1.75）与 `14px/16px` 阶梯尺寸；
  - [x] 修正图标与同行文字的垂直居中对齐及字号比例（标题/副标题/胶囊/数值层级分明）；
  - [x] 三套主题（`light` / `paper` / `dark`）及窄栏下均无换行挤压或失调；
  - [x] 前端全量单测与构建绿灯通过。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

---

## [第六阶段 · UI 2.2] 教务整理独立 Agent 对话窗与 Git 变更记录可视化

> 定案方式：2026-12-23 经 `/grill-me` 三轮对齐定案；遵循 [`frontend/AGENTS.md`](file:///d:/MeiWenfeng-Classroom/frontend/AGENTS.md) 审美与交互铁律。

### <a id="issue-89"></a>[ISSUE-89] 后端全量工作区 Git 自动提交、文件级 Diff/双粒度回滚 API 与白提子多轮对话持久化
- **Status**: `DONE` (已完成 - 2026-12-23，后端 `test_curator_engine.py` + `test_curator_agent.py` 10/10 全绿)
- **User Story**: 作为教务整理与版本追溯用户，我希望知识档案库的每次手动保存/删除也自动记入课题独立 `.git` 仓库；「变更记录」能获取单次提交内每个文件的独立增删行数与文件级前后对比内容（支撑 Unified / Side-by-Side Diff），支持「整次提交线性回滚」与「单文件还原到此版本」（联动同步 SQLite 与 ChromaDB）；同时白提子教务对话按课题轻量持久化（物理隔离主导师记忆）并支持多轮上下文追问。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py)
  - [`backend/curator/git_tracker.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/git_tracker.py)
  - [`backend/curator/agent.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py)
  - [`backend/curator/router.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/router.py)
  - [`backend/tests/test_curator_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_curator_engine.py)
- **Acceptance Criteria**:
  - [x] 知识档案库手动保存/删除文件自动提交至课题独立 `.git` 仓库并在提交列表中区分来源（`curator` / `manual` / `rollback`）；
  - [x] `GET /api/curator/git/commits` 返回提交来源、文件状态（`A/M/D`）与增删行数统计；`GET /api/curator/git/file_diff` 返回单文件 Unified Diff 及 `old_content` / `new_content`；
  - [x] `POST /api/curator/git/rollback_commit` 与 `POST /api/curator/git/rollback_file` 支持整次/单文件线性回滚并重刷 ChromaDB；
  - [x] `curator_messages` 独立表按课题持久化白提子对话，提供 `GET /api/curator/chat` 与 `DELETE /api/curator/chat`，`/api/curator/run/stream` 支持携带近期教务对话上下文；
  - [x] 后端 `pytest backend/tests/test_curator_engine.py backend/tests/test_curator_agent.py` 100% 绿灯。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_curator_engine.py backend/tests/test_curator_agent.py -q`

### <a id="issue-90"></a>[ISSUE-90] 前端独立「教务整理」多轮 Agent 对话窗与极简变更摘要卡
- **Status**: `DONE` (已完成 - 2026-12-23，前端 16/16 套件 141 项单测与 Vite 构建全绿)
- **User Story**: 作为教务整理用户，我希望「教务整理」彻底剥离厚重的历史日志和 Git 列表，升级为独立的白提子多轮 Agent 对话窗：底部可发指令或一键整理，支持按课题持续追问与一键清空对话，每次执行后仅在回复底部附一张极简「本次变更摘要卡」，点击任意变更文件即可一键跳转到「变更记录」查看对应 Diff。
- **Affected Files**:
  - [`frontend/src/components/workbench/CuratorChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/CuratorChatPanel.jsx) *(新建)*
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
- **Acceptance Criteria**:
  - [x] 「教务整理」Tab 呈现独立多轮对话流，顶部支持课题切换与「清空对话」，底部支持多行指令输入、「一键整理教案」与「停止」按钮；
  - [x] 实时流式展示折叠思考、批量工具折叠卡片、最终总结，以及每轮末尾紧凑的「本次变更摘要卡」（展示 `A/M/D` 文件与点击跳转「变更记录」）；
  - [x] 切换 Tab 或刷新后自动恢复该课题历史教务对话；
  - [x] 全程纯 SVG、零 Emoji、零占位悬浮滚动条，前端单测与构建全绿。
- **Blocked by**: [ISSUE-89]
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-91"></a>[ISSUE-91] 前端独立「变更记录」自适应双态 Git 可视化工作台
- **Status**: `DONE` (已完成 - 2026-12-23，含 `ChangesTabPanel.test.jsx` 专项单测与全量 Vite 构建通过)
- **User Story**: 作为需要清晰回看每次教务或手动改动的用户，我希望在启动台「知识与教务」下拥有独立的「变更记录」工作台模块：窄栏（`< 760px`）采用 Cursor / GitHub PR 风格（顶部提交下拉选择 + 横向文件胶囊条，85%+ 面积留给 Unified Diff）；点击全屏或宽栏（`>= 760px`）自动升格为 VS Code 风格左栏（提交列表 + 变更文件树）+ 右栏 Side-by-Side 左右分栏 Diff，并支持整次提交与单文件双粒度线性回滚。
- **Affected Files**:
  - [`frontend/src/components/workbench/ChangesTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/ChangesTabPanel.jsx) *(新建)*
  - [`frontend/src/components/workbench/ChangesTabPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/ChangesTabPanel.test.jsx) *(新建)*
  - [`frontend/src/components/workbench/LauncherGrid.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/LauncherGrid.jsx)
  - [`frontend/src/components/workbench/RightWorkbench.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.jsx)
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx)
  - [`frontend/src/styles/curator-and-toolbar.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/curator-and-toolbar.css)
- **Acceptance Criteria**:
  - [x] 启动台「知识与教务」与 `RightWorkbench` 注册独立「变更记录」Tab，支持从「教务整理」变更摘要卡一键联动跳转并定位目标 Commit + 文件；
  - [x] 窄栏自动使用顶部下拉选提交 + 文件胶囊 + Unified Diff，宽栏/全屏自动切换左侧提交/文件树 + 右侧 Side-by-Side Diff，且随时支持手动切换 Diff 模式；
  - [x] 支持「回滚整次提交」与「还原此文件到该版本」二次内联确认，回滚后自动刷新提交历史并通知知识库同步；
  - [x] 全程纯 SVG、零 Emoji、零占位悬浮滚动条，前端单测与构建全绿。
- **Blocked by**: [ISSUE-89]
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-92"></a>[ISSUE-92] VS Code 真插件化改造（免 F5、免终端、右上角图标一键右侧分屏 & `.vsix` 正式安装）
- **Status**: `DONE` (已完成 - 2026-12-23，已打包 `7.96 KB` `.vsix` 并通过 `code --install-extension` 正式安装至本机 VS Code)
- **User Story**: 作为在 VS Code 中日常编程学习的用户，我希望随身课堂像 Claude Code 一样成为真正安装的 VS Code 插件：无需按 F5 启动调试窗口、无需手动开终端跑 Vite/后端，在任意代码编辑器右上角点击图标（或按 `Ctrl+Shift+M`）即可在右侧分屏（`ViewColumn.Beside`）直接打开随身课堂。
- **Affected Files**:
  - [`backend/main.py`](file:///d:/MeiWenfeng-Classroom/backend/main.py) *(新增 `frontend/dist` 静态产物托管与 `RELOAD=0` 静默启动支持)*
  - [`vscode-extension/package.json`](file:///d:/MeiWenfeng-Classroom/vscode-extension/package.json) *(注册 `editor/title` 右上角图标、`Ctrl+Shift+M` 快捷键、`meiWenfeng.projectRoot` 等配置项)*
  - [`vscode-extension/src/extension.ts`](file:///d:/MeiWenfeng-Classroom/vscode-extension/src/extension.ts) *(实现静默 `.venv` 后端自托管、`ViewColumn.Beside` 分屏 WebviewPanel 与双向编辑器上下文同步)*
  - [`vscode-extension/.vscodeignore`](file:///d:/MeiWenfeng-Classroom/vscode-extension/.vscodeignore) *(新建)*
- **Acceptance Criteria**:
  - [x] FastAPI 后端在 `12701` 自动托管 `frontend/dist` 静态产物，彻底摆脱手动终端启动 Vite 开发服务器；
  - [x] 编辑器标签栏右上角常驻随身课堂图标（`menus.editor/title`）且支持 `Ctrl+Shift+M` 快捷键，点击即在 `ViewColumn.Beside` 右侧分屏打开并保持状态；
  - [x] 插件激活时自动探测 `12701`，未运行时静默调用 `.venv\Scripts\python.exe -m backend.main` 后台无窗启动，关闭 VS Code 时安全清理自启进程；
  - [x] 成功打包 `mei-wenfeng-classroom.vsix` 并正式安装进本机 VS Code。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend run build && npm --prefix vscode-extension run package && .venv\Scripts\python.exe -m pytest backend/tests/test_routers_chat.py -q`


## [第七阶段 · 多模态与 Qwen4 增强] 通用附件管线、原生视频传输与 Qwen4-35B 深度适配

> **阶段定位**：将对话上传能力从「纯图片 base64」升级为支持图片、PDF、Word、Excel、纯文本与原生视频（`video_url`）的统一附件管线，并针对 **Qwen4-35B-A3B** 的原生视频理解、`xhigh` 思考强度与 1M 超长上下文完成端到端后端与前端适配。

### <a id="issue-93"></a>[ISSUE-93] 统一附件入口（回形针 SVG）与文档附件（PDF / Word / Excel / 文本）端到端解析链路
- **Status**: `DONE` (已完成 - 2026-12-24，后端 38/38 pytest + 前端 141/141 Vitest & Vite 构建全绿)
- **User Story**: 作为在课堂中需要随时丢入讲义、表格或笔记与导师讨论的学习者，我希望把对话栏的「图片」按钮升级为通用的「附件」回形针图标，支持一键选择、粘贴或拖拽上传图片、PDF、Word（`.docx`）、Excel（`.xlsx`/`.csv`）及纯文本/代码文件，后端自动解析文本或落盘暂存供按需翻页，让模型直接看懂文档内容而不会撑爆上下文。
- **Affected Files**:
  - [`backend/services/attachment_service.py`](file:///d:/MeiWenfeng-Classroom/backend/services/attachment_service.py) *(新建：统一附件校验、临时落盘暂存、PDF/DOCX 复用抽离、Excel `.xlsx`/`.csv` 转 Markdown 表格与超长截断/分页提示)*
  - [`backend/services/agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py) *(复用统一文档解析器，补齐 `read_file` 对 `.xlsx` 表格阅读支持)*
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) *(扩展请求 Schema 接收 `attachments` 元数据/上传接口，组装多模态与文档上下文块，保持向后兼容 `images`)*
  - [`backend/requirements.txt`](file:///d:/MeiWenfeng-Classroom/backend/requirements.txt) *(补充 `python-multipart` 与 `openpyxl` 依赖)*
  - [`backend/tests/test_attachment_service.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_attachment_service.py) *(新建：覆盖 PDF/DOCX/XLSX/CSV/视频与 Qwen4 `xhigh`/1M 专项单测)*
  - [`frontend/src/utils/attachments.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/attachments.js) *(新建：通用附件上传、视频能力识别与 `1.0M` Token 格式化共享工具)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(将图片 SVG 升级为通用附件回形针线框 SVG 并置于快捷命令左侧，支持多类型文件选择/粘贴/拖拽与紧凑附件胶囊预览)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(附件胶囊预览条与窄屏自适应样式)*
- **Acceptance Criteria**:
  - [x] 对话框工具栏图片按钮升级为统一比例的回形针线框 SVG（`title="添加附件（图片、视频、PDF、Word、Excel、文本，支持拖拽或粘贴）"`），置于快捷命令左侧，点击可多选支持格式，输入框上方展示紧凑附件胶囊（文件名、类型角标、单条移除），同时继续支持图片剪贴板粘贴；
  - [x] 后端提供统一附件上传与解析端点（`POST /api/chat/attachments/upload`），支持 `.pdf`（`pypdf`）、`.docx`（标准库 XML）、`.xlsx`/`.csv`（`openpyxl` 优先 + 零依赖标准库 XML 回退转 Markdown 表格）与常见文本/代码文件；超大文档自动截断并附带暂存路径提示供 AI 按需分页读取；
  - [x] SQLite 历史消息仅存储轻量附件元数据（名称、类型、路径/摘要），不把大文档原始内容重复冗余写入数据库；
  - [x] 新增后端单测覆盖 PDF/DOCX/XLSX/CSV 解析与超长保护，前端单测与构建全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_attachment_service.py backend/tests/test_routers_chat.py -q && npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-94"></a>[ISSUE-94] 原生视频多模态传输（`video_url`）与历史载荷防膨胀机制（适配 Qwen4-35B）
- **Status**: `DONE` (已完成 - 2026-12-24，支持 `supports_video` 模型能力标记、`video_url` 注入与历史轮次防膨胀裁剪)
- **User Story**: 作为使用 Qwen4-35B-A3B 等原生视频多模态模型的用户，我希望直接通过附件入口上传 `.mp4` / `.webm` / `.mov` 教学或实验视频让导师分析时间轴与画面细节；同时后端要智能识别模型是否支持视频、防止几十 MB 的视频 base64 撑爆数据库或在多轮历史中反复重传。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py) *(为 `model_config` 表热迁移新增 `supports_video` 列)*
  - [`backend/routers/models.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/models.py) *(自动识别 `qwen4` / `gemini` / `omni` 等视频能力模型并支持手动配置 `supports_video`)*
  - [`backend/services/attachment_service.py`](file:///d:/MeiWenfeng-Classroom/backend/services/attachment_service.py) *(视频文件体积/格式校验、本地落盘暂存与 OpenAI 兼容 `video_url` data URI 构造)*
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) *(支持 `video_url` 块排序与当前轮次注入，对历史轮次旧视频载荷自动裁剪为轻量占位文本防膨胀)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) & [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(视频附件胶囊预览、非视频模型友好拦截提示与模型配置「支持原生视频输入」开关)*
- **Acceptance Criteria**:
  - [x] `model_config` 支持 `supports_video` 能力标记，且「模型与 API」工作台支持查看与手动开关；
  - [x] 上传 `.mp4` / `.webm` / `.mov` 后前端展示视频胶囊（含文件名与大小校验），发往启用 `supports_video` 的模型时按标准 OpenAI `{"type": "video_url", "video_url": {"url": "data:video/...;base64,..."}}` 格式组装并排在 `text` 之前；
  - [x] 历史消息中不再重复携带已发送轮次的原始视频 base64（自动降级为 `[已发送视频附件: xxx.mp4]` 占位），数据库仅存附件元数据；
  - [x] 当当前激活模型不支持视频时，前端与后端均给出清晰提示并阻止无效大请求发往上游导致 400 报错；单测与构建全绿。
- **Blocked by**: [ISSUE-93]
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_attachment_service.py backend/tests/test_routers_chat.py -q && npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-95"></a>[ISSUE-95] Qwen4-35B 推理增强——`xhigh` 思考强度档位、1M 上下文适配与前缀缓存友好化
- **Status**: `DONE` (已完成 - 2026-12-24，支持 `xhigh` 思考强度、`1.0M` 上下文遥测与 `<attached_document>` 前缀抽取)
- **User Story**: 作为在本地或云端运行 Qwen4-35B-A3B（支持 `xhigh` 深度思考、1M 上下文与 Prompt Caching）的用户，我希望在思考强度菜单中可以选择 `Extra High (xhigh)`，底部上下文遥测能优雅展示 1M 级窗口（如 `1.0M`），并且后端系统提示词前缀保持稳定，让长文档与长视频多轮追问充分命中推理引擎前缀缓存。
- **Affected Files**:
  - [`backend/routers/models.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/models.py) *(扩展 `VALID_REASONING_EFFORTS` 支持 `xhigh`；优化大上下文窗口探测上限)*
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) *(`build_reasoning_request_params` 完整透传 `xhigh` 等档位并兼容 Qwen4 参数规范)*
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) *(保持静态系统提示词前缀稳定、将动态时间戳/状态块后置以提升 Prompt Caching 命中率)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(思考强度子菜单新增 `Extra High` 选项；底部遥测条优化 `>= 1000K` 显示为 `1.0M`)*
- **Acceptance Criteria**:
  - [x] 后端 `/api/models/reasoning_effort` 与参数构建器支持 `xhigh` 持久化与透传，前端思考强度抽屉完整展示 `Auto / Off / Low / Medium / High / Extra High`；
  - [x] 1M 上下文模型（如 `1048576` tokens）在底部遥测条优雅格式化展示（如 `1.0M`），不出现拥挤长数字；
  - [x] 系统提示词组装将静态人设/工具规范置于最前、动态每轮变化信息（当前时间、实时状态、检索片段）后置，且 `<attached_document>` 自动抽离前置入历史区以提升 Prefix / Prompt Caching 命中率；
  - [x] 相关后端与前端单测补充完善且全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_routers_chat.py backend/tests/test_context_manager.py -q && npm --prefix frontend test -- --run && npm --prefix frontend run build`

### <a id="issue-96"></a>[ISSUE-96] 教务助手（白提子）通用多模态附件联动与一键入库
- **Status**: `DONE` (已完成 - 2026-12-24，白提子独立对话窗复用统一附件管线与回形针 UI)
- **User Story**: 作为经常收集外部 PDF 讲义、Word 笔记、Excel 题库或教学短视频的学习者，我希望在「教务助手（白提子）」独立对话框中也能直接通过回形针附件入口甩入各类文档或视频，让白提子自动解析、去重整理并一键归档到当前课题的 `References/` 或 `Lessons/` 目录中。
- **Affected Files**:
  - [`backend/curator/router.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/router.py) *(扩展接收统一 `attachments`，兼容旧 `images` 参数)*
  - [`backend/curator/agent.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py) *(复用 `attachment_service` 将文档文本/路径与图片/视频块注入白提子多轮 Agent 上下文)*
  - [`frontend/src/components/workbench/CuratorChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/CuratorChatPanel.jsx) *(复用主对话框同款通用附件回形针 SVG 与紧凑附件胶囊预览)*
- **Acceptance Criteria**:
  - [x] 教务助手（白提子）底部工具栏图片按钮同步升级为通用附件回形针 SVG，与主对话栏保持完全一致的交互与视觉体验；
  - [x] 支持向白提子发送图片、PDF、DOCX、XLSX/CSV、文本或视频，白提子能读取内容并按指令整理写入当前课题知识档案库且触发 Git 快照；
  - [x] 全程纯线框 SVG、零 Emoji，后端与前端单测及构建全绿。
- **Blocked by**: [ISSUE-93]
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_curator_agent.py -q && npm --prefix frontend test -- --run && npm --prefix frontend run build`

## [第八阶段 · 查漏账册八桩治理] 后台稳定性、时辰与吞吐校准、前端四项精修

> **来源**：`查漏账册_八桩漏子维护清单.md`（2026-12-25 圣诞夜核查）与隐私 `.gitignore` 加固。

### <a id="issue-97"></a>[ISSUE-97] WatchFiles 热重载隔离沙盒写入（防后端误杀）与 `data/uploads/` 隐私屏蔽加固
- **Status**: `DONE` (已完成 - 2026-12-26)
- **User Story**: 作为在课堂沙盒中让 AI 编写或修改 `.py` 代码的用户，我希望后端开发态热重载仅监视 `backend/` 代码目录，绝不因 `data/materials/.../Sandbox/` 写入文件而触发 `WatchFiles` 重启导致前后端异常退出；同时将新增的 `data/uploads/` 与 `data/materials/` 完整加入 `.gitignore` 杜绝隐私泄露。
- **Affected Files**:
  - [`.gitignore`](file:///d:/MeiWenfeng-Classroom/.gitignore) *(补全 `data/materials/` 与 `data/uploads/` 隐私屏蔽)*
  - [`backend/main.py`](file:///d:/MeiWenfeng-Classroom/backend/main.py) *(锁定 `uvicorn.run(..., reload_dirs=[BACKEND_DIR], reload_excludes=[...])`)*
- **Acceptance Criteria**:
  - [x] `.gitignore` 明确屏蔽 `data/materials/`、`data/materials/**`、`data/uploads/`、`data/uploads/**`；
  - [x] `backend/main.py` 热重载仅监视 `backend/` 目录并排除数据库与向量库，向 `data/materials/.../Sandbox/*.py` 写文件不再触发后端重载或退出；
  - [x] 后端单测全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_routers_chat.py -q`

### <a id="issue-98"></a>[ISSUE-98] 记忆归档本机时钟对齐、日记本英文工具串中文过滤与 `tok/s` 吞吐精准校准
- **Status**: `DONE` (已完成 - 2026-12-26)
- **User Story**: 作为依赖长期记忆时间轴与实时模型速度反馈的用户，我希望所有记忆日志与归档时间戳严格采用本机系统本地时间（杜绝 SQLite `CURRENT_TIMESTAMP` 写入 UTC 导致的 8 小时时辰错乱）；日记归档时过滤掉冗长英文工具调用原文并转为简短中文纪要；底部状态栏的 `tok/s` 精确统计实际生成阶段的输出吞吐。
- **Affected Files**:
  - [`backend/services/memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py) *(显式写入本机本地时间戳 `datetime.now().strftime(...)`，新增 `sanitize_diary_source_text` 将英文 `<call_tool>` / 工具输出块清洗为简洁中文梗概)*
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) *(L0 对话记忆写入显式使用本机本地时间戳)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(校准 `liveTokPerSec`：计入 `blocks` 思考+正文、从首字到达起计时、按中英混合 token 估算)*
  - [`backend/tests/test_memory_decay_local_and_sanitize.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_decay_local_and_sanitize.py) *(新建：本地时间戳与日记工具调用中文清洗单测)*
- **Acceptance Criteria**:
  - [x] 新写入的 `memory_logs` 与归档摘要时间戳均与本机系统本地时间一致（不再产生 UTC +8h 偏差）；
  - [x] 记忆归档预处理自动将 `<call_tool ...>` / `<tool_output>` 等冗长英文工具调用串过滤压缩为简洁中文纪要（如「（查阅工作区文档）」），日记正文干净易读；
  - [x] `liveTokPerSec` 从首个真实生成内容分片到达开始计时，按实际生成输出 token 数除以生成耗时计算，平滑准确且不受首字等待拉低；
  - [x] 后端与前端单测全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_memory_decay.py -q && npm --prefix frontend test -- --run`

### <a id="issue-99"></a>[ISSUE-99] 前端窗口样式与交互精修（教务助手顶栏重构、输入框自动伸缩、召回条居中对齐、图片自适应缩放）
- **Status**: `DONE` (已完成 - 2026-12-26)
- **User Story**: 作为日常在多尺寸窗口下使用主对话与教务助手（小白）的用户，我希望：① 教务助手顶栏移除重复清空按钮、保留「新建/重置」并新增直达对应课题知识档案库的入口且默认课题与档案库一致；② 对话输入框随文本行数自动上下伸缩至舒适上限并转为内部滚动（修复 `flex: 1` 压扁高度）；③ 检索召回胶囊与系统记录条在 780px 阅读列中严格居中对齐；④ 消息气泡中的图片预览随窗口宽度自适应缩放不溢不僵。
- **Affected Files**:
  - [`frontend/src/components/workbench/CuratorChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/CuratorChatPanel.jsx) *(顶栏去掉重复垃圾桶按钮，保留 `+` 重置/新建会话，右上角改为与导航栏同源书本 SVG 直达对应课题知识档案库)*
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(对齐教务助手默认 `initialCourseId` 与知识档案库一致，打通 `onOpenKnowledge` 按课题直达)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(输入框随文本自动上下伸缩至 `min(220px, 32vh)` 舒适上限，超出自动启用内部滚动)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(修复 `.chat-input` `flex: none`、`.memory-recall-bubble` 紧贴内容居中、`.system-info-inline-log` 780px 居中对齐、消息图片预览 `max-width: min(100%, 480px)` 自适应缩放)*
- **Acceptance Criteria**:
  - [x] 教务助手（小白）顶栏为 `[ + 新建/重置 ] [ 变更记录 ] [ 知识档案库 ]`，去除重复垃圾桶按钮；书本图标与顶栏导航一致，默认课题逻辑与知识档案库对齐（未上课为 `default`，上课时锁定当前授课课题）；
  - [x] 主对话与教务助手输入框均随输入行数自动上下伸缩，上限收敛为 `min(220px, 32vh)`（约 9–10 行），超出后自动启用内部滚动；
  - [x] `.memory-recall-bubble` 与 `.system-info-inline-log` 在 780px 阅读列中严格居中对齐；
  - [x] 消息气泡内图片预览采用响应式缩放（`max-width: min(100%, 480px); width: auto; height: auto`），窗口变窄/变宽均自然跟随；
  - [x] 全量前端单测与生产构建全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run && npm --prefix frontend run build`

## [第九阶段 · 记忆治理增强] 浓缩日记溯源重压缩、新旧对照预览与原地编辑

### <a id="issue-100"></a>[ISSUE-100] 后端记忆血缘溯源（`source_ids`）、安全预览重压缩与采纳/编辑向量同步 API
- **Status**: `DONE` (已完成 - 2026-12-26)
- **User Story**: 作为对某条自动浓缩生成的 L1/L2+ 记忆日记不满意的用户，我希望后端能精准溯源该条日记对应的下一级原始记录（新日记靠 `source_ids` 精确关联，历史旧日记靠 `【时间跨度】` 自动反查），支持带上我的可选补充要求生成一份「仅预览、不写库」的候选摘要；只有在我确认「采纳替换」或「手动微调保存」后，才正式更新 `memory_logs` 并覆写 Chroma 向量索引，杜绝检索串旧。
- **Affected Files**:
  - [`backend/database.py`](file:///d:/MeiWenfeng-Classroom/backend/database.py) *(为 `memory_logs` 表热迁移新增 `source_ids TEXT DEFAULT NULL` 列)*
  - [`backend/services/memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py) *(归档时持久化 `source_ids`；新增 `resolve_memory_sources(log_id)`、`preview_recompact_memory(log_id, instruction)` 与 `apply_memory_summary_update(log_id, new_summary)`)*
  - [`backend/routers/memory.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py) *(新增 `POST /api/chat/memory/{log_id}/recompact/preview` 与 `PUT /api/chat/memory/{log_id}` 端点)*
  - [`backend/tests/test_memory_recompact.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_recompact.py) *(新建：覆盖精确 `source_ids` 溯源、历史时间跨度回退溯源、预览不污染 DB、采纳/编辑落库及 Chroma 覆写)*
- **Acceptance Criteria**:
  - [x] 新生成的 L1/L2+ 记忆日记自动在 `memory_logs.source_ids` 中保存源记录 ID JSON 列表；
  - [x] `POST /api/chat/memory/{log_id}/recompact/preview` 支持可选 `instruction` 补充要求，返回新旧摘要与溯源条数，且**不修改**数据库与向量库；
  - [x] 对没有 `source_ids` 的历史旧日记，自动解析 `【时间跨度】：start ~ end` 反查对应 `level - 1` 源记录；若源记录为空则返回清晰 400 提示；
  - [x] `PUT /api/chat/memory/{log_id}` 更新 `summary` 并同步覆写 Chroma 向量库中的 `Memory_Level_{level}_{id}.md`；
  - [x] 后端单测全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_memory_recompact.py backend/tests/test_memory_decay_local_and_sanitize.py -q`

### <a id="issue-101"></a>[ISSUE-101] 前端「记忆中枢」单条日记重压预览对照与原地编辑微交互
- **Status**: `DONE` (已完成 - 2026-12-26)
- **User Story**: 作为在「记忆中枢」翻看近期浓缩日记的用户，我希望展开任意一条日记后，既能点击纯线框「重新压缩」图标（可选填一句补充要求，例如“重点保留某某知识点、精简寒暄”）先看新旧对比再决定「采纳替换」或「保留原版」，也能点击「编辑」图标直接手动微调正文并保存。
- **Affected Files**:
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) *(在展开的浓缩日记项内新增「重新压缩」与「编辑」纯线框图标操作、紧凑补充要求行、新旧对照预览卡与原地编辑保存)*
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(接入重压预览与保存后刷新记忆状态回调)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(克制单层细线分隔的重压输入栏、新旧对照区与原地编辑框样式，严守 `frontend/AGENTS.md` 高可读对比度)*
  - [`frontend/src/components/StatusPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx) *(补充重压预览、采纳替换、保留原版与手动编辑保存单测)*
- **Acceptance Criteria**:
  - [x] 展开任意 L1/L2+ 日记后可见统一尺寸纯线框「重新压缩」与「编辑」图标，未展开时保持列表洁净；
  - [x] 点击「重新压缩」展开单行可选补充要求输入与「生成」按钮，生成完毕后以紧凑分段胶囊 `[ 新生成 | 原版 ]` 原位切换对照，点击「采纳替换」才落库更新，点击「保留原版」无副作用退出；
  - [x] 点击「编辑」可原地修改日记正文并点击保存，保存成功后立即更新界面并同步向量库；
  - [x] 前端全量单测与构建全绿。
- **Blocked by**: [ISSUE-100]
- **Verification Command**: `npm --prefix frontend test -- --run src/components/StatusPanel.test.jsx && npm --prefix frontend run build`

### <a id="issue-102"></a>[ISSUE-102] 左侧栏系统字号独立调节能力（`--ui-font-size`）
- **Status**: `DONE` (已完成 - 2026-12-26)
- **User Story**: 作为使用桌面端或窄屏阅读的用户，我希望在「外观与主题 → 字体与排版」中能独立调节左侧栏系统文字（品牌名、新建对话、搜索框、历史对话工具栏、分组名、会话条目与计数）的字号大小，且不影响对话正文字号，调大时按钮与输入框不会裁切。
- **Affected Files**:
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(新增 `uiFontSize` 状态与 `localStorage` 持久化、注入 `--ui-font-size` CSS 变量，并在「字体与排版」卡片内增加「界面字号」滑块)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(将左侧栏相关字号改为基于 `--ui-font-size` 的等比 `calc()`，按钮/输入框改为 `min-height` 弹性自适应防裁切)*
- **Acceptance Criteria**:
  - [x] 「外观与主题 → 字体与排版」新增独立「界面字号」滑块（默认 `13px`，范围 `11px ~ 16px`），与「正文字号」解耦并持久化至 `localStorage`；
  - [x] 左侧栏所有文本层级（品牌名、新建对话、搜索框、历史对话、展开全部/管理、分组名、计数、会话标题与预览、空态提示）随 `--ui-font-size` 等比缩放；
  - [x] 默认 `13px` 时与原有字号像素完全一致，调大至 `16px` 时按钮/搜索框/重命名输入框自适应高度不裁切；
  - [x] 前端全量单测与构建全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-103"></a>[ISSUE-103] 全局 Markdown 渲染层接入 `Mermaid`（三套主题适配、悬浮极简工具条与语法容错）
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为在聊天流、知识档案库与文档预览中研读课程内容的用户，我希望所有 ```` ```mermaid ```` 代码块都能自动渲染为符合当前界面主题气质（冷白极简 / 暖米纸书卷 / 深石板暗色）的矢量知识框图，并支持悬浮查看全屏、复制源码与导出 SVG；当手动编辑出现语法错误时温和提示而不白屏。
- **Affected Files**:
  - [`frontend/package.json`](file:///d:/MeiWenfeng-Classroom/frontend/package.json) *(引入 `mermaid` 依赖并做动态按需加载，避免拖慢首屏)*
  - [`frontend/src/components/chat/MermaidBlock.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/chat/MermaidBlock.jsx) *(新建可复用 Mermaid 渲染组件：读取当前主题 CSS 变量、悬浮线框工具条「全屏/复制源码/导出 SVG」、语法报错优雅降级)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(Markdown `code` 渲染器识别 `language-mermaid` 并挂载 `MermaidBlock`)*
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) *(知识档案库 Markdown 预览区同步支持 `MermaidBlock`)*
  - [`frontend/src/components/PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx) *(文档预览弹窗同步支持 `MermaidBlock`)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(克制书卷风框图容器、悬浮线框操作条、全屏灯箱与报错提示样式)*
- **Acceptance Criteria**:
  - [x] 聊天流、知识档案库、文档预览弹窗中的 ```` ```mermaid ```` 均能正确渲染为 SVG 框图，且动态按需加载不阻塞首屏；
  - [x] 切换「冷白极简 / 暖米纸书卷 / 深石板暗色」主题时，框图底色、节点描边、文字色与强调色自动对齐，无硬编码高饱和默认色；
  - [x] 悬停框图时显示克制线框工具条（放大全屏、复制源码、导出 SVG），未悬停时保持阅读洁净；
  - [x] 语法错误时展示温和错误提示与原始代码，绝不白屏或崩溃；
  - [x] 前端单测与 `vite build` 全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-104"></a>[ISSUE-104] 结课知识梳理卡（`<lesson_summary_draft>`）升级为「主动回忆填空 + 实时编辑看图」工作流
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为每上完一节课希望亲手整理知识框图以加深记忆的学习者，我希望在三步结课节奏的第 2 步中，导师生成的本讲知识梳理卡自带带 1~2 处留白节点（主动回忆填空）的 Mermaid 知识框图，并能在卡片内直接切换「预览 / 分屏 / 编辑」边改文本边实时看图，确认无误后将我修订后的最终稿一键写入本讲笔记的 `USER_OWNED`（人类主权区）。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) *(在 `<active_lesson_context>` 第 2 步结课梳理规范中，引导导师在 `<lesson_summary_draft>` 内产出简洁 Mermaid 知识框图，并保留 1~2 处 `[待补全: ...]` 主动回忆留白节点)*
  - [`frontend/src/components/chat/MessageBlocks.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/chat/MessageBlocks.jsx) *(将 `LessonSummaryDraftBlock` 升级为可编辑态：支持 `预览 / 编辑`（宽屏支持 `分屏`）实时编辑 Markdown 与 Mermaid 文本，点击写入时提交用户修订后的 `draftText` 至 `/api/chat/course/lesson/user_summary`)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(单层细线分隔的卡片头部切换胶囊、等宽简洁编辑框与实时预览分栏样式)*
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) *(补充梳理卡编辑后写入 `USER_OWNED` 提交修订稿的单测)*
- **Acceptance Criteria**:
  - [x] 后端第 2 步结课提示词明确引导导师在 `<lesson_summary_draft>` 内附带简洁 Mermaid 框图并留出 1~2 个主动回忆填空节点；
  - [x] `LessonSummaryDraftBlock` 支持原地切换到编辑或分屏模式，修改文本后右侧/下方实时重绘 Mermaid 框图；
  - [x] 点击「写入本讲笔记 (USER_OWNED)」保存的是用户手动修订后的最新文本（而非 AI 原始草稿）；
  - [x] 后端相关单测、前端单测与构建全绿。
- **Blocked by**: [ISSUE-103]
- **Verification Command**: `npm --prefix frontend test -- --run src/components/ChatPanel.test.jsx; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-105"></a>[ISSUE-105] 知识档案库接入 `Markmap` 交互式思维导图视图（整篇 Markdown 一键折叠/缩放/导出）
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为想体验把整篇 Markdown 讲义或课后笔记一键展开成交互式思维导图的学习者，我希望在「知识档案库」打开任意 `.md` 文档时，除了「预览」和「源码编辑」，还能一键切到「导图」视图，自由折叠/展开知识分支、拖拽缩放并导出 SVG，零语法门槛把任何讲义变成可复习的知识树。
- **Affected Files**:
  - [`frontend/package.json`](file:///d:/MeiWenfeng-Classroom/frontend/package.json) *(引入 `markmap-lib` 与 `markmap-view`，按需动态加载)*
  - [`frontend/src/components/MarkmapViewer.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/MarkmapViewer.jsx) *(新建 `Markmap` 交互式思维导图组件：将任意 Markdown 标题/列表转为可折叠、可缩放、支持自适应居中与导出 SVG 的思维导图，适配三套主题色)*
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) *(在 `.md` 文件的视图切换栏新增克制的「导图」线框按钮，切换渲染 `MarkmapViewer`)*
  - [`frontend/src/styles/base-and-chat.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/styles/base-and-chat.css) *(Markmap 画布容器、主题连线/文字色与悬浮缩放/适应窗口/导出工具栏样式)*
  - [`frontend/src/components/KnowledgeLibraryModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx) *(补充 `.md` 文档切换至「导图」视图的单测)*
- **Acceptance Criteria**:
  - [x] 在「知识档案库」打开任意 `.md` 文档（讲义、课时笔记、全局笔记等），顶部工具栏显示纯线框「导图」切换按钮；
  - [x] 点击「导图」后立即将当前 Markdown 标题与列表渲染为可折叠/展开、可拖拽缩放的交互式思维导图，支持「适应窗口」与「导出 SVG」；
  - [x] 三套主题下节点文字清晰高对比、线条配色克制统一；
  - [x] 若在「源码」模式下修改了文档，切回「导图」时实时反映最新内容；
  - [x] 前端单测与 `vite build` 全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run src/components/KnowledgeLibraryModal.test.jsx; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-106"></a>[ISSUE-106] 阻断多轮工具调用中的英文思维链泄漏至 L0 `memory_logs`
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为查看记忆数据库与依赖长期记忆的用户，我希望多轮工具调用时，模型的英文思维链（`reasoning_content`）绝不会被裸拼回下一轮 `assistant_msg["content"]` 诱发模型把推理吐进正文，且调工具前的中间过渡自语不会混入 L0 `memory_logs` 与向量库，确保记忆库只记录最终面向用户的纯净回复。
- **Affected Files**:
  - [`backend/services/stream_parser.py`](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py) *(`full_content` 仅累计 `chunk_type == "text"`，严禁将 `thinking` 拼入回传给模型的 `assistant_msg["content"]`)*
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) *(`TagStreamInterceptor` 维护独立的 `memory_text_accumulated`，遇到 `tool_start` / `tool_end` 事件时重置，确保 L0 `memory_logs` 与 RAG 仅持久化最终回答轮次)*
  - [`backend/tests/test_stream_parser_and_memory_isolation.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_stream_parser_and_memory_isolation.py) *(新增 TDD 单测验证思维链隔离与 L0 记忆落库隔离)*
- **Acceptance Criteria**:
  - [x] `StreamParser.process_chunk` 透传 `thinking` 事件给前端展示，但绝不将其拼入 `full_content` / `get_clean_content()`；
  - [x] 多轮工具调用中，调工具前输出的任何过渡文本（无论中英文）不会混入最终写入 `memory_logs` 与 RAG 的 `memory_clean_text`；
  - [x] 无工具调用的普通轮次行为 100% 保持不变；
  - [x] 后端相关单测全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_stream_parser_and_memory_isolation.py backend/tests/test_context_manager.py -q`

### <a id="issue-107"></a>[ISSUE-107] 工作台「系统与配置 → 数据备份」模块与一键安全热备 API
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为希望随时在界面内一键热备个人核心记忆与讲义的用户，我希望在右侧工作台「开始 → 系统与配置」第 4 格新增「数据备份」模块，可查看源数据体积、自定义本机备份目录与保留份数、一键触发 SQLite 在线安全热备，并查看或打开历史快照目录（代码与配置零个人隐私路径硬编码）。
- **Affected Files**:
  - [`scripts/backup_personal_data.py`](file:///d:/MeiWenfeng-Classroom/scripts/backup_personal_data.py) *(通用零隐私 SQLite `.backup()` 热备与滚动清理核心)*
  - [`backend/routers/backup.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/backup.py) *(新增 `/api/backup/status`、`/api/backup/run`、`/api/backup/open_dir` 路由)*
  - [`backend/main.py`](file:///d:/MeiWenfeng-Classroom/backend/main.py) *(注册 `backup_router`)*
  - [`frontend/src/components/workbench/BackupTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/BackupTabPanel.jsx) *(新建克制单层卡片风格的「数据备份」工作台面板)*
  - [`frontend/src/components/workbench/LauncherGrid.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/LauncherGrid.jsx) *(在「系统与配置」第 4 格注册「数据备份」磁贴)*
  - [`frontend/src/components/workbench/RightWorkbench.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.jsx) *(注册 `backup` 标签页元数据与纯线框图标)*
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(挂载 `BackupTabPanel`)*
- **Acceptance Criteria**:
  - [x] 「开始 → 系统与配置」整齐展示 4 张磁贴（模型与 API / 外观与主题 / 报文视窗 / 数据备份）；
  - [x] 点击「立即手动热备」调用后端 SQLite 在线 `.backup()` 打包 `classroom.db` + `data/`（自动跳过 `rag_index/`）并刷新快照列表；
  - [x] 每日自动热备（`mwf_auto_YYYYMMDD.zip`）与手动快照（`mwf_backup_*.zip`）双轨独立循环各保留 10 份，基于 SHA-256 指纹在数据无变化时静默跳过；
  - [x] 备份目录与偏好保存在本机 `localStorage` 与 `.gitignore` 屏蔽的 `backend/.backup_prefs.json`，仓库代码零硬编码个人用户名；
  - [x] 后端与前端单测、Vite 构建全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_backup_router.py -q; if ($LASTEXITCODE -eq 0) { npm --prefix frontend test -- --run src/components/workbench/BackupTabPanel.test.jsx }`

### <a id="issue-108"></a>[ISSUE-108] 统一富文本渲染深模块 `RichMarkdown`（收口 4 处 Markdown / KaTeX / Mermaid / 主题自适应代码高亮）
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为在聊天流、知识档案库、文档预览弹窗与教务助手（白提子）间切换阅读的学习者，我希望四处 Markdown 渲染行为完全一致（三套主题自适应代码高亮、Mermaid 零重挂载闪动、白提子也能看 Mermaid 与代码高亮），且未来调整渲染只需改一个深模块。
- **Affected Files**:
  - [`frontend/src/components/RichMarkdown.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/RichMarkdown.jsx) *(新建 `RichMarkdown` 深模块：小接口 `content` / `variant: 'chat' | 'user' | 'document'` / `theme`，内部稳定 memo 化 `components`、按 `variant` 切换 `remarkPlugins` 与 `.action-text`，自动适配三套主题代码高亮与 `MermaidBlock`)*
  - [`frontend/src/components/RichMarkdown.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/RichMarkdown.test.jsx) *(新增纯内存接口行为单测)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(改用 `RichMarkdown`，移除内联 `MarkdownComponents`)*
  - [`frontend/src/components/chat/MessageBlocks.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/chat/MessageBlocks.jsx) *(在 `ExplainerBlock` 与 `LessonSummaryDraftBlock` 中直接复用 `RichMarkdown`)*
  - [`frontend/src/components/KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) *(文档预览与内嵌渲染改用 `RichMarkdown`)*
  - [`frontend/src/components/PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx) *(预览区改用 `RichMarkdown`)*
  - [`frontend/src/components/workbench/CuratorChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/CuratorChatPanel.jsx) *(白提子消息流改用 `RichMarkdown`，自动获得 Mermaid 与代码高亮)*
- **Acceptance Criteria**:
  - [x] 四处调用方全部切换至 `RichMarkdown`，零重复 `SyntaxHighlighter` / `MermaidBlock` 胶水代码；
  - [x] `light` / `paper` 主题使用清雅浅底代码高亮，`dark` 使用深底高亮；
  - [x] `variant='chat'` 保留 `.action-text` 与术语高亮，`variant='user'` 不改写用户输入，`variant='document'` 保持正常文档斜体；
  - [x] 前端全量单测与 `vite build` 全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run src/components/RichMarkdown.test.jsx src/components/ChatPanel.test.jsx src/components/KnowledgeLibraryModal.test.jsx src/components/PreviewEditModal.test.jsx`

### <a id="issue-109"></a>[ISSUE-109] 工作台单一注册表 `WorkbenchRegistry` 与 `AppearancePreferences` / `ModelConfigTabPanel` 深模块抽离
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为维护与演进个人伴学工作台的开发者，我希望新增或调整右侧工作台标签页只需改一处声明式注册表，同时把 `App.jsx` 中约 700 行内联的「外观与主题」与「模型与 API」配置抽离为独立深模块（100% 沿用既有 `localStorage` 键名零丢失）。
- **Affected Files**:
  - [`frontend/src/components/workbench/workbenchRegistry.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/workbenchRegistry.jsx) *(单一工作台标签注册表：集中声明标签 ID、名称、分组、描述、图标与白名单集合)*
  - [`frontend/src/components/workbench/RightWorkbench.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/RightWorkbench.jsx) *(消费 `workbenchRegistry`)*
  - [`frontend/src/components/workbench/LauncherGrid.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/LauncherGrid.jsx) *(消费 `workbenchRegistry`)*
  - [`frontend/src/hooks/useAppearancePreferences.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/hooks/useAppearancePreferences.js) *(收敛外观偏好状态、既有 `localStorage` 键名与根容器 CSS 变量映射)*
  - [`frontend/src/components/workbench/AppearanceTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/AppearanceTabPanel.jsx) *(独立「外观与主题」面板模块)*
  - [`frontend/src/components/workbench/ModelConfigTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/ModelConfigTabPanel.jsx) *(独立「模型与 API」面板及新建/重命名配置弹窗模块)*
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(接入注册表与两大深模块，移除 ~700 行内联配置代码与 ~30 个分散状态)*
- **Acceptance Criteria**:
  - [x] 新增工作台标签只需编辑 `workbenchRegistry.jsx` 一处；
  - [x] 所有既有外观 `localStorage` 键名 100% 保持原样，已有用户配置零重置；
  - [x] `ModelConfigTabPanel` 内部自洽管理表单、测试与弹窗状态，对外仅通过极窄回调通知主壳刷新模型列表；
  - [x] 前端全量单测与 `vite build` 全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-110"></a>[ISSUE-110] 后端权威协议标签净化深模块 `ProtocolTagSanitizer`（`protocol_tags.py`）
- **Status**: `DONE` (已完成 - 2026-12-27)
- **User Story**: 作为维护上下文管线与长期记忆一致性的开发者，我希望后端 6 处分散且漂移的内部协议 XML 标签与工具清单收口到一个纯内存深模块 `protocol_tags.py`，新增协议标签或工具时只改一处、全链路同步生效。
- **Affected Files**:
  - [`backend/services/protocol_tags.py`](file:///d:/MeiWenfeng-Classroom/backend/services/protocol_tags.py) *(新建权威协议标签与工具名注册表 + 按意图区分的纯函数接口：`strip_for_memory`、`strip_for_diary`、`strip_tool_calls`、`strip_for_title`、`CANONICAL_TOOL_NAMES`)*
  - [`backend/tests/test_protocol_tags.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_protocol_tags.py) *(新增纯内存接口单测)*
  - [`backend/services/stream_parser.py`](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py) *(复用 `CANONICAL_TOOL_NAMES`)*
  - [`backend/services/memory_search_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py) *(委托 `protocol_tags`)*
  - [`backend/services/memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py) *(委托 `strip_for_diary`)*
  - [`backend/services/response_pipeline.py`](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) *(委托 `strip_for_memory`)*
  - [`backend/services/session_store.py`](file:///d:/MeiWenfeng-Classroom/backend/services/session_store.py) *(委托 `strip_for_title`)*
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) *(改为从 `protocol_tags` 导入 `strip_tool_calls`)*
- **Acceptance Criteria**:
  - [x] 6 个后端模块全部通过 `protocol_tags.py` 消费协议标签与工具清单，消除重复正则与跨模块杂乱导入；
  - [x] `protocol_tags.py` 零外部 I/O 依赖，纯内存单测全绿；
  - [x] 既有后端记忆、流式解析、上下文与会话测试零回归。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_protocol_tags.py backend/tests/test_stream_parser_and_memory_isolation.py backend/tests/test_memory_decay_local_and_sanitize.py backend/tests/test_memory_recompact.py backend/tests/test_context_manager.py -q`

### <a id="issue-111"></a>[ISSUE-111] 拆分多路复用 `StatusPanel` 为三独立标签面板并退场 `ChatPanel` 52 个旧扁平 Props
- **Status**: `DONE` (已完成 - 2026-12-28)
- **User Story**: 作为维护右侧工作台与主对话面板的开发者，我希望将 1,281 行、36 props 的 `StatusPanel` 按真实工作台标签接缝拆分为 `TutorStatusTabPanel` / `CourseOutlineTabPanel` / `MemoryHubTabPanel` 三个窄接口深模块，并彻底移除 `ChatPanel` 中 52 个历史遗留 `flat.*` 兼容别名，收口为 5 个语义控制器。
- **Affected Files**:
  - [`frontend/src/components/workbench/TutorStatusTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/TutorStatusTabPanel.jsx) *(独立「导师状态」人物手札卡与模式切换面板)*
  - [`frontend/src/components/workbench/CourseOutlineTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/CourseOutlineTabPanel.jsx) *(独立「课程大纲」课题选择、课时进度与课后作业面板)*
  - [`frontend/src/components/workbench/MemoryHubTabPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/MemoryHubTabPanel.jsx) *(独立「记忆中枢」未归档进度、浓缩日记、重压缩对照与原地编辑面板)*
  - [`frontend/src/components/StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) *(瘦身为极薄兼容门面，无缝承接既有 `StatusPanel.test.jsx` 行为测试)*
  - [`frontend/src/App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) *(按 `currentTab` 直接挂载三大独立标签面板)*
  - [`frontend/src/components/ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) *(删除 52 个 `flat.*` 旧扁平别名，彻底收口为 5 个语义控制器)*
  - [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) *(测试侧使用轻量适配器通过 5 个语义控制器驱动 `ChatPanel`)*
- **Acceptance Criteria**:
  - [x] `App.jsx` 直接挂载 `TutorStatusTabPanel`、`CourseOutlineTabPanel`、`MemoryHubTabPanel`，消除跨标签 36-prop 传参；
  - [x] `ChatPanel.jsx` 生产代码零 `flat.*` 兼容别名；
  - [x] 前端全量 21/21 测试文件（158/158 用例）与 `vite build` 全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `npm --prefix frontend test -- --run; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-112"></a>[ISSUE-112] `ContextManager` 内部 `ContextSnapshot` 采集与纯 4 层装配接缝解耦
- **Status**: `DONE` (已完成 - 2026-12-28)
- **User Story**: 作为维护上下文组装与 KV-Cache 4 层架构的开发者，我希望在 `context_manager.py` 内部将 SQLite / RAG / 教务元数据 I/O 采集（`gather_context_snapshot`）与纯内存 4 层 `ContextBundle` 装配（`build_context_bundle(snapshot)`）彻底分离，保持 `build_base_system_prompt` 外部接口零破坏，同时支持纯内存零 Mock 单元测试。
- **Affected Files**:
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) *(新增不可变 `ContextSnapshot`、`gather_context_snapshot()` 与纯函数 `build_context_bundle()`)*
  - [`backend/tests/test_context_snapshot_bundle.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_snapshot_bundle.py) *(新增零 I/O、零 Mock 纯内存 4 层装配行为单测)*
- **Acceptance Criteria**:
  - [x] `build_context_bundle(ContextSnapshot(...))` 零 SQLite / RAG / 外部 I/O 副作用，确定性装配 Layer 0 / Layer 1 / Layer 3A / 3B / 3C；
  - [x] `build_base_system_prompt` 保持原签名与返回值 `(ContextBundle, kb_count, mem_count)`，既有 `test_context_manager.py` 零回归；
  - [x] 后端相关单测全绿。
- **Blocked by**: None - can start immediately
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_context_snapshot_bundle.py backend/tests/test_context_manager.py backend/tests/test_protocol_tags.py -q`

### <a id="issue-113"></a>[ISSUE-113] 全域系统文字字号与界面整体缩放控制（Global System Typography & UI Scale Spec）
- **Status**: `TODO` (Spec 已落盘 - 2026-12-28，待下次会话排期实施)
- **Problem Statement**: 当前「外观与主题」中的 `界面字号` 仅作用于左侧历史边栏，右侧多标签工作台（导师状态、课程大纲、记忆中枢、知识档案库、教务助手、变更记录、数据库、配置面板）、顶部标签栏与输入工具栏仍使用硬编码像素字号与固定控件高度；在高分屏（2K/4K）或不同视距下，用户无法统一放大/缩小整套系统界面文字与交互控件尺寸。
- **Solution**: 将系统字号与界面缩放升级为全域统一控制：扩展既有系统字号变量覆盖全部系统 UI 区域（与对话阅读正文字号解耦），并新增「界面缩放比例」控制，使系统文字、按钮/输入框高度、卡片内边距与线框图标尺寸按比例协调缩放，且严格遵守窄栏防挤压与单行截断铁律。
- **User Stories**:
  1. 作为高分屏或偏好大字阅读的学习者，我希望在「外观与主题」中调节「系统文字字号」时，左侧边栏、顶部工作台标签栏、所有右侧工作台面板、底部工具栏与下拉抽屉的系统文字同步缩放，而不干扰我独立设置的对话正文字号。
  2. 作为希望一键调整整体界面疏密度的用户，我希望通过「界面缩放」滑块或档位（如 90%–120%）等比缩放按钮高度、表单控件、卡片间距与线框图标尺寸，让界面在不同屏幕分辨率下都保持精致比例。
  3. 作为多端用户（桌面宽屏、窄分栏、VS Code 插件侧边栏），我希望放大界面后工具栏仍保持单行不换行、文本优雅省略截断，不出现横向滚动条、按钮被裁切或浮层错位。
  4. 作为老用户，我希望既有的本地偏好键（正文字号、左侧栏字号、称呼字号、头像尺寸）平滑继承且新增缩放偏好自动持久化到本地存储，并支持一键恢复默认比例。
- **Implementation Decisions**:
  - **单一缩放源与职责分层**：在 `AppearancePreferences` 深模块中统一维护系统字号与界面缩放系数（含安全上下界钳制与既有本地存储键兼容），通过根容器 CSS 自定义属性向下广播，严禁在各子面板分散维护独立字号状态。
  - **阅读流与系统壳层解耦**：对话正文与讲义预览继续由独立正文字号驱动，不受系统字号牵连；系统壳层（导航栏、标签栏、表单、按钮、抽屉、徽标与元信息）统一基于系统字号基准与缩放系数派生层级比例。
  - **避免破坏性全局 `zoom`**：优先采用 CSS 自定义属性驱动字号、控件高度与间距派生（而非非标准 CSS `zoom`），防止破坏 `getBoundingClientRect()` 坐标计算、VS Code 轨道拖拽标签排序、Mermaid/Markmap SVG 坐标系与悬浮抽屉定位。
  - **弹性边界与窄栏防护**：缩放生效时保持所有单行标题/下拉触发器的 `min-width: 0` 与省略截断、工具栏核心操作锚定边缘不被挤出，并确保三套主题下对比度与圆角比例不失真。
- **Testing Decisions**:
  - **核心测试接缝（单一高杠杆接缝）**：直接通过 `AppearancePreferences` 公开接口验证系统字号与缩放系数的默认值、边界钳制、本地存储持久化、一键复位以及根容器样式变量输出（纯内存无 DOM 耦合）。
  - **集成与视觉回归**：在 `AppearanceTabPanel` 交互测试中验证滑块/复位联动，并在不同缩放极值（最小/默认/最大）与窄/宽容器下核验无横向溢出、拖拽排序与悬浮抽屉定位正常。
- **Out of Scope**:
  - 不改变对话正文、代码块、KaTeX 公式及 Mermaid/Markmap 画布内部的独立排版缩放逻辑。
  - 不引入后端数据库存储（保持纯本机浏览器偏好存储）。
- **Verification Command**: `npm --prefix frontend test -- --run src/hooks/useAppearancePreferences.test.jsx; if ($LASTEXITCODE -eq 0) { npm --prefix frontend run build }`

### <a id="issue-114"></a>[ISSUE-114] Qwen4 多轮思考历史（`preserve_thinking` / `reasoning_content`）保留与采样参数对齐调查
- **Status**: `DONE` (已完成 / 2027-01-01 经 Strata 实机协议验证与 39 项定向单测闭环通过)
- **Blocked by**: None
- **Context & Evidence (2027-01-01 审计与落地)**:
  - 当前 `backend/classroom.db` 激活配置为 `id=6837`（`strata-kvmem-poly`，`http://127.0.0.1:18200/v1`，`Qwen4-35B-A3B-UD-IQ4_XS`，`max_context_tokens=262144`，`reasoning_effort="high"`）。
  - Unsloth Dynamic v3.5 及 Qwen4 官方说明明确建议保留历史思考（`preserve_thinking=true`），否则长链条多轮推理易断层出错，且会反复击穿 Strata/PolyStrata 的 KV 前缀缓存。
  - **已修复 3 处隐患（严守 `ISSUE-106` 边界）**：
    1. **工具调用循环独立保留 `reasoning_content`**：[stream_parser.py](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py) 新增 `full_reasoning` / `get_full_reasoning()`；[agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 与 [curator/agent.py](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py) 在构造工具调用下一跳 `assistant_msg` 时，非空即独立携带 `reasoning_content`，绝不混入 `content` 或 L0 `memory_logs`。
    2. **按「本地 vs 云端」传输边界结构化提取多轮 `<think>` 为 `reasoning_content`（不硬编码模型名）**：[context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 为 `ContextSnapshot` / `ContextBundle` 补齐 `base_url` 并以 `should_preserve_thinking_history(base_url)` 按部署边界分流——本地端点（`127.0.0.1` / `localhost` / `0.0.0.0`，零按量计费）默认通用将历史 `<think>...</think>` 提取至独立 `assistant.reasoning_content` 并从 `content` 剥离（透传至 `formatted_messages` 及 [routers/chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) `/system_context` 预览），云端端点（DeepSeek / OpenAI / 公益站等）跨轮保持剥离以保护云端前缀计费与兼容规范；[model_router.py](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py) 同步显式透传，[agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 内置 `BadRequestError` 400 自动剥离 `reasoning_content` 重试与端点进程级记忆。
    3. **采样温度交由服务端与 `chat_template_kwargs` 对齐**：[agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 移除硬编码 `"temperature": 1.0`（保留显式调用方覆写能力），本地端点 `reasoning_effort="off"` 改传 `extra_body={"chat_template_kwargs": {"enable_thinking": False}}`（云端 DashScope/Qwen 保持 `enable_thinking: False`）；[curator/agent.py](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py) `_default_stream_caller` 同步接入 `build_reasoning_request_params`（含 400 自动降级）且对本地端点省略硬编码温度。
- **User Story**: 作为使用本地 `Qwen4-35B-A3B` 的学习者，我希望多步工具调用与多轮对话能独立保留上一跳/前轮的 `reasoning_content`（不混入正文与记忆库），并让服务端根据 `reasoning_effort` 正确接管官方采样参数，从而避免推导断层并保住 KV 前缀缓存命中率。
- **Affected Files**:
  - [`backend/services/stream_parser.py`](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py)
  - [`backend/services/agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py)
  - [`backend/curator/agent.py`](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py)
  - [`backend/services/context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)
  - [`backend/services/model_router.py`](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py)
  - [`backend/routers/chat.py`](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py)
  - [`backend/tests/test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py), [`backend/tests/test_stream_parser_and_memory_isolation.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_stream_parser_and_memory_isolation.py), [`backend/tests/test_agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_executor.py), [`backend/tests/test_reasoning_effort.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_reasoning_effort.py), [`backend/tests/test_curator_agent.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_curator_agent.py)
- **Acceptance Criteria**:
  - [x] 核实并确认主对话与 Curator 多步工具调用循环中，回传的 `assistant_msg` 在存在思考输出时独立携带 `reasoning_content`（且不污染 `content` 与 L0 记忆，`ISSUE-106` 不回归）；
  - [x] 核实并决定 Qwen4 多轮历史消息的 `<think>` 处理策略：按模型/配置将历史 `<think>` 提取为结构化 `assistant.reasoning_content` 字段（同时保留旧模型 `ISSUE-36` 剥离行为）；
  - [x] 核实 `agent_executor.py` 硬编码 `temperature=1.0` 与顶层 `enable_thinking` 已改为尊重服务端 `MODEL_CARD_SAMPLING` 及兼容 `chat_template_kwargs: {"enable_thinking": false}`（同步对齐 Curator）；
  - [x] 补充针对工具循环回传 `reasoning_content` 与 Qwen4 多轮保留/旧模型剥离的单元测试，回归测试全绿（39/39 passed + Strata 实机 HTTP 200 验证）。
- **Verification Command**: `.venv\Scripts\python.exe -m pytest backend/tests/test_context_manager.py backend/tests/test_stream_parser_and_memory_isolation.py backend/tests/test_agent_executor.py backend/tests/test_reasoning_effort.py backend/tests/test_curator_agent.py -q`
