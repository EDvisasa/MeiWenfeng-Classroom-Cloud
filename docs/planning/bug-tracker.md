---
id: PLAN-BUG
title: 当前缺陷与Bug追踪
status: active
created: 2026-06-27
domain: project-planning
---
# 04 - 当前缺陷与Bug追踪

> **目标**：集中记录当前系统已发现的缺陷（Bugs）及需要修正的项点，便于后续进行调查分析与逐一修复。严禁未经调研盲目修改代码。

## 🔴 当前处理中：待修复 Bug 与架构重构工单 (Active Issues & Refactorings)

> **排查与定案记录 (2026-12-02 → 2026-12-10)**：
> - `#58`（含 `study` 模式提示词降噪、`/lesson`→`/plan` 引导与三色进度 UI、移除冗余 RAGFlow，提交 `5b36a1e`）及后续“点击大纲任意讲切换 + 两步确认自然推进”（提交 `3e0e2ac`）均已完成并实机验收通过。
> - **2026-12-09 架构定案**：针对 `#59`–`#65` 及五文件夹/课后整理大讨论已正式定案，完整蓝图落档于 [`PLAN-05`](file:///d:/MeiWenfeng-Classroom/docs/planning/05_workspace_curator_and_homework_arch.md)，拆解为 6 期工单 [`ISSUE-70` – `ISSUE-75`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-70)。
> - **2026-12-10 Phase 1 完成**：`#59`（[`ISSUE-70`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-70)）已通过垂直切片 TDD 落地闭环并归档至下方。
> - **2026-12-10 Phase 2 完成**：`#60`、`#62`（[`ISSUE-71`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-71)）已通过 `/grill-me` 对齐与垂直切片 TDD 落地闭环并归档至下方。
> - **2026-12-10 Phase 3 完成**：`#61`（[`ISSUE-72`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-72) & `ISSUE-02`）已通过 `/grill-me` 对齐与垂直切片 TDD 落地闭环并归档至下方。
> - **2026-12-10 Phase 4 完成**：`#63`（[`ISSUE-73`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-73) & `ISSUE-01`）已通过 `/grill-me` 对齐与 6 切片垂直 TDD 落地闭环并归档至下方。
> - **2026-12-10 Phase 5 完成**：`#64`、`#65`（[`ISSUE-74`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-74)）已通过 `/grill-me` 对齐与 5 切片垂直 TDD 落地闭环并归档至下方。
> - **2026-12-10 Phase 6 完成**：[`ISSUE-75`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md#issue-75)（消息级 👍/👎 可逆单轮副作用撤回、召回气泡溯源与数据库多维筛选，提交 `01c86fd`）已全量落地，`PLAN-05` 六期收官。

> *(当前无待处理活跃缺陷，所有已登记 Bug 与 `ISSUE-114` 均已闭环归档)*

## 🟢 已闭环归档：Bug 与架构重构成果 (Resolved Archive)

### 1. [已解决 / 安全沙盒与持久化架构] 数据目录写入与存储机制异常
- **现象描述**：系统此前对于如何向 `data/` 文件夹进行合法的写入操作、以及如何标准地存储教学文档，缺乏明确规范与统一工作流，导致前端无统一保存端点且 AI 导师操作文件易触发越权或路径混乱。
- **解决路线**：
  1. **双通道安全写入模型确立 (ADR-008)**：列装单文件架构决策 [`ADR-008_知识档案预览与编辑弹窗架构决策.html`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-008_知识档案预览与编辑弹窗架构决策.html)，通过 `POST /api/chat/materials/save` 端点与 `MaterialsManager.save_material_content()` 建立前端用户合法编辑、保存与自动后台 RAG 向量重同步管线。
  2. **AI 导师实操沙盒物理锁**：在 [`agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py) 中，使用 `os.path.commonpath` 严格建立以 `data/materials/Sandbox/` 为边界的安全沙盒，将 AI 导师的 `replace_file_content` 和 `create_file` 工具权限锁死在沙盒内，彻底封死路径穿越风险，同时保障教学闭环中的练习演进。
  3. **自动化测试闭环**：在 `backend/tests/test_materials_save.py` 与 `backend/tests/test_sandbox_vfs.py`、`test_path_traversal_vulnerability.py` 中建立全链路安全与功能回归测试，全量绿灯通过。

### 2. [已解决] 前端 `.md` 文件渲染导致白屏崩溃
- **现象描述**：在网页前端的导师状态栏或资源树中，一旦点击 `@data/materials` 目录下的任意 `.md` 文件，不会正常展示文本内容，而是导致整个 React 界面直接变白屏（前端应用崩溃）。
- **调查方向**：
  - 检查前端文件预览组件或 Markdown 渲染组件（如使用了 `react-markdown` 等库）是否存在解析异常或未捕获的渲染错误。
  - 检查后端拉取文件内容的 API（如 `GET /api/files/...`）返回的数据结构是否符合前端预期。
  - 修复前必须先查看浏览器的 Developer Console 报错堆栈以精准定位崩溃点。
- **解决路线**：
  1. 根因定位：在 [ChatPanel.jsx#L706](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx#L706) 处理 `msg.type === 'markdown_doc'` 时，调用了一个在全库中从未定义也未导入的虚构组件 `<ChatBlockParser ... />`，触发 `ReferenceError: ChatBlockParser is not defined` 导致 React 树崩溃。
  2. 代码修复：将其替换为系统标准且高内聚的解析渲染回路 `{renderNormalizedBlocks(parseAndMergeBlocks(msg.content))}`。
  3. 测试验证：在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 中新增集成测试用例 `TDD 4: renders markdown_doc system_info message without ReferenceError and parses custom cards`，并移除了原先人为简化的 `blockParser` mock 以测试真实解析，全部单元测试与回归测试通过。

### 3. [已解决] 小模型思考链引发正则截断故障（嵌套标签污染）
- **状态更新**：已在前端 `App.jsx` 与 `blockParser.js` 彻底修复。采用“双重隔离屏障”机制：1）在提取独白前强制预先剥离流中尚未闭合或已闭合的 `<think>...</think>` 思考块；2）将提取正则升级为非重叠非贪婪匹配 `/<monologue>((?:(?!<monologue>)[\s\S])*?)(?:<\/monologue>|$)/g`。即便小模型在思考链或正文中打草稿提及 `<monologue>` 标签，绝不会发生跨标签贪婪截断，完美保障 UI 渲染。

### 4. [已解决] 工具执行授权或运行超时后窗口卡死（无法操作）
- **现象描述**：在调用工具（如 Bash）进行授权等待或执行时间超期到头后，当前前端交互窗口处于卡死或无法操作的状态。
- **调查方向**：
  - 排查前端授权弹窗及 WebSocket 接收在请求超时后的状态机重置逻辑。
  - 评估交互优化方案：考虑保留一个醒目的“取消操作 / 强行中断”按钮，或在后台执行超时后自动释放前端 UI 操作锁。
- **状态更新 (2026-07-04)**：通过 TDD [ISSUE-05] 彻底闭环解决：
  1. 前端 `ChatPanel.jsx` 中 `BashApprovalCard` 针对倒计时归零 `timeLeft === 0` 时通过独立 `useEffect` 自动触发 `onReject`；
  2. 前端 `App.jsx` 在处理 SSE 流事件 `tool_end` 时同步执行 `setPendingApproval(null)`，确保工具结束或超时断开时 DOM 卡片被销毁；
  3. 后端 `BashTool` 的授权轮询在超时（默认 60s，支持 `approval_timeout` 动态注入）后自动释放 `PENDING_APPROVALS` 字典锁并返回规范错误提示。前后端与自动化测试已全量绿灯通过。

### 5. [已解决] 单次会话上下文缺乏时序时间戳（时间流逝感知缺失）
- **现象描述**：在单次会话（多轮对话）中，历史消息中没有任何确切的发生时间戳或时间间隔记录。当前系统仅在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的尾部三明治注入（Tail Injection）里向最后一条 User 消息追加当前系统时间 `<current_time>`，导致 AI 无法感知历史轮次发生于何年何月几时几分（例如当用户在跨时段对话中提及“早上讨论的那个问题”，AI 失去了时间尺度与时序感知能力）。
- **预期行为**：会话上下文消息在存储与传导至大模型（如 `assemble_messages`）时，每一轮或跨时段的历史对白能附带精简的时序标尺（例如 `[2026-07-05 10:00]`），让 AI 导师在长程对话中拥有准确的时间流逝感和记忆锚点。
- **调查与修复方向**：
  - 排查前端与后端在记录和传递 `messages` 报文数组时，是否已保存 `timestamp` 字段。
  - 在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages` 组装回路中，对历史对白自动注入精简的时间前缀或跨越时长提示。
- **解决路线**：
  1. 报文全链路透传：排查发现前端及后端 SQLite 均已完整保存 `timestamp`，但在 [chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) 的 `send_message` 和 `get_system_context` 进行报文转换时将 `timestamp` 字段剥离。修复为在转换及洗净回路中完整透传 `timestamp`。
  2. 智能时序标尺注入：在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages` 中，对所有附带合法时间戳的对白自动将其格式化并前置注入 `[YYYY-MM-DD HH:MM] ` 精简标尺（同时兼顾防重复注入幂等性）。
  3. TDD 闭环验证：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 新增单测 `test_assemble_messages_injects_timestamp`，全量测试绿灯通过。

### 6. [已解决] 前端 UI 提示消息 `system_info` 泄露进入大模型组装上下文
- **现象描述**：在“查看完整系统提示词”预览或实际发送聊天报文时，系统提示词或对白末尾会出现类似 `🔍 成功检索并加载：1 个讲义片段...` 等成功检索提示文本。这是因为前端为了在界面展示 UI 提示卡片，将 SSE 传回的 `system_hint` 存入了 `messages` 数组（标记为 `role: 'system_info'`）；而在请求后端 `/api/chat/system_context` 或 `/send` 时，后端 `assemble_messages` 组装回路未对 `system_info` 这种非标准 LLM 对白角色进行过滤，导致 UI 提示卡片作为消息报文泄露到了提示词及 LLM 上下文中。
- **预期行为**：`assemble_messages` 及报文清洗回路应当严格过滤掉 `role == 'system_info'` 等专供前端 UI 渲染的非对白报文，仅将合法的 `user`、`assistant` 及 `system` 消息传导至大模型和提示词预览。
- **调查与修复方向**：
  - 在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages` 遍历回路中，增加对 `msg["role"] == "system_info"` 或非 `user`/`assistant` 历史消息的忽略与剥离逻辑。
- **解决路线**：
  1. 建立洗净边界（Sanitization Seam）：在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages` 入口处建立严格的合法 LLM 角色白名单 `{"user", "assistant", "system"}`，任何不属于白名单的 UI 专用提示报文（如 `system_info`）在进入管线前均被拦截并过滤。
  2. 结构化契约升级（Deep Module）：废除了 `=== [DYNAMIC_BOUNDARY] ===` 字符串拼接切割，引入强类型 `ContextBundle` 数据契约，并在 `assemble_messages` 中构建了洗净时序、动态示教、尾部夹层三步标准管线；同步将 `perfect_one_shot` 下沉解耦至 [prompts.py](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py)。
  3. TDD 闭环验证：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 中新增单测 `test_assemble_messages_filters_system_info_bug_6` 与 `test_context_bundle_contract_and_three_step_pipeline`，回归测试全量绿灯通过。

### 7. [已解决] 空占位符消息被注入时间戳导致末尾出现突兀的时间戳报文
- **现象描述**：用户在聊天框发送消息瞬间，前端会为了展示流式打字机动画而在 `messages` 数组最底端 push 一个内容为空的占位符 `{ role: 'assistant', content: '', streaming: true }`；与此同时，依赖 `messages.length` 的 `useEffect` 触发 `/api/chat/system_context` 刷新预设预览。后端 `assemble_messages` 收到此空内容占位消息时，直接把空字符串拼上了时间戳前缀，导致右上角提示词预览末尾出现类似 `[ASSISTANT] [2026-07-05 04:18]` 的突兀残留。
- **解决路线**：
  1. 空内容拦截防御：在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages` 中增加判断 `if not content.strip() and role == "assistant": continue`，对前端等待响应的空占位符静默跳过。
  2. TDD 闭环验证：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 中新增回归单测 `test_assemble_messages_ignores_empty_assistant_placeholder_bug_7`，验证空 assistant 消息不再生成任何报文，全量回归绿灯。

### 8. [已解决] 流式输出生成完毕后右上角提示词预览未同步刷新最后一轮 AI 回答
- **现象描述**：在大模型流式回答完毕后，右上角的“查看完整系统提示词”预览和 Token 统计依然停留在用户刚发出消息瞬间的状态，没有把 AI 最新生成的一整段回答同步显现出来。根因是 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 中调用 `/api/chat/system_context` 的 `useEffect` 依赖项只监听了 `messages.length`，但在流式生成过程中直至完毕，数组长度 `length` 并未变化，导致生成结束后没有触发重新拉取。
- **解决路线**：
  1. 依赖项同步闭环：在 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 的 `fetchSystemTokens` 钩子依赖项数组中将 `isStreaming` 状态加入监听。当流式生成完毕（`isStreaming` 从 `true` 切换为 `false`）瞬间，自动静默触发重新拉取并更新预览与 Token 统计。
  2. TDD 闭环验证：在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 中新增回归单测 `TDD 5 [Bug #8]: triggers system_context fetch when isStreaming changes from true to false`，验证 `isStreaming` 切换能触发 `fetch` 调用，全量回归绿灯。

### 9. [已解决] 提示词预览中 AI 对白误增时间戳及预览弹窗显示滞后（上下文排版错乱）
- **现象描述**：用户在 QA 审核中发现右上角“当前系统预设提示词 (System Prompt Preview)”排版极其混乱，存在三个严重问题：1）部分 Assistant 历史回复被错误地加上了 `[YYYY-MM-DD HH:MM] ` 的时间戳前缀（放在了 `<think>` 标签最前面），既破坏了格式规范，又导致大模型在上下文学习中误以为回答需要带时间戳（引起 Bug #5）；2）被动态示教管线替换的第一条 Assistant 回复没有时间戳，而后续各条却带时间戳，导致对白格式前后不一致；3）在点击“查看当前完整系统提示词”按钮打开弹窗时，如果后台异步请求或流式拉取未完全就绪，弹窗不会主动拉取最新内容，导致最新一轮 AI 生成回复在弹窗中缺失。
- **解决路线**：
  1. Assistant 洁净对白保证：在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages` 中，将时间戳前缀注入逻辑严格约束为 `if ts and isinstance(ts, str) and role == "user":`，只对用户的提问附加上下文时间标尺，坚决不向 Assistant 回复添加任何时间前缀，保证 AI 回答纯粹地以 `<think>` 开头。
  2. 弹窗主控即时刷新：在 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 中将 `fetchSystemTokens` 提炼为独立可访问方法，并在点击“查看当前完整系统提示词”按钮（`onClick`）打开弹窗时，强制执行一次 `fetchSystemTokens()`，确保每次弹窗展现的都是 100% 实时同步的最新对白与系统提示词。
  3. TDD 闭环验证：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 新增 `test_assemble_messages_only_injects_timestamp_to_user_messages_bug_9`；在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 新增 `TDD 6 [Bug #9]: triggers system_context fetch when opening system prompt modal or clicking button`，全量前后端测试绿灯通过。


### 10. [已解决 / 物理空间校准] RAG 知识库语义检索缺乏有效相似度阈值过滤（闲聊时仍强制召回无关讲义）
- **现象描述**：在用户进行日常招呼或发送口语化短语（如 `你好`、`呃呃呃`、`现在呢？`、`依旧没解决`）时，系统右上角仍提示“成功检索并加载：3 个讲义片段”，并在尾部夹层（`<system_injection>`）中强行注入了与对话毫无关系的 STM32 / GPIO 硬件编程讲义切片。
- **物理空间真实分布调研（通过 `benchmark_rag_threshold.py` 68 组样本实测）**：
  1. 此前设定的 `dist <= 1.2` 在真实高维向量空间（`paraphrase-multilingual-MiniLM-L12-v2`）中彻底失效；原单测中依靠 `unittest.mock` 凭空伪造 `distances: [[1.5, 1.6]]` 蒙蔽了测试管线。
  2. 剔除非工科冗余切片、仅保留纯净硬核嵌入式硬件与操作系统的教学语料后，物理空间呈现出清晰的分隔屏障：
     - **纯闲聊与日常招呼（Suite A）**：欧氏平方距离区间落在 `[0.8038 ~ 0.9806]`，均值 `0.8841`。
     - **口语状态追问与模糊沟通（Suite B）**：欧氏平方距离区间落在 `[0.7889 ~ 0.9320]`，均值 `0.8764`。
     - **真实硬核技术提问（Suite C）**：欧氏平方距离区间落在 `[0.1557 ~ 0.6611]`，均值 `0.3637`。
  3. **绝对安全物理隔离区间**：在物理区间 `[0.68 ~ 0.78]` 内，闲聊/口语误报率降至绝对 **0.0%**（0 False Positives），而技术讲义真召回率高达 **100.0%**！
- **解决路线**：
  1. **收敛物理门限**：将 [chroma_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py) 中 `retrieve` 与 `retrieve_memory` 的距离过滤阈值自 `1.2` 严格收紧校准至黄金中道门限 **`0.75`**。
  2. **废除自欺欺人 Mock 测试**：在 [test_rag_retrieval.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_retrieval.py) 中重构单测 `test_rag_retrieval_filters_out_irrelevant_casual_chat_bug_10`，彻底移除 `mock_coll.query` 伪造 distances，改为建立临时真实 ChromaDB 集合写入实体讲义，利用真实向量模型计算物理距离，验证闲聊被 `0.75` 精准过滤且专业提问成功通过，全量 92 项回归单测绿灯通过。


### 11. [已解决] 知识库分块重叠切片（`_chunk_text` Overlap）导致文本拼接出现半截单词与重复乱码
- **现象描述**：用户发现注入到提示词尾部的讲义切片文本中，存在诡异的重复和半截乱码（例如上一句话是 `选中多个引脚（如...）`，紧接着下一行重复出现半截句子 `个引脚（如...）`）。
- **解决路线**：
  1. 句界识别重构：优化 [chroma_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py) 的 `_chunk_text` 算法，废弃了粗暴的字符级截取 `[-overlap:]`，引入 `_get_overlap_text` 辅助算法在重叠区域内倒序查找最近的自然句界（`。！？\n`），保证新切片起始于完整句号后，彻底消灭半词和乱码。
  2. TDD 闭环验证：在 [test_rag_retrieval.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_retrieval.py) 新增 `test_chunk_text_uses_natural_boundaries_without_character_truncation_bug_11`，回归测试绿灯通过。

### 12. [已解决] 回合间隙预览时尾部注入强塞历史 User 导致对白视觉割裂（反向扫描架构缺陷）
- **现象描述**：当 AI 刚刚回答完毕（当前列表末尾为 `Assistant` 回复）、用户尚未发起新提问时，若点击查看“当前完整系统提示词”预览，`assemble_messages` 会触发倒序寻找到上一轮旧 `User` 消息并将庞大的 `<system_injection>` 尾部夹层追加其中。结果硬生生将原本问答相连的 `User` 与 `Assistant` 暴力劈开，把 AI 上一次回复挤到预览最末尾，引起严重视觉割裂与误解。
- **根因分析（深度架构见解）**：在旧版 `assemble_messages` 中，开发者惯性使用了 `for i in range(len - 1, -1, -1)` 倒序往回扫描历史寻找 `user` 消息。这种“向后翻找历史”本身就是底层架构反模式 —— 尾部夹层永远只属于对话物理列表的“最后一条元素”。如果最后一条不是 `user`（如回合完结待机中的 `assistant` 或其他非 user 消息），向前翻找污染历史 `user` 就是视觉割裂的根本死因。
- **状态更新 (2026-07-05)**：通过 TDD [ISSUE-11] 彻底闭环解决：
  1. **废除历史倒序扫描**：彻底删去 11 行冗余的倒序循环与 `injected` 状态变量，将时间复杂度由 O(N) 降为极致的 O(1)。
  2. **建立 O(1) 物理边界断言**：通过常数时间条件判断 `if len(formatted_messages) > 0 and formatted_messages[-1]["role"] == "user":`；若当前物理最末端为 `user`，直接把尾部夹层追加至该条尾部；否则一视同仁在末尾 `append` 干净的待机容器 `{"role": "user", "content": "[下一轮提问等待中 / Waiting for next prompt]" + tail_injection}`。
  3. **TDD 闭环验证**：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 中新增回归单测 `test_assemble_messages_o1_tail_injection_no_reverse_scanning_bug_12` 与 `test_assemble_messages_prevents_visual_tearing_on_assistant_end_bug_12`，验证无倒序扫描及对白连贯性，全量 10 个测试绿灯通过。

### 13. [已解决 / 架构解耦] AgentExecutor 的流解析与工具调度耦合
- **状态更新**：已通过架构重构彻底解耦。抽离出独立的高内聚流式解析适配器 `backend/services/stream_parser.py` (专注于 SSE 流事件切分与 XML 解析) 与独立的工具执行引擎 `backend/services/tool_engine.py` (专注于多工具并发与权限控制)。`AgentExecutor` 仅作为轻量级调度回路，删除了 40 多行冗余旧代码。

### 14. [已解决 / 架构解耦] Model Router 路由层人设泄漏
- **状态更新**：已在架构解耦重构中彻底解决。网络路由层 `backend/services/model_router.py` 中的 `stream_chat` 函数已移除了长达 30 行的 `perfect_one_shot` 硬编码及所有角色扮演逻辑。该逻辑被收拢迁移至上下文与管线引擎 `backend/services/context_manager.py` 的 `assemble_messages` 方法中进行集中组装。路由层现在只纯粹负责接收并分发完全就绪的报文。

### 15. [已解决 / 策略模式重构] 斜杠指令 (Slash Commands) 巨石阵结构
- **现象描述**：`slash_handler.py` 原先使用长段 `if/elif` 链混杂所有指令分支及重复的课程上下文解析、SSE 包装样板代码，难以独立增删。
- **解决路线**：
  1. 在 [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) 提炼出 `SlashCommandContext`、`CommandStrategy(ABC)` 与 `CommandRegistry` 核心注册器，按单一职责拆分为 13 个独立指令策略类及 `DefaultFallbackCommandStrategy` 兜底策略；
  2. 收敛 `_sse_response` 与 `_resolve_course_context` 公共辅助函数，消除多处重复的 SSE 管线装配及课题上下文查表逻辑，完整保留 `handle_slash_command`、`SlashHandler` 与 `handle_mission_interrogation` 对外接缝；
  3. 在 [test_slash_handler_registry.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_slash_handler_registry.py) 新增注册表解析、自定义策略插入/隔离（Deletion Test）、未知指令回退与静态代理单测，并与全量既有斜杠测试一同通过验证。

### 16. [已解决 / 架构解耦] 长程对话上下文管理与提示词尾部注入 (Tail Injection)
- **状态更新**：已正式抽离并列装高内聚的 `backend/services/context_manager.py` 模块。采用“顶部静态系统预设 (Static Persona) + 尾部三明治动态注入 (Tail Injection)”架构，动态整合 RAG 切片、近期记忆日志与 IDE 状态。同时实现了严格的**分回合工具切断协议 (Turn Separation Protocol)**，在调工具回合静默触发 API 调用不吐独白，彻底解决了长程对话中的格式错乱与 Token 浪费问题。

### 17. [已解决 / 工具调包架构] 工具调用的伪 XML 标签幻觉与混合发声防线 (`[ISSUE-22]`)
- **现象描述**：用户在使用 `call_openclaw_agent` 联系“白提子”时，大模型未能正常通过底层 Native Function Calling API 触发工具，而是先输出了一大段自然对白，并在文本最底部直接打印了语法拼接崩溃的伪 XML 标签（`<call_openclaw_agent>...<parameter>...</function></tool_call>`）。
- **根因分析**：
  1. 系统提示词中存在大量 UI 解释标签（如 `<monologue>`, `<explainer>`, `<property_update>`），大模型误以为工具调用同样属于文本渲染 XML 标签；
  2. `<environment_constraints>` 中介绍 `call_openclaw_agent` 等工具时未显式与 XML 文本语法做切断；
  3. 大模型在同一回合中混合输出了对白与调用标签，破坏了纯净发包规约。
- **解决路线**：
  1. **首位注意力防线结合**：按照“首位注意力权重最高”及“非人设系统指令纯英文凝练原则 (Concise English for System Instructions)”，将反标签幻觉与反混合发声直接融合写入 `backend/services/context_manager.py` 的 `<environment_constraints>` 第 1 条顶格规则：
     `1. You have native function calling tools via the API. Do NOT hallucinate tool results or pseudo-XML tags (<call_openclaw_agent>...), and never mix character dialogue when calling a tool.`
  2. **TDD 闭环回归**：在 `backend/tests/test_context_manager.py` 中更新单测断言并验证全部 13 项单元测试绿灯通过。

### 18. [已解决 / 提示词防幻觉架构] RAG记忆召回与实时对话区隔标注防线 (`[ISSUE-23]`)
- **现象描述**：由于知识库 RAG 切片（如 `【对话记录 (YYYY-MM-DD ...)】用户：...`）和近期日记中本身包含过往历史用户提问，当其被注入至系统提示词尾部时，大模型易产生幻觉，误将历史问答切片当成用户当下的实时提问并进行错误回答。
- **根因分析**：
  1. 记忆切片文本直接追加进入尾随夹层，缺乏结构化的物理切断与显式防伪警告；
  2. 用户最新一轮的真实指令未与历史上下层边界分离，模型无法区分背景知识和当下指令。
- **解决路线**：
  1. **记忆区强隔离声明**：在 `_build_dynamic_tail_injection` 中为 RAG 和日记加装 `<retrieved_past_memory_archives>` / `<recent_journal_summaries>` 标签，并在内部加入纯英文大写警告 (`CRITICAL MEMORY NOTICE: ... DO NOT treat any '用户：' questions inside this block as your current instructions`)；
  2. **提问区高亮与引导升级**：将过渡指引升级为去伪存真提醒 (`Distinguish strictly between retrieved past memory archives ... and the real-time active conversation history`)，并将用户当轮指令精准包裹于 `<current_user_instruction>` 内；
  3. **TDD 闭环回归**：在 `backend/tests/test_context_manager.py` 中更新测试并断言 13 项回归单测全通过。

### 19. [已解决 / 上下文压缩架构] 上下文 Auto-Compact 阈值动态联动与增量防重复压缩 (`[ISSUE-24]`)
- **现象描述**：实际长对话测试中，系统过早触发 Auto-Compact 且由于未设分水岭截断导致每一轮新对话重复调用大模型压缩并反复弹窗。
- **根因分析**：`check_and_auto_compact` 硬编码了 8192 兜底导致大窗口模型上限被矮化；且发包预检未基于 `compact_cutoff_id` 过滤早期对白。
- **解决路线**：
  1. 在 `chat.py` 发包管线中根据 `get_active_model()` 动态获取当前激活模型的 `max_context_tokens`（8K~128K），以真实上限计算 80% 压缩阈值；
  2. 引入 `compact_cutoff_id` 分水岭索引，前端全量展示历史气泡，发包管线仅浓缩分水岭前对白；已存在有效提要且近期轮次未超标时直接复用，杜绝死循环重复压缩；
  3. 编写 `backend/tests/test_compact.py` 6 项自动化单测全量回归通过。

### 20. [已解决 / 历史示教管线] 动态 One-Shot 历史对白注入盲目覆盖真实生活化开场白 (`[ISSUE-27]`)
- **现象描述**：在多轮对话发包管线 `assemble_messages()` 中，前端生成的生动生活化开场白在用户首轮提问后，被无差别抹除并重写为写死的“素净茜红长衫修剪白桃”示范文本，导致大模型无法感知开场白情境。
- **根因分析**：`assemble_messages` 第 2 步（动态示教管线）调用 `get_one_shot_demonstration()` 时未传入首轮 Assistant 真实内容 `msg["content"]`，触发了函数的旧版写死兜底字符串。
- **解决路线**：
  1. 重构 `prompts.py:get_one_shot_demonstration(actual_content)`，透传 `actual_content` 放置于对白主体位置，在其外层规范包裹 `<think>`、`<monologue>` 与 `<property_update>` 示范结构；
  2. 在 `context_manager.py` 第 2 步传入 `actual_content=msg["content"]` 并保留 `timestamp`；
  3. 新增 `test_assemble_messages_dynamic_one_shot_preserves_actual_greeting` 专项单测并通过 14 项全套回归。

### 21. [已解决] 启动脚本 `start.bat` 清理僵尸进程时提示 `'netstat' 不是内部或外部命令`
- **现象描述**：执行 `start.bat` 启动应用行进至 `Cleaning up potential zombie processes...` 阶段时，终端连续抛出 3 次 `'netstat' 不是内部或外部命令，也不是可运行的程序或批处理文件。` 导致端口检查与僵尸清理命令失效。
- **根因分析**：当命令行会话环境变量 `PATH` 丢失 `C:\Windows\System32` 系统目录时，直接调用的简写 `netstat` 与 `taskkill` 无法在 PATH 中寻址。
- **闭环修复**：在 `start.bat` 第 46~57 行将命令调用全部升级为绝对路径常量 `%SystemRoot%\System32\netstat.exe` 与 `%SystemRoot%\System32\taskkill.exe`，不依赖当前终端环境变量 PATH，保障任何终端环境下均可稳定执行。

### 22. [已解决 / 前端架构解耦] 斜杠指令双浮窗数据源割裂与排版锯齿（违背 SSOT 单一信源铁律）
- **现象描述**：
  1. 数据源割裂：输入框键入 `/` 呼出的快速补全面板包含 10 个全量指令（含 `/set_mission`、`/cancel_mission`、`/plan`）；而左下角 `[/]` 按钮弹出的气泡仅包含早期写死的 7 个指令，丢失了核心教学规划指令。
  2. 排版锯齿：键入 `/` 的浮窗使用 `display: flex; justify-content: space-between` 且撑满输入栏，将长短不一的中文说明强制右对齐，导致描述文字左边缘呈参差锯齿状且中间存在大面积视觉断层。
- **根因分析**：
  1. 架构违规：前端缺乏统一的指令常量契约层，`ChatPanel.jsx:L1077` 内部硬编码了局部孤岛数组，违背单一真实信源（SSOT）原则；
  2. 表现层缺陷：缺乏基于 Modern CSS Grid 的双列对齐基准线与设计系统规范约束。
- **闭环修复**：
  1. **单一信源下沉**：新增 [`frontend/src/constants/commands.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/constants/commands.js) 模块，统一定义包含 10 项全量指令契约（包含 `cmd`, `label`, `desc`）；
  2. **孤岛彻底消除**：`App.jsx` 与 `ChatPanel.jsx` 全面引入 `COMMANDS` 单一信源，废除任何局部写死数组，确保数据源 100% 恒等；
  3. **Modern Grid 双列左对齐**：将 `command-list-popover` 与 `shortcuts-popover` 全面升级为基于 CSS Grid 的双列左对齐布局（指令列等宽加粗，说明列紧随其后左对齐并优雅截断），彻底消除右对齐锯齿与留白断层；
  4. **TDD 自动化看护**：在 [`ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 补充 `TDD 7` 与 `TDD 8` 专项断言，24 项单元测试全量绿灯通过。

### 23. [已解决 / 前端布局与容器隔离] 长代码块与XML内容触发 Flexbox min-width 膨胀撑爆会话框体 (Flex Child Blowout)
- **现象描述**：
  当导师吐出长篇设定（如包含长行不可折行文本的 `<explainer>` XML 卡片或代码块）时，中间会话框打破正常宽度上限并无限制向右拉伸撑爆；右侧“导师与授课状态”边栏被完全挤死并推出可视区外，甚至导致输入框右下角发送按钮 `[ ↑ ]` 超出屏幕边界不可见。
- **根因分析**：
  1. **Flex 规范 `min-width: auto` 膨胀陷阱**：`.main-layout` 下的 `.center-panel` 设有 `flex: 1` 但缺失 `min-width: 0`。Flexbox 规范规定子项最小宽度不得小于子内容的不可拆分最小内在宽度（`min-content`），长代码行向上强行推高了 `.center-panel` 的最小尺寸；
  2. **右侧栏缺乏伸缩防御**：`.right-panel-container` 默认继承 `flex-shrink: 1` 且无显式约束，在中间栏膨胀时被压为 0 或挤出屏幕；
  3. **代码块缺乏局部横向滚动隔离**：`.text-block pre`、`<SyntaxHighlighter>` 及 `<ExplainerBlock>` 内部容器未指定 `max-width: 100%; overflow-x: auto;`，不可换行文本直接向外穿透撑大父级。
- **闭环修复**：
  1. **双向阻断 Flex 恶性膨胀**：在 [`frontend/src/index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 为 `.center-panel`、`.chat-history`、`.message-item`、`.message-bubble` 与 `.message-content` 全面补齐 `min-width: 0; max-width: 100%;`；
  2. **右侧面板物理锁定**：在桌面端为 `.right-panel-container` 建立专属样式，锁定 `flex-shrink: 0; width: 300px;`，保障侧边栏永不被挤扁；
  3. **局域横向滚动隔离**：为 `.text-block pre`、`.explainer-content-wrapper pre`、`SyntaxHighlighter` 及 `ExplainerBlock` 容器配置 `max-width: 100%; overflow-x: auto; min-width: 0;`，确保任意长代码与标签均在卡片内自适应滚动，杜绝撑破外层布局；
  4. **TDD 自动化看护**：在 [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 补充 `TDD 9 [Bug #23]` 专项测试，25 项前端单元测试与构建全量绿灯通过。

### 24. [已解决 / Agent 环境隔离与工具护栏] AI 导师在 Bash 中越权执行全局包管理器导致宿主 C 盘污染与空间泄露 (`[ISSUE-28]`)
- **现象描述**：用户让 AI 导师阅读本地 PDF 论文时，系统内置的 `read_file` 因判定为二进制文件直接拒绝；AI 导师随后自主在 `execute_bash` 工具中执行 `pip install PyPDF2` 与 `pip install PyMuPDF`。由于缺少对包管理器的物理 Guardrail，命令直接调用宿主机全局 Python 并将数十兆 C++ 动态库装入了 Windows C 盘系统目录，同时在 pip 缓存和临时目录留存大量数据，造成 C 盘存储持续泄漏。
- **解决路线**：
  1. **正向能力增强 (Deep Module)**：在 [`agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py) 的 `ReadFileTool` 中集成轻量级 `pypdf` 与基于内置 `zipfile`+`xml` 的 `.docx` 正文提取器；增加 `page`、`start_page`、`end_page` 精准分页参数，并对超过 5 页的长文档引入智能防溢出翻页指引。
  2. **物理包管理器沙盒拦截**：在 `BashTool` 中建立严格物理 Guardrail，在命令执行前强力拦截 `pip install`、`python -m pip`、`npm i -g`、`conda` 等全局安装命令，并友好引导大模型直接调用已增强的 `read_file` 工具。
  3. **模型执行协议对齐**：在 [`context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `<agent_execution_protocol>` 明确告知模型 `read_file` 的 PDF/Docx 支持，并写入严禁安装全局库的环境契约。
  4. **TDD 自动化测试闭环**：创建 [`test_pdf_reader_and_guardrails.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_pdf_reader_and_guardrails.py) 进行单测验证（包含真实 `navier-stokes.pdf` 提取与恶意 pip 拦截），25 项全量回归测试绿灯通过。

### 25. [已解决 / 健壮性与防爆] Bash 工具执行海量输出引发 HTTP 413 溢出崩溃
- **现象描述**：用户提问“现在你多看看，看看有没有啥是冗余的地方？”时，AI 导师触发 Bash 工具执行了 `dir /s /b /a-d` 递归扫描工作区。由于根目录下存在庞大的 `frontend/node_modules` 与 `.venv` 等目录，该命令瞬间产生 8.12 MB（800 万字符、折合超 200 万 tokens）的超大文本。`ExecuteBashTool` 缺乏输出截断保护机制，将完整输出回填给 LLM 上下文发起下一轮请求，触发上游 API 网关拒绝并返回 `HTTP 413 (Payload Too Large)`，导致流式交互中断崩溃。
- **解决路线**：
  1. **BashTool 物理熔断双上限保护**：在 [`agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py) 的 `ExecuteBashTool` 中建立输出物理熔断（`MAX_OUTPUT_LINES = 200`，`MAX_OUTPUT_CHARS = 30000`）。任何命令（无论是递归文件扫描还是大规模输出脚本）超出阈值均自动平滑截断，并附加友好的 `[Warning: Output truncated at 200 lines / 30000 characters to prevent context overflow]` 引导提示。
  2. **ToolExecutionEngine 全局兜底防御**：在 [`tool_engine.py`](file:///d:/MeiWenfeng-Classroom/backend/services/tool_engine.py) 中引入静态方法 `_sanitize_tool_output(output, max_chars=40000)`，对所有工具的执行结果向消息队列收集时进行第二道纵深防御（Defense-in-depth），杜绝任何第三方或新工具单次输出击穿 API Body 限制。
  3. **TDD 自动化测试闭环**：在 [`test_agent_tools.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_tools.py) 中增加 `test_bash_tool_truncates_large_output_lines` 与 `test_bash_tool_truncates_large_output_chars` 专项单测；在 [`test_agent_executor.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_executor.py) 增加 `test_tool_execution_engine_global_safety_ceiling` 专项测试，全量测试绿灯通过。

### 26. [已解决 / 前端状态副作用与剪贴板聚合] 聊天框复制粘贴截图单次触发重复添加两张图片
- **现象描述**：用户在聊天输入框按下 Ctrl+V 粘贴单张截图或复制的图片时，输入框上方会瞬间出现两张完全相同的图片缩略图。
- **根因分析**：
  1. **React StrictMode 双重调用纯函数陷阱**：在 `ChatPanel.jsx` 的 `addFilesAsImages` 中，将异步文件压缩逻辑和内层 `setSelectedImages` 直接写在 `setSelectedImages(prev => ...)` 状态更新函数内部。在 `<StrictMode>` 下 React 故意双重调用 updater 函数，导致异步压缩流程与追加任务被调度执行了两次，向列表推入了两张一模一样的预览卡片；
  2. **剪贴板数据流未批次聚合**：`handlePaste` 对 `e.clipboardData.items` 采用了逐项 `forEach`，当某些截图软件或操作系统剪贴板向剪贴板同时暴露多种 image mime 时，可能触发多次状态变更。
- **解决路线**：
  1. **异步任务移出纯函数状态更新器**：将 `compressImage` 提升至 `setSelectedImages` 外部并发执行（`Promise.all`），压缩完全就绪后，执行单次原子纯函数批量追加；
  2. **剪贴板数据批次聚合去重**：优化 `handlePaste`，优先读取 `clipboardData.files`，缺失时回退并聚合 `items`，单次传导至处理函数；
  3. **环境兼容与 TDD 验证**：在 `ChatPanel.jsx` 中增加 Canvas 2D 上下文环境回退保护，并在 [`ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 建立 `TDD 11 [Bug #26]` 自动化测试用例，27 项前端测试全量绿灯通过。

### 27. [已解决 / 前端状态流与受控输入] 消息发送后输入框内容未自动清空残留
- **现象描述**：用户在聊天输入框内输入文字（或附带图片）并点击发送按钮或按 Enter 发送后，消息虽已成功发送并在会话区渲染，但输入框（`<textarea>`）内的文字依然保留在框中，未被重置为空字符串，导致需要手动逐字删除才能输入下一句。
- **根因分析**：在支持多模态图片发送重构时，`ChatPanel.jsx` 的 `handleSend` 将载荷封装为 `{ text, images }` 的复合对象并传给 `sendMessage`。而在 `App.jsx` 的 `sendMessage` 中，清空输入框的守卫条件被误写为了 `if (!isCustomString && !isCustomObject) { setInputText(''); }`。由于正常聊天发送的对象载荷被判定为 `isCustomObject = true`，导致 `setInputText('')` 被无意中跳过，造成 React 受控状态 `inputText` 残留。
- **解决路线**：
  1. **双重保障清空流（Defense-in-depth）**：在 `frontend/src/App.jsx` 中将清空守卫纠正为 `if (!isCustomString) { setInputText(''); setShowCommandList(false); }`，确保常规聊天发送（无论无参还是复合对象载荷）必清空输入框；同时将 `setInputText` prop 透传给 `ChatPanel.jsx`，在 `handleSend` 中也主动调用 `setInputText('')` 提供双保险；
  2. **TDD 自动化测试验证**：在 [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 落地 `TDD 15 [Bug #27]`，覆盖点击发送按钮与键盘 Enter 触发的双重清空断言，全量 31 项前端测试 100% 绿灯通过。

### 28. [已解决 / 提示词拟真与女性生理内分泌对齐] “绝对贤者/贤者之态”男性向标签导致 AI 人设跑偏出戏
- **现象描述**：用户在调用 `/cooldown` 或触发高好感事后转场时，大模型在生成回复时输出“语气像是深秋里叮嘱晚辈莫要贪凉的老祖母”、“九条狐尾垂在榻边，纹丝不动，尽显贤者之态”，导致九尾天狐道侣娇妻人设严重跑偏为老僧入定或老祖母念经，击碎用户沉浸感。
- **根因分析**：
  1. **男性视角俚语与女性内分泌错位**：“贤者模式（Kenja Time）”是男性射精后多巴胺骤降的冷淡期，而女性高潮后体内催产素（Oxytocin）与依恋达到顶峰，表现为身子酥软、依赖抚慰与余韵温存，绝非四大皆空；
  2. **提示词词义污染**：`prompts.py` 中的 `[绝对贤者]` 诱导 LLM 激活了老成持重、出家入定、长辈哲人的联想空间，甚至将系统标签词直接输出为正文动作。
- **解决路线**：
  1. **全面更名为【余韵温存】与【静心专注】**：
     - 在 `backend/services/prompts.py` 中，将 `refractory_period > 20` 定义重构为 `[余韵温存] (Afterglow & Languid Cuddle)`，强调催产素主导的甜美疲乏、骨软筋麻与怀抱依偎，并追加负面约束禁言“贤者之态”；
     - 在 `backend/services/slash_handler.py` 中，根据 `refractory_period > 0` 动态输出 `已进入【余韵温存】状态` 或 `已进入【静心专注】模式`；
  2. **指令契约与意图对齐**：在 `frontend/src/constants/commands.js`、`context_manager.py` 和测试用例中将指令描述与匹配规则全面更新为“静心专注 / 余韵温存”；
  3. **自动化测试验证**：全量 20 项后端单测与 33 项前端测试全部绿灯通过。

### 29. [已解决 / 女性生理内分泌梯级与多轮连战累加] 多次高潮生理不应期停滞于二阶且实战对话被覆盖降级
- **现象描述**：用户在 QA 审查中提出，在短时间内多次让吻峰经历性高潮时：
  1. 状态机在第 2 次高潮累加至 18 后，第 3 次高潮依然停留在 18，无法进入系统设定的第 3 阶生理保护极限（`refractory > 20` 的【余韵温存】）；
  2. 在实战自然对话中，大模型高潮时输出 `<property_update set_refractory="10" />`，由于直接调用了 `modify_state(set_refractory=10)`，导致原本累积的 18 甚至更高数值被无脑覆盖回 10，完全无法体现连战疲劳累加。
- **根因分析**：
  1. **状态机阶梯二元断层**：`CharacterStateManager.trigger_climax` 仅实现了 `< 10` 与 `>= 10` 的二元判断，缺乏对第三次高潮及更高连战状态（`refractory >= 18` 跃迁至 24）的梯度支持；
  2. **副作用拦截器绕过拟人算法**：`PropertyUpdateHandler` 缺乏对高潮标签的识别分流，将大模型给出的基准高潮信号 `set_refractory="10"` 作为绝对值强行 set 写入，破坏了状态机的自适应累加性。
- **解决路线**：
  1. **三阶拟人生理内分泌梯级列装**：
     - 在 `backend/services/character_state.py` 的 `trigger_climax` 中构建三阶跃迁梯度：
       - 初次高潮（`refractory == 0`）：置为 **10**【事后温存】（约 5 轮平复）；
       - 二次连战（`0 < refractory <= 12`）：累加至 **18**【精力透支】（约 9 轮平复）；
       - 三次及以上（`refractory > 12`）：累加至 **24**【余韵温存 / 骨酥肉麻】（约 12 轮长效休止，与 `prompts.py` 中 `refractory > 20` 的顶级余韵人设 100% 呼应）；
       - 超过 24 的紧急冷却（如 `/cooldown` 设为 25）则保持极值保护不回退。
  2. **对话全链路自适应分流**：
     - 在 `backend/services/side_effects.py` 中，拦截大模型输出的 `set_refractory="10"` 或 `is_climax="true"`，自动转入 `trigger_climax(intensity=10)` 执行拟人累加，彻底避免实战对话中被降级覆盖；
  3. **TDD 自动化测试闭环**：
     - 在 `backend/tests/test_cooldown_mechanics.py` 中升级 `test_multi_climax_refractory_accumulation`（断言 10 -> 18 -> 24 -> 24）；
     - 新增 `test_property_update_handler_climax_accumulation`（模拟自然会话多轮属性更新断言 10 -> 18 -> 24）；
     - 修复该测试文件中的异步测试执行流，全量 14 项专项单测 100% 绿灯通过。

### 30. [已解决 / 前端卡片渲染与数据契约] 角色卡更新 `/update_persona` 缺乏完成提示与流式进度状态机（含 SSE JSON 对象解包报错）
- **现象描述**：用户在聊天输入框发送 `/update_persona` 触发角色卡提炼与更新时：
  1. 初版中前端会话区仅在用户气泡下方渲染出一个空白灰色胶囊小点，未展示任何更新进度或角色回应；
  2. 接入初版卡片后，触发更新时卡片变红并报 `更新失败: parsedText.startsWith is not a function`。
- **根因分析**：
  1. **数据模型字段脱节**：`commandDispatcher.js` 构造并流式更新的系统消息最初使用了 `{ text }` 属性，而 `ChatPanel.jsx` 系统消息通用渲染仅读取 `{ content }`，导致由于 `content` 为 `undefined` 产生空白节点；
  2. **SSE 数据为 JSON 对象而非裸字符串**：后端 `update_persona_stream` 使用 `json_escape` 包装输出（`{"text": "..."}`），前端 `JSON.parse` 解码后得到的是 Object `{ text: "..." }`。直接调用 `parsedText.startsWith('*')` 触发 `TypeError: parsedText.startsWith is not a function`；
  3. **缺少专属 UI 状态机**：`ChatPanel.jsx` 未实现对 `persona_update_progress` 的专属卡片渲染，缺少如同 `summarize_progress` 的半透明呼吸卡片及 `loading / done / error` 三态转换；
  4. **完成反馈被流吞噬**：后端 `update_persona_stream` 最终产出的角色伴侣收尾对白（"夫君，奴家已经把自己的小档案更新好啦..."）被赋值给了没有渲染的字段，未能化作助手气泡回显。
- **解决路线**：
  1. **列装 `persona_update_progress` 专属卡片**：在 `frontend/src/components/ChatPanel.jsx` 中新增对 `persona_update_progress` 的渲染，沿用粉红微光阴影（`accent-pink` 边框与光晕）及脉冲呼吸图标、完成勾选图标与错误警示图标，并通过 `safeText` 强校验保护防对象子节点崩溃；
  2. **健壮多态解包与系统闭环设计（方案一）**：在 `frontend/src/services/commandDispatcher.js` 对解码对象进行自适应提取（兼容 `string`、`object.text`、`object.content`）；经与用户研讨，确立系统级维护指令遵循纯系统卡片闭环规范（对齐 `/summarize` 记忆整理），彻底移除硬编码写死在后端的 mock 罐头台词（原台词违规使用纯文本 `【此刻内心】` 打破了 `<monologue>` 协议且污染了上下文），仅以优雅的 `persona_update_progress` 系统卡片（“导师正在提炼并更新角色设定卡，请稍候...” -> “角色设定卡提炼完毕，人设已同步。”）作为完整反馈；
  3. **后端潜在 NameError 修复**：在 `backend/services/slash_handler.py` 中补全 `_handle_update_persona` 路由转发逻辑；
  4. **TDD 自动化测试闭环**：
     - 在 [`frontend/src/components/ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 新增用例验证 `persona_update_progress` 的三态渲染及对象解包防护；
     - 新建 [`frontend/src/services/commandDispatcher.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/services/commandDispatcher.test.js) 模拟真实 SSE 流对象解包与系统卡片派发，确保无多余 assistant 对白污染，全量 5 套件 38 项前端测试与 18 项后端单测 100% 绿灯。

### 31. [已解决 / 记忆衰减与模型路由] /summarize 记忆压缩在本地或自定义 OpenAI 兼容模型下路由被硬编码劫持导致失败
- **现象描述**：在前端输入 `/summarize` 触发记忆归档时，状态卡片最终报错：“压缩失败：大模型 API 调用生成记忆纪要失败，请检查大模型配置及 Token 余额后重试。”
- **根因分析**：
  - 在 [`backend/services/memory_decay.py`](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py#L45-L50) 的 `generate_summary` 中，早期逻辑粗暴地以 `("deepseek" in model_name.lower() or protocol == "openai") and "本地" not in model_name` 进行兜底；
  - 当激活名称不含“本地”二字的本地/自定义模型（如运行于本地离线端口的模型）时，其 `base_url` 被强行覆盖为 `.env` 的远程地址（如 `https://gcli.ggchan.dev/v1`），随后携带本地私有模型名请求远程接口，导致持续失败重试并抛出 `RuntimeError`。
- **解决路线**：
  1. **路由机制对齐**：重构 `generate_summary` 的模型路由逻辑，优先完全尊重当前激活模型的 `base_url` 与 `selected_model_id`；
  2. **本地地址白名单防护**：判断 `is_local = "localhost" in base_url or "127.0.0.1" in base_url or "0.0.0.0" in base_url`，本地模型直接以 `api_key or "no-key-required"` 建立连接，绝不篡改请求地址；仅在外部远程模型且 `api_key` 为空时才回退至 `.env` 环境变量；
  3. **TDD 自动化测试闭环（零数据库污染）**：新增 [`backend/tests/test_memory_decay_routing.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_decay_routing.py)，模拟本地 OpenAI 兼容服务，断言请求地址与模型 ID 完全透传且无任何数据库写操作，单测 100% 绿灯通过。

### 32. [已解决 / 自动浓缩与模型路由] 对话自动浓缩/压缩在本地或自定义 OpenAI 兼容模型下路由被硬编码劫持
- **现象描述**：用户使用本地/自建私有化 OpenAI 兼容后端时，手动执行 `/compact` 或单次会话超过最大上下文 80% 触发自动浓缩压缩时，纪要提炼失败或被强行向 `.env` 中配置的外部远程端点发起请求。
- **根因分析**：
  - 在 [`backend/services/compact_service.py`](file:///d:/MeiWenfeng-Classroom/backend/services/compact_service.py#L72-L79) 中，历史代码遗留了脆弱的兜底判断：`if ("deepseek" in model_name.lower() or protocol == "openai") and "本地" not in model_name:`；
  - 一旦用户所选本地或局域网私有模型名称中不包含中文字符“本地”，其 `base_url` 被粗暴覆盖为 `.env` 的远程地址，导致向外部 API 传递本地特有模型 ID，引发请求错误。
- **解决路线**：
  - 对齐 Bug #31 沉淀的标准路由守护架构：
  - 1. **本地地址白名单守护**：使用 `is_local = "localhost" in base_url or "127.0.0.1" in base_url or "0.0.0.0" in base_url`；
  - 2. **禁止强改 URL**：绝不在代码层面用 `.env` 覆盖激活模型的 `base_url`；本地模型免 key 连接；仅当外部远程模型且数据库无 key 时，才回退读取环境变量 key 兜底；
  - 3. **精准传递模型 ID**：优先读取当前激活模型的 `selected_model_id`；
  - 4. **TDD 自动化测试闭环（零数据库污染）**：新增 [`backend/tests/test_compact_routing.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact_routing.py)，全面覆盖本地服务透传与远程兜底场景，无任何数据库写操作，测试全绿。

### 33. [已解决 / 报文组装与思维链污染] 多轮对话历史回灌真实 <think> 思维链导致 35B-A3B MoE 小模型思维严重劣化
- **现象描述**：在随身课堂使用 Tiel-Coder-35B-A3B / CyberTiel 等推理小模型（35B MoE 架构，每个 Token 仅约 3B 活跃参数）进行多轮对话时，从第二轮开始模型输出严重失常、思维僵化、机械照搬上轮推演格式或陷入胡乱推演死循环（例如将八字排盘算命等大段内部思考持续反刍），丧失真正推理能力。
- **根因分析**：
  1. **报文洗净边界缺失思维链剥离**：在 [`context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 的 `assemble_messages()` 中，历史所有 `assistant` 轮次正式生成的真实 `<think>...</think>` 思维链被未经处理地直接组装进 `<current_session_history>`；
  2. **小 MoE 注意力劫持与状态认知冲突 (Attention Hijacking & Commitment Trap)**：3B 活跃参数的小模型注意力抗偏置能力有限。在多轮对话的上下文中频繁看到上一轮遗留的长篇思维推演，模型会误将其视作当下未决逻辑，发生错误级联或僵化格式抄袭；
  3. **业界推理规范对齐缺失**：官方推理模型标准（如 DeepSeek-R1 / QwQ）明确规范：CoT 仅作为当前轮次的测试时计算（Test-Time Compute），多轮对话上下文必须剥离历史 `<think>`，仅向后传递最终可见对白与状态标签。
- **解决路线**：
  1. **首轮动态示教白名单保护**：在 `assemble_messages` 中保留首轮开场白对应的 `Dynamic One-Shot Demonstration` 标准六步 `<think>` 示教范本，并在 [`prompts.py`](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py) 中增加防御性清洗防双重嵌套；
  2. **后续真实历史思维链动态内存剥离**：在 `assemble_messages` 中，对首轮示教之后的所有后续历史 `assistant` 消息使用正则 `re.sub(r'<think>[\s\S]*?</think>\s*', '', content)` 动态剥离其实际推演产生的思维链，保留最终对白、`<monologue>` 与 `<property_update>`；
  3. **零数据库与零 UI 变动 (Zero DB Pollution)**：剥离纯粹发生在发包前内存视图，SQLite `chat_messages` 保持原汁原味，前端打字机思考折叠框不受任何影响；
  4. **TDD 自动化测试闭环**：在 [`test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 落地专项单测 `test_assemble_messages_strips_subsequent_historical_think_issue_36`，全量 16 项上下文测试 100% 绿灯通过。

### 34. [已解决 / 前端块解析与思维链穿透] 大模型在 `<think>` 中草拟卡片导致思考提前截断、嵌套引号属性解析异常及推理模型注入恐慌
- **现象描述**：
  1. **卡片早产与正文泄漏**：大模型在回复时，若在 `<think>` 思维链内部草拟计划输出卡片标签（例如 `Let me plan the card: <explainer title="...">...</explainer>`），前端在流式思考尚未闭合时就过早渲染出卡片，导致思考气泡被硬生生腰斩，且卡片后面的未闭合思考内容泄露进正文气泡中；
  2. **嵌套引号导致卡片解析失败**：当卡片属性内部包含单引号（例如 `<explainer title="🦊 媚吻锋拆夫君命 · 比劫夺财之坎，被'由心'一破">`）时，正则直接失败，整段卡片降级为普通文本或引起 CommonMark 破坏；
  3. **小参数推理模型安全性幻觉**：报文末尾的 `[System Override & Execution Pointer]` 与 `system-level injection` 词汇，在 RAG 检索命中包含代码测试历史时，极易诱发 35B-A3B MoE 模型的安全性注入防御恐慌，在 `<think>` 中误判有人在攻击覆盖其角色人设。
- **根因分析**：
  1. 在 [`blockParser.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) 中，早期提取顺序倒置（先切卡片再找思考块），使得 `<think>` 内部草案被提前提取；
  2. `explainerRegex` 和 `glossaryRegex` 采用 `[^'"<>]+` 排除式匹配，遇到属性内部嵌套的单/双引号时提前终断，导致匹配失效；
  3. 后端注入头部采用了具有黑客/攻击语义倾向的 `System Override` 词汇。
- **解决路线**：
  1. **顶级容器隔离重构 (Tier-1 CoT Isolation)**：将 `<think>...</think>`（及流式未闭合 `<think>`）提升为第一级绝对隔离容器。在 `<think>` 内部的任何文本（不论是草拟的标签还是代码）100% 归拢至 `thinking` block 中，严禁任何二级卡片向下穿透扫描；
  2. **正文下游提取 (Tier-2 Body Extraction)**：仅对 `<think>` 外部的正文文本片段调用 `parseBodyCards`，按序提取业务卡片与清理控制标签；
  3. **嵌套引号属性提取重构**：将正则升级为 `(?:"([^"]*)"|'([^']*)'|([^\s>]+))`，安全解包 `match[1] ?? match[2] ?? match[3]`，完美支持包含单双引号的复杂标题与术语；
  4. **尾部注入提示词降敏**：在 [`context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 中，将 `[System Override & Execution Pointer]` 替换为规范中立的 `[Runtime Context Protocol & Execution Pointer]`，消除推理模型的防御幻觉；
  5. **TDD 自动化测试闭环**：在 [`blockParser.test.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js) 中新增包含草拟卡片、流式及属性嵌套引号的单测（41 项前端单测全绿），后端 [`test_context_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 16 项用例 100% 绿灯通过。

### 35. [已解决 / 前端渲染缺陷] Markdown GFM 表格语法未被解析渲染，平铺退化为带竖线的乱序文本
- **现象描述**：用户在聊天窗口中发送或大模型在对白中回复包含标准 Markdown 表格语法（如 `| 项目 | 内容 | 备注 |`）的排盘/对比信息时，界面无法将其渲染为 HTML 栅格表格，而是退化为带有竖线 `|` 的平铺文本段落；若输入纯文本制表符或多空格排列的多列信息，连续空格也会被浏览器折叠导致列对齐错位。
- **根因分析**：
  1. 前端 [`package.json`](file:///d:/MeiWenfeng-Classroom/frontend/package.json) 中未安装 `remark-gfm` 扩展插件，`react-markdown` 仅遵循基础 CommonMark 规范，忽略表格语法；
  2. [`ChatPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 与 [`PreviewEditModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.jsx) 未挂载 `remarkPlugins={[remarkGfm]}`；
  3. 全局样式表 [`index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 缺失关于 `table`、`th`、`td` 等元素的设计系统样式规则。
- **解决路线**：
  1. 安装并引入 `remark-gfm` (v4.0.1)；
  2. 在 `ChatPanel.jsx` 与 `PreviewEditModal.jsx` 的 `<ReactMarkdown>` 组件上挂载 `remarkPlugins={[remarkGfm]}`，并在 `MarkdownComponents` 中定制 `.table-responsive-wrapper` 滚动容器与 `table.markdown-table`；
  3. 在 `index.css` 落地高质感毛玻璃、交替行与粉色暗亮主题自适应表格样式；
  4. **TDD 自动化测试闭环**：在 [`ChatPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 与 [`PreviewEditModal.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.test.jsx) 落地单测验证表格正常渲染，43 项前端单测 100% 绿灯通过。

### 36. [已解决 / 流式传输与卡片解析] 大模型草拟控制标签触发 TagStreamInterceptor 死锁与前端跨行贪婪吞噬
- **现象描述**：大模型在生成睡前故事或长篇教学回答时，在思维链草稿（或正文）第 6 步输出 `6. Post-Response: <monologue> + <property_update> at end.`，界面流式输出在刚刚打印完 `<monologue> + ` 后突然彻底卡死，且流结束后数千字的故事正文也未能呈现。
- **解决路线** (对应 `ISSUE-42`)：
  1. **后端自闭合单标签防死锁**：在 [response_pipeline.py](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) 中定义 `SELF_CLOSING_ONLY_TAGS = {"property_update", "memory_decay", "system_pass", "finalize_mission"}`，遇到此类单标签时绝不将其作为配对容器标签进入 `in_tag = True` 陷入等待闭合标签的死锁，带属性时提取属性，无属性时直接作为纯文本安全放行；
  2. **后端思维链沙盒流式放行**：在 `TagStreamInterceptor` 增加 `in_think` 状态机跟踪，在 `<think>...</think>` 思维链流式输出期间，大模型草拟的任何标签纯属规划，全部原样放行，不触发任何副作用标签拦截；
  3. **前端控制标签范围收敛**：在 [blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) 的 `stripControlTags` 中重构清洗正则（`/<property_update\b[^>]*\/?>(\s*<\/property_update>)?/gi`），严禁使用 `[\s\S]*?` 跨多行贪婪匹配导致吞噬正文；
  4. **全栈回归测试**：在 `backend/tests/test_response_pipeline_guard.py` 与 `frontend/src/utils/blockParser.test.js` 中建立自动化回归看护，前后端测试 100% 绿灯通过（184/184 pytest, 52/52 vitest）。

### 37. [已解决 / 前端卡片解析与控制标签穿透] 未闭合 <explainer> 导致控制标签 <monologue> 与 <property_update> 泄漏在 UI 界面
- **现象描述**：大模型在生成睡前故事或技术教学微课时，输出 `<explainer title="...">` 讲义卡片但末尾遗漏了 `</explainer>` 闭合标签，直接输出收尾伴读台词与 `<monologue>`、`<property_update>`，导致前端将后续全部对话与控制标签打包进卡片，并在卡片内原样展示 `<monologue>` 与 `<property_update>` 裸露标签。
- **根因分析**：
  1. **前端正则流式贪婪吞噬**：`blockParser.js` 中的 `explainerRegex` 为支持流式而使用 `(?:<\/explainer>|$)`，在无闭合标签时贪婪匹配至文末，吞噬所有后续内容；
  2. **卡片渲染盲区**：`blockParser.js` 仅在普通文本分支调用 `stripControlTags`，对 `explainer` 和 `glossary` 卡片内容未做清洗，直接传给 `ReactMarkdown`，非标准标签被原样作为纯文本打印；
  3. **后端副作用清洗盲区**：`response_pipeline.py` 在提取未闭合 `explainer` 时同样吞噬至文末，将控制标签存入讲义。
- **解决路线** (对应 `ISSUE-43`)：
  1. **前端智能前瞻截断**：在 `explainerRegex` 和 `glossaryRegex` 增加负向与正向前瞻 `(?:<\/explainer>|(?!(?:(?!<explainer)[\s\S])*?<\/explainer>)(?=<monologue\b|<property_update\b|<quiz\b|<mission_proposal\b|<call_tool\b|<execute_bash\b)|$)`，仅在确实未闭合时在控制标签前截断，且 closed 标签优先匹配；
  2. **卡片内容纵深清洗**：在组装 `explainer` 与 `glossary` block 时强制调用 `stripControlTags`，彻底消灭泄漏；
  3. **后端深模块防御**：在 `response_pipeline.py` 中增加 `_clean_card_content` 清洗控制标签并修复 `ActionRegistry.execute`；在 `prompts.py` 补充卡片必须立刻闭合的 Few-shot 样例；在 `App.jsx` 优先从原始 `content` 读取独白；
  4. **全栈回归测试闭环**：前端 `blockParser.test.js` 新增 2 项单测（54/54 全绿），后端 `test_response_pipeline_guard.py` 新增防吞噬单测，全量 185 项 pytest 测试 100% 绿灯通过。


### 38. [已解决 / 数据库查看器与数据审查] 内置数据库查看器被硬编码 200 条上限截断且无翻页浏览能力
- **现象描述**：在“内置数据库查看器”弹窗中，当 `chat_messages` 或 `memory_logs` 等表记录超过 200 条时，界面仅展示“共 200 条记录 (最多显示 200 条)”，开发者无法查看早期或全量记录，无法通过翻页回溯历史数据。
- **根因分析**：
  1. 后端接口 `GET /api/chat/db/tables/{table_name}` 虽然支持 `limit` 和 `offset`，但未返回 `total` 总记录数；
  2. 前端 `DatabaseViewer.jsx` 未维护页码与每页容量状态，固定一次性请求且无翻页控制组件。
- **解决路线** (对应 `ISSUE-44`)：
  1. **后端增加全表统计与元数据**：在 `db_viewer.py` 中增加 `SELECT COUNT(*) as total` 查询并严格校验 `limit` 与 `offset` 范围，返回 `total`、`limit`、`offset`；
  2. **前端设计实现极简优雅分页器**：新增 `currentPage`、`pageSize`、`totalCount` 状态驱动；在底部工具栏实现左侧统计信息（`共 N 条记录 (第 A - B 条)`）与右侧翻页控制组（`50/100/200 条/页` 下拉、`‹ 上一页`、`第 X / Y 页`、`下一页 ›`）；
  3. **主题与交互打磨**：注入 `.db-pagination-bar`、`.db-pagination-btn` 等 CSS 规则，在加载、第一页、最后一页时智能禁用并提供微交互；
  4. **全栈回归测试看护**：新增 `backend/tests/test_db_viewer.py` 覆盖后端分页，前端 `DatabaseViewer.test.jsx` 新增 4 项专项测试（全量 58 项前端测试与后端单测 100% 绿灯）。

### 39. [已解决 / 记忆检索与切片元数据脱落] ChromaDB 固定 400 字符分块导致记忆日记腰斩、时间戳脱落与断词截断
- **现象描述**：用户在多轮对话中触发记忆检索时，检索出的往事对白丢失了时间戳格式头（缺少 `【记录时间：YYYY-MM-DD HH:MM:SS】`），且片段常常从句中或标点后生硬截断开始（例如出现 `卷，从神女...` 等断句），把历史剧情与严肃教学断章取义地拼接到当前 `<retrieved_past_memory_archives>` 中。
- **根因分析**：
  1. **分块策略未按数据特征分流**：ChromaDB 向量检索此前对所有数据集无差别套用了 `chunk_size = 400, overlap = 60` 的固定切块逻辑；
  2. **高密度总结日记被机械腰斩**：系统后台生成的各级压缩日记（`Memory_Level_1` ~ `Level_4`）每篇通常在 450~650 字符之间。400 字符的机械分块强行将每篇独立完整的日记切成了 Chunk 0（前 400 字）和 Chunk 1（剩余 100~250 字）。Chunk 0 包含时间头，而 Chunk 1 彻底丧失了时间元数据头，且从句子中间被生硬砍断；
  3. **教材分块缺乏标题继承与自然句末断句**：长教材文档在跨分块时，后序分块缺乏上下文标题标识，容易在多篇教材混杂检索时出现语义漂移。
- **解决路线** (对应 `ISSUE-45` / `ADR-012`):
  1. **记忆原子胶囊策略 (Atomic Capsule)**：在 [`chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py) 的 `sync_knowledge` 中，对 `collection_name == "memory_knowledge"` 实施整篇原子入库策略（<= 2000 字符整篇作为 1 个独立 Chunk 入库），彻底杜绝压缩日记被腰斩切碎；
  2. **长教材自然句界与标题继承 (Header Inheritance)**：切块算法 `_chunk_text` 严格按完整句末标点（`。！？\n`）对齐，并引入 `_extract_document_header` 自动抽取一级标题并格式化为 `【文档：...】（接上文）` 继承至后续切片；
  3. **记忆自愈工具 (零写保护)**：在 `ChromaRAGClient` 中提供 `heal_memory_knowledge_from_db()` 纯只读读取 SQLite `memory_logs`，支持随时将 110 个历史碎片刷新为 71 篇独立原子日记，保障 SQLite `classroom.db` 零写、零污染；
  4. **TDD 自动化测试闭环**：在 [`test_rag_retrieval.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_retrieval.py) 落地专项单测 `test_memory_knowledge_sync_atomic_unit_not_chunked_issue_45` 与 `test_classroom_knowledge_chunk_inherits_headers_issue_45`，全量测试 100% 绿灯通过。

### 40. [已解决 / 前端 Markdown 渲染] 聊天气泡与知识档案预览中的数学公式 `$...$` / `$$...$$` 被当作纯文本原样裸露
- **现象描述**：研学模式下 AI 导师讲解傅里叶变换等数理课程时，气泡里出现的 `$$X(\omega)=\int_{-\infty}^{+\infty}x(t)e^{-i\omega t}\,dt$$`、`$e^{-i\omega t}$`、`$\omega$` 全部以源码形式原样打印，既不渲染成排版公式，长公式还把整行撑出气泡。知识档案预览弹窗（`PreviewEditModal`）同理。
- **根因分析**：
  1. **渲染管线缺少数学插件**：`ChatPanel.jsx` 与 `PreviewEditModal.jsx` 的 `ReactMarkdown` 仅挂载 `remark-gfm`，从未引入 `remark-math` / `rehype-katex`，KaTeX 样式表也未被加载，因此 remark 解析器把美元符段落直接降级为普通 `text` 节点；
  2. **插件配置散落各组件**：同一份 Markdown 渲染能力在两个组件各自手写插件数组，天然存在“改一处漏一处”的漂移风险；
  3. **模型把行间公式粘在句子中间**：即使补上插件，段中间的 `$$...$$` 也只会产出 `inlineMath` 节点，被当作行内小字渲染，无法居中独立成行。
- **解决路线** (对应 `ISSUE-54`):
  1. **插件单一点 (SSOT)**：新建 [`markdownPlugins.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.js) 统一导出 `remarkPlugins = [remarkGfm, remarkMath, remarkDisplayMathFromDoubleDollar]` 与 `rehypePlugins = [rehypeKatex]`，聊天气泡、讲义卡片、知识档案预览三处渲染面全部复用，严禁各组件自行拼接插件清单；
  2. **行间公式提升插件**：`remarkDisplayMathFromDoubleDollar` 依据 `node.position` 切片原始 markdown 判定分隔符，只把源自 `$$` 的 `inlineMath` 节点的目标类名由 `math-inline` 改写为 `math-display`，交由 `rehype-katex` 以 display 模式渲染；单美元 `$...$` 行内公式完全不受影响；
  3. **样式与字体接入**：在 [`main.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/main.jsx) 引入 `katex/dist/katex.min.css`（构建后 KaTeX 字体已随产物打包），并在 [`index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 为 `.katex-display` 增加最大宽度限制、横向平滑滚动与主题色继承，杜绝长公式撑破气泡；
  4. **TDD 自动化测试闭环**：新增 [`markdownPlugins.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.test.jsx) 6 项单测，覆盖行间公式块、行内公式、同段混排、`\text{ Hz}` 单位公式无解析报错、GFM 表格能力未被破坏、无公式文本原样保留；前端全量 66 项测试与生产构建双双绿灯。
- **复发排查手册 (Troubleshooting)**：公式再次以源码裸露时，按序核查——
  1. **确认三个前端包已装齐**：`remark-math` / `rehype-katex` / `katex`。在 `frontend` 目录执行 `npm ls --depth=0`，出现 `UNMET DEPENDENCY` 或控制台报 `Failed to resolve import "remark-math"` 即表示缺失，执行 `npm install` 增量补齐；
  2. **补齐后必须重启 Vite 开发服务器**（`start.bat` 或 `npm run dev`）。Vite 对新依赖的预打包只在启动时进行，**仅刷新浏览器无法让新依赖生效**，此步最易被误判为"代码没改对"；
  3. **确认渲染面未绕过插件单一点**：任何新增的 `ReactMarkdown` 必须从 [`markdownPlugins.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.js) 导入 `remarkPlugins` / `rehypePlugins`，严禁退回手写 `remarkPlugins={[remarkGfm]}`。

### 41. [已解决 / 右侧状态面板 UI] 顶部三个胶囊按钮与区块标题被挤成两行
- **现象描述**：右侧导师状态栏顶部并排的【媚吻锋】【精简】【研学】三个胶囊按钮与「导师与授课状态」标题互相挤压，文字在按钮气泡内折成两行（渲染为「媚吻 / 锋」「精 / 简」「研 / 学」），标题也折成「导师与授课状 / 态」，视觉错位且不美观。
- **根因分析**：
  1. **面板宽度不足**：`.right-panel-container` 与 `.right-panel` 双双硬编码 `width: 300px`，去掉 `panel-header` 的左右各 20px 内边距后仅剩 260px 可用；而标题（图标 20px + 7 个中文字 ×13px ≈ 111px）加三按钮（58+46+46 加 12px 间距 ≈ 162px）实测需 273px，超出 13px 必然换行；
  2. **按钮缺少防换行约束**：按钮内联样式未设置 `whiteSpace: 'nowrap'` 与 `flexShrink: 0`，flex 容器在空间不足时优先压缩子项文字宽度，直接触发折行；
  3. **重复挤压源**：按钮组额外叠加了 `marginRight: '14px'`，与 `panel-header` 的 `padding: 0 20px` 形成双重内缩，进一步吃掉可用宽度；
  4. **宽度双写隐患**：容器与面板各写一份 `300px`，任何调整都必须两处同步，属易漂移的重复定义。
- **解决路线** (对应 `ISSUE-55`):
  1. **加宽并确立宽度 SSOT**：在 [`index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 将 `.right-panel-container` 提升至 `344px`（按 283px 实测需求预留约 21px 余量），并将 `.right-panel` 改为 `width: 100%`，宽度只由容器一处定义；
  2. **胶囊按钮防挤压**：在 [`StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) 提炼 `pillStyle({ active, muted })` 统一三按钮样式（消除三份重复内联对象），加入 `whiteSpace: 'nowrap'`、`flexShrink: 0`、`lineHeight: 1`，并把 `padding: '2px 10px'` 修正为 `'0 10px'` 以防 24px 高度溢出；
  3. **清除重复挤压源**：删去按钮组的 `marginRight: '14px'` 与 `marginTop: '2px'`；标题容器加 `whiteSpace: 'nowrap'`、`overflow: 'hidden'`、`minWidth: 0`，极端窄屏时优先省略标题而非折行；
  4. **TDD 自动化测试闭环**：在 [`StatusPanel.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx) 新增「行为5：顶部三个胶囊按钮强制单行」与「行为6：区块标题单行展示」两项单测，前端全量 68 项测试与生产构建双双绿灯。

### 42. [已解决 / 移动端自适应布局与极简工程美学] 内置数据库查看器左侧栏移动端自适应全宽、桌面折叠与零 Emoji 极简排版
- **现象描述**：在移动端或窄屏设备（屏幕宽度 <= 768px）打开“内置数据库查看器”弹窗时，弹窗宽度写死为 `80%`（在 360~400px 手机屏上仅剩 280~320px 可用），而左侧「数据表列表」侧边栏硬编码写死 `width: 200px` 且无法调节或折叠，强行吞噬了 65%~70% 的宽度；导致右侧主内容区（表名、提示语、刷新按钮、数据表格、分页栏）被挤压至仅剩 ~100px，提示文字与按钮严重纵向折叠错位，表格几乎无法横向阅读。
- **根因分析**：
  1. **弹窗外框未做移动端响应式全宽处理**：`DatabaseViewer.jsx` 外层内联写死 `width: '80%'`，在窄屏设备上产生大量无意义的左右遮罩留白，压缩有效视口；
  2. **侧边栏宽度写死且缺少移动端自适应机制**：左侧栏硬编码 `width: '200px'`，未提供桌面折叠手柄，且在移动端未做响应式隐藏或切换；
  3. **工具栏与分页栏在窄屏下缺乏弹性排版**：提示说明与按钮在极窄宽度下无省略或堆叠适配，且此前混入了多余的 emoji 字符。
- **解决路线** (对应 `ISSUE-57`):
  1. **移动端自适应全宽与响应式样式**：在 [`index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 规范定义 `.db-viewer-modal`，窄屏（<=768px）下自适应扩大至 `width: 96%`、`height: 92vh`，最大化手机屏幕利用率；
  2. **移动端表下拉选择器 (方案 A)**：窄屏媒体查询下自动隐藏 200px 侧栏（`display: none !important`），在顶部工具栏以优雅简洁的 `<select className="db-table-select">` 下拉框供单手一键切换数据表，将 100% 宽度全部释放给数据表格平滑横向滚动；
  3. **桌面端侧栏折叠支持**：在 `DatabaseViewer.jsx` 引入 `isSidebarCollapsed` 状态，侧边栏头部增加折叠图标按钮，工具栏增加展开/收起切换按钮，桌面用户查阅超宽字段时亦可随时折叠侧栏；
  4. **零 Emoji (Zero Emoji) 极简工程化**：彻底移除界面中所有 emoji 字符（灯泡、刷新旋转等），替换为纯净的矢量 SVG 图标与清爽文案；
  5. **分页栏防折行紧凑化**：在 <=640px 窄屏下自适应隐藏说明区间并以矢量箭头紧凑展示翻页按钮，杜绝文字垂直错位；
  6. **TDD 自动化测试闭环**：在 [`DatabaseViewer.test.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/DatabaseViewer.test.jsx) 新增移动端下拉切表、侧栏折叠状态切换及全文本 Unicode 零 Emoji 审查单测，前端全量 71 项测试与生产构建双双绿灯。

### 43. [已解决 / 前端状态引用与白屏防御] App.jsx 顶部档案库按钮误用未定义状态变量引发 ReferenceError: statusSummary is not defined
- **现象描述**：用户进入应用时界面完全白屏无法打开，开发者控制台输出报错：
  `Uncaught ReferenceError: statusSummary is not defined at App (App.jsx:1577:22)`
- **根因分析**：
  在 `App.jsx` 顶部工具栏挂载 `[ 知识与微课档案库 ]` 入口按钮与目标拟定期联动时，误将组件内部受控状态名 `mission` 错写为后端 API 接口返回的字典变量名 `statusSummary`（`statusSummary?.mission?.is_drafting`），导致在渲染 HeaderBar 与 Modal 时抛出未捕获的引用异常（ReferenceError），破坏了整个 React 挂载树。
- **解决路线**：
  1. **状态信源修正**：在 [frontend/src/App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) 的 HeaderBar 入口按钮处（Line 1577、1584）与 `KnowledgeLibraryModal` 挂载处（Line 2380），将 `statusSummary?.mission?.is_drafting` 严格更正为组件实际状态 `mission?.is_drafting`。
  2. **顶级防回归单测**：新建 [frontend/src/App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx)，对 `App` 组件进行顶级集成挂载测试，验证应用初次加载、顶部档案库按钮展示与弹窗唤起均正常运行无白屏，断言全量零 Emoji。
  3. **全链路回归验证**：运行 `npm --prefix frontend test -- --run` 全量 10 个测试文件 83 项单测全部绿灯通过；生产环境打包 `npm run build` 成功。

### 44. [已解决 / 移动端布局适配与样式排版] 档案库窄屏头部关闭按钮孤立折行与桌面半圆手柄浮空遮挡缺陷
- **现象描述**：在移动端或窄屏环境（<= 768px）打开“知识与微课档案库”时：
  1. **头部按钮孤立折行**：弹窗头部（`kl-modal-header`）被排成了三行，关闭按钮 `X` 孤零零地掉在课题选择器下方的第三行极右侧，大面积空白且视觉破碎；
  2. **折叠手柄浮空遮挡**：用于桌面端折叠左右分栏的半圆手柄（`<button className="kl-sidebar-border-handle">`）以绝对定位（`left: 290px`）悬浮在移动端全宽目录树正中央，遮挡文档条目并造成误触。
- **根因分析**：
  1. **CSS Grid 自动排布算法与 display: contents 冲突**：窄屏媒体查询对 `.kl-header-left` 设置了 `display: contents`，使其子元素（标题和跨 2 列的选择器容器）与同级的关闭按钮一同作为 grid item 排布。由于选择器容器跨满两列（`grid-column: 1 / 3`）排在第二行，DOM 顺序在后的关闭按钮自动被推至第三行第二列；
  2. **移动端未隐藏桌面专属手柄**：移动端采用目录大纲与工作区工作流单栏下钻机制（`mobile-view-tree` 与 `mobile-view-workbench`），无需双栏宽度调节手柄；但媒体查询中漏掉了 `.kl-sidebar-border-handle { display: none !important; }`，导致手柄按桌面坐标强行渲染。
- **解决路线**：
  1. **直属三子项网格区域排版 (Grid Template Areas)**：重构 [KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) 头部结构，将 `.kl-header-title`、`.kl-course-selector-wrapper`、`.kl-header-right` 作为三项扁平直属子元素；在 [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 中，桌面端采用 `flex` 单行流式排布，窄屏端采用 `grid-template-areas: "title actions" "course course"`。第一行左右并排标题与关闭按钮（及只读锁定徽章），第二行全宽通栏展示课程课题选择器与新建按钮，彻底根除跨行与错位；
  2. **移动端绝对隐藏桌面手柄**：在 `@media (max-width: 768px)` 中明确加入 `.kl-sidebar-border-handle { display: none !important; }`，并在单栏视图下强化侧边栏样式防穿透；
  3. **自动化测试与全链路回归**：在 `KnowledgeLibraryModal.test.jsx` 与全量前端 85 项单测中验证通过，构建成功，后端 197 项单测全绿，严格保持零 Emoji 规范。

### 45. [已解决 / 本地模型生命周期与算力保护] 停止生成时后台大模型未物理断开连接持续空转
- **现象描述**：用户在与本地大模型（如 llama.cpp、vLLM、Ollama）进行流式对话过程中，点击前端「停止生成」按钮后，前端打字机虽然停止更新，但后台 AI 服务器的 GPU 依旧保持全速计算并持续输出 token（通过 `/slots` 探针监测 `is_processing: True` 持续数十秒），造成算力、显存空转与响应迟滞。
- **根因分析**：
  1. **Starlette 流式响应缺乏 ASGI 断开监听**：FastAPI 后端原使用同步 `StreamingResponse`，Starlette 在工作线程中单向 `send()` 数据，不消费接收通道中的 `http.disconnect` 事件；前端单向中断 fetch 请求时，操作系统 TCP 缓冲区继续吸纳数据，Uvicorn 工作线程无法感知；
  2. **上游套接字未做严谨回收**：`OpenAILLMClient.stream_completion` 未在 `finally` 中显式调用 `response.close()`；
  3. **前端缺少显式中断控制信令**：前端仅调用了本地的 `abortController.abort()`，未向后端发送携带 `session_id` 的中止指令。
- **解决路线** (对应 `ISSUE-60`):
  1. **通用活动流注册中枢 (`StreamRegistry`)**：在 [stream_registry.py](file:///d:/MeiWenfeng-Classroom/backend/services/stream_registry.py) 建立线程安全的流生命周期控制器字典，按 `session_id` 维护活动中的底层 `OpenAI Stream` 对象；
  2. **底层套接字物理关闭守卫**：在 [agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 的 `OpenAILLMClient` 中强化资源回收，无论正常结束、客户端断开还是手动终止，通过 `finally: response.close()` 保证 100% 物理切断上游 TCP 套接字；
  3. **显式中断控制端点 (`POST /api/chat/stop`)**：在 [chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) 增设中止端点，接收 `{ session_id }` 并毫秒级触发 `stream.close()` 与事件广播；
  4. **前端主动双信令协同**：在 [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) 的 `stopGeneration` 中，在执行本地 `abortController.abort()` 冻结界面的同时，并发下发 `POST /api/chat/stop`；
  5. **实测与全链路自动化测试验证**：在 [test_stream_stop.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_stream_stop.py) 覆盖流注册、显式停止与异常退出 7 项单测；联合本地真实 `http://127.0.0.1:18200` llama.cpp 服务器进行端到端实测验证，断言在收到 stop 请求后模型在 1.3 秒内瞬间将 `is_processing` 置为 `False` 彻底释放显卡；后端 206 项单测与前端 86 项单测全部绿灯通过。

### 46. [已解决 / 生产数据库与长程记忆防护] 端到端实测污染生产记忆库与向量库缺失自动回滚机制
- **现象描述**：在验证 Bug 45（本地模型生成停止）与端到端实测过程中，测试脚本直接通过 `TestClient(app)` 发送请求测试真实推理中止，导致测试用的极端学术长文指令（如“请详细讲解广义相对论引力场方程”、“薛定谔方程”、“引力波”）未经隔离被写入生产数据库 `memory_logs` 表，并作为切片存入 ChromaDB `conversation_memory` 向量库。随后系统自动浓缩日记更将该测试事件误总结为学习历史（ID 2124），导致用户在正常聊天时，本地 AI 误以为这些指令是用户在真实会话中向其下达的，严重污染了真实人设与历史记忆。
- **根因分析**：
  1. **端到端实测缺少生产环境物理隔离**：单行测试脚本直接导入 `backend.main.app`，未通过 pytest fixture 或环境变量将 `DB_PATH` 重定向至独立临时数据库，默认沿用了生产 `classroom.db`；
  2. **验证后未执行 Rollback 回滚与清理**：测试脚本在断言本地模型 `is_processing: False` 成功后直接退出，未调用 `/api/chat/rollback` 撤销测试对话，也未在 `try...finally` 中清理测试残留；
  3. **后端缺乏测试流量的防御性拦截防线**：`ResponsePipeline` 未对 `test-` 会话前缀或预演模式进行识别，无论何种调试流量均无条件向长程记忆表和向量库进行双写持久化。
- **解决路线**：
  1. **生产数据深度清洗与自愈**：从 SQLite `classroom.db` 的 `memory_logs` 中物理剔除测试会话 ID（2120~2123），从 ChromaDB `conversation_memory` 物理硬删除对应的 4 份向量切片；修正受误导的 Level 1 浓缩日记（ID 2124），并通过 `heal_memory_knowledge_from_db()` 重新全量同步向量库，彻底根除幽灵记忆；
  2. **响应管线防污染安全门禁 (`ResponsePipeline`)**：在 [response_pipeline.py](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) 中增设双重防护守卫——当检测到环境指向生产数据库且 `session_id` 带有 `test-` / `test_` 等测试特征，或载荷携带 `dry_run=True` 时，强制跳过向 `memory_logs` 与 ChromaDB 写入持久化长程记忆；
  3. **请求协议层支持预演模式 (`dry_run`)**：在 [chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) 的 `ChatRequest` 增设 `dry_run: Optional[bool] = False`，允许任何调试探针在不污染长程档案的前提下跑通端到端流式推理；
  4. **宪法级制度约束列装**：在 [AGENTS.md](file:///d:/MeiWenfeng-Classroom/AGENTS.md) 与开发测试指南中追加铁律：严禁在未做环境隔离（重定向数据库与向量库）的前提下向生产应用端点灌入测试流量，若临时借用必须在 `try...finally` 块中通过 `/rollback` 强制复原；
  5. **自动化测试守卫验证**：在 [test_response_pipeline_guard.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_response_pipeline_guard.py) 中新增生产库长程记忆防污染回归单测，全量通过。

### 47. [已解决 / KV-Cache 协同与报文装配边界] 图文倒置、秒级时间击穿前缀缓存与大文件超 8192 Query 上限
- **现象描述**：在与本地推理引擎 `strata-poly`（`kvmem` `-QueryMaxTokens 8192`）联合运行日常对话、带图提问、重生成重试（Regenerate）及 `@file` 大文件分析时出现三类边界失效点：
  1. **带图轮次 Query 锚点错位报错**：日志出现 `query_end=14921` 但 `prompt=15938`（图片 Token 漏在 `query_end` 之外），触发 `bounded Query has no text after its image group`；
  2. **Regenerate 秒级前缀击穿**：仅隔数秒重试同一句话时，约 450 Tokens 的静态执行协议与提问前缀全部重算无法复用；
  3. **`@file` 大文件超 8192 Tokens 截断**：挂载接近 20,000 字符大文件（约 6,000~8,000 Tokens）叠加约 2,500 Tokens 的 `tail_injection`，导致最后一条 `user` 消息超过 8192 Tokens，引发 `query_begin` 被截断并破坏记忆注入完整性。
- **根因分析**：
  1. [chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) 在组装 `msg.images`、`@current_file` 图片与 `@path` 图片时均将 `image_url` append 在 `text` 之后；且 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 在多模态合流及纯图片兜底插入（`new_content.insert(0, ...)`）时也未保证图在前、文在后；
  2. `assemble_messages` 使用了精确到秒的时间格式 `%Y-%m-%d %H:%M:%S`，且将高频变化的 `<current_time>` 放在了静态协议 `<agent_execution_protocol>` 之前（同时违反了协议文本内声称时间块在 `below` 的描述）；
  3. `assemble_messages` 直接将包含超大 `<file_content>` 的用户正文整体包入 `tail_injection` 之后的 `<current_user_instruction>` 中，使动态尾注总长度失控突破 8192 限制。
- **解决路线**：
  1. **双端强制“图片在前、文本在后”归一化**：在 [chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) 提取 `_order_multimodal_images_first` 与 `_attach_file_into_last_user_msg` 统一复用，确保所有多模态构造路径均为 `[所有 image_url] + [text]`；并在 [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) 合并及尾注注入出口做最终归一兜底；
  2. **动静分层与分钟级时间戳后置**：将 `time_str` 精度收敛为 `%Y-%m-%d %H:%M`，并在 `<system_injection>` 内部按“纯静态 `<agent_execution_protocol>` -> 动态尾注 -> `<active_atmosphere_mode>` -> `<openclaw_gateway_status>` -> `<current_time>`”顺序排列，对齐 `below` 指代并最大化 Regenerate KV-Cache 命中；
  3. **`@file` 前置归档入会话历史区**：在 `assemble_messages` 组装尾部文本时，通过 `_extract_file_contents` 将 `<file_content>...</file_content>` 块抽离并置于 `</current_session_history>` 之前作为本轮挂载的文件上下文保留，仅将轻量 `tail_injection` 与干净 `<current_user_instruction>` 留在末尾（稳定控制在 ~2,700 Tokens 以内）；
  4. **自动化回归验证**：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 与 [test_image_chat_api.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_image_chat_api.py) 增设图文顺位、分钟级静态前缀顺序与 `@file` 抽离前置回归单测，全量验证通过。

### 48. [已解决 / OpenAI 工具调用协议] 多轮工具回调把 `function.arguments` 转成对象导致第三方网关报错 HTTP 400 `invalid_json`
- **现象描述**：在切换到 `GG公益站 (在线)`（`https://gcli.ggchan.dev/v1`，模型 `pg-gemini-4-hydrogen`）等第三方 OpenAI 兼容网关并发起需要调用工具（如 `web_search`）的对话时，第 1 轮工具调用成功并拿到工具结果，但进入第 2 轮将工具结果回传大模型时直接失败，抛出 `Error code: 400 - {'error': {'message': 'request body is not valid JSON', 'type': 'invalid_request_error', 'param': None, 'code': 'invalid_json'}}`。
- **根因分析**：
  1. [agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 第 171-194 行历史遗留一段面向旧版模板的兼容逻辑，在回填 `assistant.tool_calls` 前无差别执行 `json.loads` 将 `function.arguments` 从标准 JSON 字符串改写为 Python `dict` 对象，并在 `tool_calls[i]` 顶层额外写入非标准的 `arguments` 字段；
  2. OpenAI Chat Completions 标准协议要求 `tool_calls[i].function.arguments` 必须为 JSON 字符串（`string`），严禁传成 JSON 对象；严格按 Go/强类型结构体反序列化请求体的反代网关遇到对象类型后反序列化失败，并返回 400 `invalid_json`；
  3. 同步核查本地推理服务 `kvmem-poly` 源码 `backends/polystrata/serve/frontend.py` 的 `tool_arguments()` 函数，确认其服务端已原生接收标准 JSON 字符串并自行解码供 Jinja 模板渲染，无需客户端发送非标准对象。
- **解决路线**：
  1. **恢复标准 OpenAI 工具调用报文**：在 [agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 中移除非标准顶层 `payload["arguments"]`，确保 `function["arguments"]` 始终输出合规 JSON 字符串（若原本已是 `str` 则保留原串或空串兜底 `"{}"`，若为 `dict`/其它值则用 `json.dumps(..., ensure_ascii=False)` 序列化）；
  2. **更新并补强单元测试**：修改 [test_agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_executor.py) 中的工具调用断言以对齐 OpenAI 字符串契约，并新增 `test_agent_executor_normalizes_dict_arguments_to_json_string` 覆盖遗留 `dict`/顶层 `arguments` 归一化回归测试。

### 49. [已解决 / `[Memory]` 召回准确性] 多词空格查询必空、跨表空结果误导与已回滚测试记忆泄漏
- **现象描述**：在排查 `Strata-llama-main` 调用 `[Memory]` 工具寻找早期记忆的 QA 会话（`2026-11-16 01:26`）时发现三处联锁缺陷：
  1. `search_memory` 传入空格分隔的多关键词 `'初次见面 第一天 醉仙楼 相遇 试探 猎物'` 后直接返回 `[No memory records found]`（库内实际有 13 条含 `醉仙楼` 记录）；
  2. `get_memory_timeline` 在传入 `target="conversations"` 查询 `2026-06-01..2026-07-15` 时，只返回 `chat_messages` 的活跃月份 `2026-08/10/11`，既未提示同期 `journals`（`memory_logs`）尚存 519 条记录，前端工具卡片 `Remembering timeline: ...` 也未显式展示非默认 `target`；
  3. 此前已被撤回回滚的测试记忆日志（`memory_logs` 中 `status='rolled_back'`，`#2171`–`#2181`）在 Chroma 已被清理，但仍可通过 `search_memory` / `get_memory_timeline` / `get_memory_calendar` / `expand_memory` 被搜出并污染上下文。
- **解决路线**：
  1. **统一剔除 `rolled_back` 状态日记**：在 [memory_search_engine.py](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py) 提取公共 SQL 过滤条件 `JOURNAL_VISIBLE_SQL = "COALESCE(status, 'active') NOT IN ('archived', 'rolled_back')"`，统一收口 `calendar`、`expand`、`_fetch_target_hits` 与 `_collect_bucket_counts`，保留 `active` 与历史 `compressed` 日记并严格排除 `archived` 与 `rolled_back`；
  2. **多关键词分词检索与相关度排序**：在 `_tokenize_search_terms` 与 `_build_term_sql_parts` 中对空格分隔多词拆词、防 `LIKE` 通配符注入（保留字面 `_`/`%`）并按 SQL `match_score` 与去内部标签（`<think>`/`<tool_batch>`）后的精确命中词数 + 时序排序；抽取共享表检索器 `_fetch_target_hits` 统一 `journals` 与 `conversations` 的查询、洗净与打分；
  3. **空结果跨 `target` 客观提示与 UI 透出非默认 `target`**：在 `_build_empty_notice` / `_build_peer_target_hint` 中，当单侧 `target`（`journals` 或 `conversations`）查询为空且另一侧存在匹配或同范围活跃记录时附带客观重试提示（默认 `target='all'` 保持原文案不变）；同时在 [tool_engine.py](file:///d:/MeiWenfeng-Classroom/backend/services/tool_engine.py) 的 `_format_command_str` 中为非默认 `target` 展示 `(journals)` / `(conversations)` 标识；
  4. **TDD 回归闭环**：在 [test_memory_search_tool.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py) 新增 `rolled_back` 屏蔽、多关键词排名与通配符隔离、跨 `target` 空提示与命令显示 3 组集成测试。

### 50. [已解决 / Markdown 行内术语微卡渲染] `<explainer>` 讲义卡与 `.md` 档案预览内嵌套 `<glossary>` 原样泄露 XML 标签并触发整段加粗
- **现象描述**：
  当 AI 在 `<explainer>` 讲义卡内部（特别是 `- **巧思机制（<glossary term="Looped Transformer">...</glossary>）**` 类加粗列表括号中）嵌套输出 `<glossary>` 标签时，`blockParser.js` 跳过了 `<explainer>` 内部解析，而共用 Markdown 管线未处理自定义 `<glossary>` 节点，导致原始 XML 标签直接作为纯文本渲染且连带外层 `**...**` 将定义全文加粗；保存后的讲义 `.md` 在 `PreviewEditModal` / `KnowledgeLibraryModal` 打开时也存在同样问题。
- **解决路线（方案 A · 全站共用 mdast AST 插件闭环）**：
  1. **Markdown SSOT 插件扩展 (`remarkGlossaryTags`)**：在 [markdownPlugins.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.js) 新增零外部依赖、无 `rehype-raw` XSS 风险的 mdast 转换插件 `remarkGlossaryTags`（位于 `remarkGfm` 与 `remarkMath` 之间），自动把行内/加粗/列表中的 `<glossary term="...">...</glossary>`（含流式未闭合与同段多词条、内部 `$...$` 公式）转化为不打断段落/列表流的 `.glossary-inline`（`.glossary-inline-badge` 术语胶囊 + `.glossary-inline-def` 常规字重虚线高亮解释），并同步支持独立块级 `<glossary>` 转 `.glossary-card-inline`（经子解析还原内部 Markdown 与 KaTeX），而反引号代码与代码块中出现的 `<glossary>` 原样保留；因全站 `ExplainerBlock`、`ChatPanel`、`PreviewEditModal` 与 `KnowledgeLibraryModal` 共用 `remarkPlugins`，一次实现四端同步生效；
  2. **普通正文内嵌保真 ([blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js))**：修正 `parseBodyCards` 对外层 `**` 的清洗仅匹配成对的 `**<glossary>...</glossary>**`（防止只剥掉后半个 `**` 导致前文未闭合加粗），且仅对独占整行的 `<glossary>` 拆分为顶层块级 `GlossaryBlock`，若处于行内/括号/列表中则保留在 `text` 内交由 `remarkGlossaryTags` 原位渲染；
  3. **亮暗双主题行内样式 ([index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：补充 `.glossary-inline`、`.glossary-inline-badge`、`.glossary-inline-def` 与 `.glossary-card-inline`（使用 `font-weight: 400` 复位外层粗体继承与 `box-decoration-break: clone` 跨行高亮）；
  4. **TDD 回归闭环**：在 [markdownPlugins.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.test.jsx)、[blockParser.test.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)、[ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 与 [PreviewEditModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/PreviewEditModal.test.jsx) 新增覆盖用例；前端 10 个测试文件 97 项单测全部通过，Vite 生产构建成功。

### 51. [已解决 / 历史对话弹出层限高与分页] 历史对话列表弹出框缺失最大高度与分页机制，会话较多时向下撑破屏幕底边
- **现象描述**：
  点击聊天面板顶栏时钟图标展开历史对话列表（`.session-list-popover`）时，弹出框随会话数无上限拉长，超过 20 条记录后会直接撑破 `100vh` 屏幕底端露出灰色溢出带，尾部对话被截断且缺少翻页或搜索定位入口。
- **解决路线（方案 A）**：
  1. **独立子组件 `SessionListPopover` 与分页检索 ([ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx))**：
     - 提炼 `SessionListPopover`（每页固定 `SESSION_PAGE_SIZE = 8` 条），保留 `openclaw_trio_chat` 在首页首位，支持自动定位当前激活会话所在页、标题关键词实时过滤、页码自动越界夹紧（删除最后一条时自动回退前一页）及 `上一页 / X / N / 下一页` 翻页栏；
     - 为弹窗整体挂载锚点容器 `sessionDropdownRef`，支持点击外部区域与按 `Escape` 键自动关闭，并为删除按钮补全 `e.stopPropagation()` 防误切换。
  2. **视口安全限高与弹性内部滚动 ([index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：
     - 将 `.session-list-popover` 升级为 `display: flex; flex-direction: column; max-width: min(300px, calc(100vw - 24px)); max-height: min(440px, calc(100vh - 96px));`，固定头部的标题总数徽章与搜索栏、中间 `.session-list-body` 独立 `flex: 1; min-height: 0; overflow-y: auto;`，彻底杜绝撑破任何桌面或窄屏视口；
  3. **TDD 回归闭环**：在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 新增 `TDD 26` 与 `TDD 27` 验证 8 条分页、激活页自动聚焦、搜索过滤、外部点击/`Esc` 关闭及删除后页码夹紧；前端 10 个测试文件 99 项单测全部通过，Vite 构建成功。

### 52. [已解决 / 聊天区粘性自动滚动] AI 流式蹦字期间强制 `smooth` 拉回最底，导致无法上滑翻看历史消息
- **现象描述**：
  AI 流式“蹦字”输出阶段，每次 SSE chunk 触发 `setMessages` 时 [`App.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx#L451-L454) 都会无条件执行 `chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })`，一方面即使用户已主动上滚翻阅上方内容也会被瞬间拽回底端，另一方面高频 `smooth` 动画与滚轮输入抢锁造成明显拖拽卡顿。
- **解决路线（`/grill-me` 规格闭环）**：
  1. **移除全局无条件滚底并引入显式触发信号 ([App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx))**：移除原全局 `useEffect([messages])`，改为仅在切换/新建/删除切走会话、发送新消息/斜杠指令及重编重发时递增 `scrollToBottomSignal` 传给 `ChatPanel`，彻底隔离普通历史修订（`handleEditAiMessage`）或流式刷新；
  2. **自定义粘性滚动控制器 `useStickyChatScroll` ([ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx))**：
     - 仅当滚动条停留在底部阈值内（`NEAR_BOTTOM_THRESHOLD_PX = 48`）时跟随最新内容，且**流式期采用无动画瞬时贴底**（`el.scrollTop = el.scrollHeight`）配合 `useLayoutEffect` 消除闪烁与滚轮抢锁；
     - 一旦用户上滚离开底部立即暂停自动跟随；手动滚回底部、点击回底按钮、发送新问题或切换会话自动恢复粘性；点击平滑回底过程中若用户再次主动向上打断滚动也会即时让出控制权；
  3. **右下角圆形悬浮回底按钮 ([ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：
     - 离开底部超过 `SCROLL_BTN_THRESHOLD_PX = 120px` 时在聊天区域右下角、输入区上方悬浮渲染紧凑圆形向下箭头按钮 `.scroll-to-bottom-btn`（`34px × 34px`，生成中带右上角提示微点与 tooltip，并与指令/审批卡片互斥防重叠），不遮挡正文阅读区，点击平滑滚到底部；
  4. **TDD 回归闭环**：在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 新增 `TDD 28` 与 `TDD 29` 覆盖流式上滑暂停、点击按钮恢复、手动滚回恢复、切换会话/新提问复位以及行内编辑历史消息不强制拉底；前端 10 个测试文件 101 项单测全部通过，Vite 生产构建成功。

### 53. [已解决 / 目标立项契约渲染、用户发言原样保真与双系统隔离] `<finalize_mission ... />` 卡片渲染、`course_id` 透传与用户消息免清洗隔离
- **现象描述**：
  在 `/set_mission` 目标审问收尾阶段，用户在 `MissionProposalCard` 点击确认后，AI 依协议回显 `<finalize_mission goal="..." time="..." constraints="..." skill="..." course_id="..." />`（可能跨行带 `&quot;` 转义）。后端 `FinalizeMissionHandler` 已正常完成建课与结项，但前端未解析 `<finalize_mission>` 导致导师回复气泡裸露完整 XML 字符串，`<mission_proposal>` 缺少 `course_id` 透传；随后 QA 审查进一步指出：确认报文硬编码了角色扮演口癖“好的老婆”，且用户消息与助手共用全局控制标签清洗会导致用户自写或引用 XML/指令文本被误删，后端记忆搜索与压缩也未按角色区分用户发言。
- **解决路线（方案 A + `/grill-me` 隔离规范闭环）**：
  1. **导师回复契约卡解析 & 容器防泄漏 ([blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js))**：
     - 提炼共享的 `decodeXmlAttr`、`parseMissionAttributes` 与 `splitSelfClosingCardSegments`（在 `<quiz>` / `<explainer>` / `<glossary>` 切分之后运行），支持单行、跨行 `/>`、单双引号与 `&quot;` 实体，同时抽取 `mission_proposal` 与 `finalize_mission` 的 `course_id` 字段；
     - 仅在导师回复等非用户消息路径将 `<finalize_mission ... />` 解析为 `{ type: 'finalize_mission', data, status: 'done' }`，并在 `<explainer>` / `<glossary>` 内部剥离 stray 标签与保持 `<think>` 一级沙盒隔离。
  2. **用户气泡“零清洗、零卡片拆分”与确认文案去人设化 ([blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) / [markdownPlugins.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/markdownPlugins.js) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx))**：
     - 在 `parseAndMergeBlocks` 支持 `{ rawUserMessage: isUser }`，对 `user` 消息直通原文本，不再执行 `stripControlTags` 或 AI 卡片切分，并通过 `userRemarkPlugins`（移除 `remarkGlossaryTags`）保留基础 Markdown/公式/代码与任何用户输入的指令或 XML 原文；
     - 遵循 [GLOSSARY.md](file:///d:/MeiWenfeng-Classroom/docs/GLOSSARY.md) 双系统隔离铁律，将 `MissionProposalCard` 确认文案改为中性教学表述 `我已确定学习目标<finalize_mission ... />`（[MissionProposalCard.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/MissionProposalCard.jsx) 与 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 保持 `course_id` 透传）；
     - 新增只读 `MissionFinalizedCard` 组件（`.mission-finalized-card`）及 [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 亮暗双主题样式。
  3. **后端记忆检索与压缩按角色隔离 ([memory_search_engine.py](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py) / [compact_service.py](file:///d:/MeiWenfeng-Classroom/backend/services/compact_service.py))**：
     - 保留 [response_pipeline.py](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) 的 SSE 透传契约，扩展 `STRIP_INTERNAL_TAGS_RE` 清理 `<finalize_mission>`、`<new_course>`、`<memory_decay>`、`<system_pass>` 与 `<property_update>`；
     - 提取共享函数 `format_message_for_memory(role, text)`，统一应用于 `search_memory`、 `expand_memory` 与 `compact_service.call_llm_for_summary`，确保 `role == "user"` 的历史发言原样保留，仅对 `assistant` 对话与 `journals` 日记执行 `strip_internal_tags`。
  4. **TDD 回归闭环**：
     - 覆盖 [blockParser.test.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)、[MissionProposalCard.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/MissionProposalCard.test.jsx)、[ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)、[test_memory_search_tool.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_search_tool.py) 与 [test_compact.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact.py)；实测前端 11 个测试文件 108 项全部通过、Vite 生产构建成功，后端 `pytest -m "not slow"` 244 项通过（2 项慢测跳过）。

### 54. [已解决 / 模式全链路同步] 右侧“生活 / 研学”模式切换未同步至实时报文视窗、斜杠指令后端上下文及 `/end_lesson` 回切状态
- **现象描述**：
  右侧栏已切换并高亮【研学】模式，但点击聊天栏右上角查看 `实时组装报文视窗 (Assembled Context Payload)` 时，`<active_atmosphere_mode>` 依然显示 `DAILY (生活模式 - 温情家庭日常相伴与通俗生活伴读)`；同时在 `/set_mission`、`/lesson`、`/plan` 等斜杠路径下发包也会丢失当前氛围模式，`/end_lesson` 下课提示“已切回生活模式”后右侧按钮也未同步恢复。
- **解决路线（`/grill-me` 规格闭环）**：
  1. **前端预览/Token 检测响应式联动 ([App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx))**：
     - `App.jsx` 向 `<ChatPanel />` 传入 `atmosphereMode` 与 `personaType`；
     - `ChatPanel.jsx` 的 `fetchSystemTokens` 兼容读取 prop 或 `localStorage` 并向 `POST /api/chat/system_context` 补传 `atmosphere_mode`，同时将 `activePersonaType`、`activeAtmosphereMode` 加入 `useEffect` 依赖数组实现切换即时重算；
     - 为 `handleAtmosphereModeChange` 与 `handlePersonaTypeChange` 增加同值早退保护避免重复消息。
  2. **下课 SSE 事件回切与 `/lesson` 引导共存 ([App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx))**：
     - 保留生活模式下发 `/lesson` 时弹出“一键切换研学”微卡供用户自行抉择；
     - 处理流式 SSE `system_hint` 事件中的 `parsed.atmosphere === 'daily'`，在 `/end_lesson` 下课时自动同步将 `atmosphereMode` 与 `localStorage` 切回 `'daily'`，沿用后端提示气泡不额外刷屏。
  3. **后端斜杠指令与 `/set_mission` 审问全线透传 ([slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) / [chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py))**：
     - 在 `SlashCommandContext` 提取 `atmosphere_mode`，并为 `_stream_normal_chat_with_injection` 与 `handle_mission_interrogation` 新增 `atmosphere_mode` 参数透传至 `build_base_system_prompt`；
     - `chat.py` 拦截激活态 `mission_draft` 转入 `handle_mission_interrogation` 时显式透传 `session_id` 与 `payload.atmosphere_mode`；除 `EndLessonCommandStrategy` 主动回传 `"daily"` 外，所有策略均透传 `ctx.atmosphere_mode`。
  4. **TDD 回归闭环**：
     - 新增 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)、[App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx)、[test_lesson_course_flow.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_course_flow.py) 与 [test_routers_chat.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_routers_chat.py) 覆盖测试用例；实测前端 11 个测试文件 110 项单测全部通过、Vite 生产构建成功，后端 `pytest -m "not slow"` 246 项通过（2 项慢测跳过）。

### 55. [已解决 / 右边栏课题选择器与上课锁定隔离] 右边栏无法选择课题且重启/课外切换缺少归档隔离保护
- **现象描述**：
  已完成 `/set_mission` 并立项新课题（如 `ditiansui_bazi`），但右侧栏 `StatusPanel` 无法下拉选择/切换已有课题；且由于 `_active_course_id` 仅存于后端内存、重启即回退 `"default"`，重启或切换后右侧经常跳回 `default` 课题（`Navier-Stokes`），同时平时的课外闲聊也容易污染独立课题目录。
- **解决路线（`/grill-me` 双态隔离与上课锁方案闭环）**：
  1. **SQLite 三状态持久化 ([database.py](file:///d:/MeiWenfeng-Classroom/backend/database.py) / [course_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py))**：
     - 新增单例状态表 `course_runtime_state`（`id = 1`），持久化 `selected_course_id`（预览/待上课选择）、`active_course_id`（真实资料归档目标）与 `is_in_lesson`（`/lesson` 上课锁）；
     - 将 `course_manager.py` 所有 SQLite 访问统一收口至 `_resolve_db_path()` / `_get_conn()`，兼顾测试环境与生产数据库隔离，并新增 `get_course_state`、`get_selected_course_id`、`set_selected_course_id`、`is_in_lesson`、`enter_lesson_lock`、`exit_lesson_lock`。
  2. **课外切换、历史课题拆分与测试隔离加固 ([course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py) / [mission_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py) / [materials_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py) / [side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py) / [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py))**：
     - `GET /api/chat/status` 返回 `selected_course_id`、`active_course_id`、`is_in_lesson` 与同源 `courses`；新增 `POST /api/chat/course/select`，仅更新 `selected_course_id` 而保持 `active_course_id = "default"`，上课锁定期间拒绝切换并返回 HTTP `409`；`POST /api/chat/materials/courses/create` 新建课题同步写入 SQLite `courses` 表；
     - 将历史 `user_mission` `id = 1` 的 Navier-Stokes 课题及 [`20260909113015_mission_drift.md`](file:///d:/MeiWenfeng-Classroom/data/materials/courses/navier_stokes/LDRs/20260909113015_mission_drift.md) 从 `"default"` 拆出独立为 `navier_stokes`（`Navier-Stokes方程`）课题空间，移除 `MissionManager.get_user_mission("default")` 的 `WHERE id = 1` 兜底越权读取，并将 `"default"` 规范重命名为 `全局日常记录文件（通用）`；
     - `/set_mission` 立项闭环流结束后通过 `on_stream_complete` 钩子在未上课时自动重置 `active_course_id = "default"` 并保留 `selected_course_id`；`PlanCommandStrategy` 与 `NewCourseHandler` 兼容面向选定课题编排大纲；`/lesson` 激活并锁定目标课题（`in_lesson: True`），`/end_lesson` 解锁并将 `active_course_id` 切回 `"default"` 日常归档而保留 `selected_course_id`；
     - 清理硬盘残留测试目录/文件（`ml_basics`、`pde_navier_stokes`、`pde_intro.md`、`wave_function.md` 及根目录误写测试 `Settings/user_mission.md`），并在 [`materials_manager.py`](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py)、[`test_materials_courses.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_courses.py) 与 [`test_materials_save.py`](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_save.py) 补齐 `_get_base_materials_dir` `tmp_path` 测试隔离。
  3. **右侧栏仅展专属课题与知识档案库小联动 ([App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [StatusPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) / [KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：
     - 升级 [`StatusPanel.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) 课题卡片为点击一体展开/收起的同风格列表抽屉（上课锁定与草稿态禁用展开），右侧栏隐蔽后台 `default` 状态、仅展示并选择专属课程（如 `Navier-Stokes方程` 与 `系统研读《滴天髓》原典并结合名家批注解析入门`），无专属课程或处于默认态时呈现纯净 `自由探索中`，全程零 Emoji；
     - 在 [`KnowledgeLibraryModal.jsx`](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) 与 [`index.css`](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css) 顶栏下拉框保留顶部 `全局日常记录文件（通用）`（`default`）+ 各专属课程供配套档案管理，加宽 `.kl-course-selector-wrapper` 至 `560px` 并为 `课程课题:` 与 `+ 新建课题` 补齐 `white-space: nowrap; flex-shrink: 0;` 防双行折行、`select` 上限 `340px` 省略防挤压；打开弹窗时按 `isInLesson ? (activeCourseId || 'default') : 'default'` 同步：未上课一律默认打开 `全局日常记录文件（通用）`，仅 `/lesson` 上课期间对应展示当前上课课题，弹窗内手动切换不影响外层课程状态；在弹窗新建课题同步刷新外层列表。
  4. **TDD 回归闭环**：
     - 新增/完善 [test_course_isolation_db.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_course_isolation_db.py)、[test_lesson_course_flow.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_course_flow.py)、[test_routers_chat.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_routers_chat.py)、[StatusPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)、[KnowledgeLibraryModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx) 与 [App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx) 全链路测试；实测前端 11 个测试文件 113 项单测全部通过、Vite 生产构建成功（447ms），后端 `pytest -m "not slow"` 249 项通过（2 项慢测跳过）。

### 56. [已解决 / 教学指令拦截确认与下课指令 UI] `/lesson` 等教学指令生活模式下先询问切研学再回复，并补全 `/end_lesson` UI 辅助输入
- **现象描述**：
  1. 在【生活模式】触发 `/lesson` 时虽会插入 `atmosphere_suggestion` 提示卡片，但请求同步按旧 `daily` 模式直接发给后端开讲，切换按钮无法作用于当次回复；且 `/plan`、`/submit`、`/set_mission` 完全没有切研学提醒；
  2. 后端虽注册了 `/end_lesson`（[`EndLessonCommandStrategy`](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py)），但前端全局指令单 [`commands.js`](file:///d:/MeiWenfeng-Classroom/frontend/src/constants/commands.js) 未收录 `/end_lesson`，导致输入 `/` 联想浮层与 ⚡ 快捷指令菜单均找不到下课入口。
- **解决路线（`/grill-me` 规格闭环）**：
  1. **全站指令表 SSOT 补全 ([commands.js](file:///d:/MeiWenfeng-Classroom/frontend/src/constants/commands.js) / [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py))**：
     - 在 `COMMANDS` 紧随 `/lesson` 后注册 `/end_lesson`（文案与 `全局日常记录文件` 对齐），输入 `/` 联想与 ⚡ 快捷指令菜单同步展示；同步更新后端 `EndLessonCommandStrategy` 系统提示语中的归档描述；
     - 抽出 `TEACHING_STUDY_COMMANDS` 与 `isTeachingStudyCommand`（按首词精准匹配 `/lesson`、`/plan`、`/submit`、`/set_mission`，排除 `/lesson_continue` 与 `/end_lesson` 等内部/下课命令）。
  2. **阻塞式研学确认卡片与同步模式覆盖 ([App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：
     - 在生活模式下执行上述 4 条教学/规划/立项命令时，先通过 `pendingAtmospherePrompt` 拦截发送，在输入区上方弹出零 Emoji 的确认微卡（`.atmosphere-confirm-card`），提供 **「切换为研学并执行」**、**「保持生活继续」** 与 **「取消」**（支持 `Esc` 键关闭并恢复输入内容）；
     - 选择 **「切换为研学并执行」** 时同步更新开关、`localStorage` 与系统提示，并通过显式 `atmosphereMode` 覆盖绕过 React 异步状态延迟，确保当次 `/api/chat/send` 请求立即按 `study` 模式生成回复；选择 **「保持生活继续」** 则按 `daily` 直接继续。
  3. **TDD 回归闭环**：
     - 扩展 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 与 [App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx) 覆盖 `/end_lesson` 联想选择、4 条教学指令拦截、`/lesson_continue` 不误拦、取消回填与即时 `study`/`daily` 发包断言；实测前端 `11` 个测试文件 `116` 项用例全部通过（`4.78s`）、Vite 生产构建通过（`441ms`），后端 `pytest -m "not slow"` `249` 项通过（`2` 项慢测跳过）。

### 57. [已解决 / 向量回滚双防线与测试污染清理] 修复已撤回/已压缩/删会话记忆仍可能被向量联想召回的漏洞并清除历史测试污染
- **现象描述**：
  1. 对话发送 `/lesson` 时，顶部 `<retrieved_past_memory_archives>` 持续召回 `2026-10-26 ~ 2026-11-13` 期间留存的 `23` 条幽灵测试向量（`用户：/lesson | 媚吻锋：授课内容开始 第一节课内容。`）；库内另存 `TDD_TOOL_TEST_SUCCESS`、`Hello tutor` 等探针记录与 `test_physical_threshold_bug_10` 测试 Collection；
  2. 原先 [`retrieve_memory`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py#L408-L456) 不校验 SQLite `status = 'rolled_back'`，[`rollback_session_step`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py#L354-L481) 仅匹配 `status = 'active'`（遗漏已浓缩的 `'compressed'` 记录），且 [`delete_session`](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py#L330-L368) 删除会话时不清理 `memory_logs` 与 Chroma 向量。
- **解决路线**：
  1. **读时防线 ([chroma_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py))**：为 `ChromaRAGClient.retrieve_memory` 新增 `_get_rolled_back_doc_ids` 与过采样过滤，召回候选后对照 SQLite `memory_logs` 过滤 `status = 'rolled_back'` 关联的 `chroma_doc_id`。
  2. **回滚与整会话清理加固 ([routers/memory.py](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py))**：
     - `rollback_session_step` 将匹配范围扩展至 `COALESCE(status, 'active') IN ('active', 'compressed')`，使已浓缩轮次在撤回时同样软失效并删除 Chroma 向量；
     - `DELETE /sessions/{session_id}` 删除会话时联动将同 `session_id` 的未回滚 `memory_logs` 标为 `'rolled_back'` 并批量物理清理对应 Chroma 向量。
  3. **安全备份与精确清库**：
     - 先全量备份 [`backend/classroom.db`](file:///d:/MeiWenfeng-Classroom/backend/classroom.db) 与 [`backend/rag_index/chroma`](file:///d:/MeiWenfeng-Classroom/backend/rag_index/chroma)，再将 `16` 条已核实的测试 `memory_logs` 标为 `'rolled_back'`、物理删除 `conversation_memory` 内 `39` 条测试/幽灵向量（含 `23` 条 `/lesson 授课内容开始...`、`8` 条 `TDD_TOOL_TEST_SUCCESS` 及 `8` 条英文探针向量）并删除 `test_physical_threshold_bug_10` 集合，同时零误伤 6~11 月无 `chroma_doc_id` 的真实日常记忆。
  4. **TDD 回归闭环**：
     - 新增 [test_memory_rollback.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_rollback.py) 与 [test_chroma_isolation.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_chroma_isolation.py) 三项防护用例；实测后端 `pytest -m "not slow" -q` 共 `252` 项通过（`2` 项慢测跳过）。

### 58. [已解决 / 大纲状态机、试学→拆纲流、双系统降噪与 RAGFlow 移除] 打通 `/lesson` 懒激活、`/plan` 重排与引导气泡、右侧栏三态进度 UI 及彻底下线 RAGFlow
- **现象描述**：
  1. 建课后大纲 `course_progress` 全为 `pending`，导致 `/lesson` 找不到 `active` 课时退回自由探索、ZPD 更新 0 行、`<system_pass>` 漏传 `course_id` 且不回写 `Lessons/syllabus.md`，`GET /api/chat/status` 也未返回 `course_progress`；
  2. 直接用 `/lesson` 试学时缺少 `/plan` 引导气泡，二次 `/plan` 只能追加不能替换未修课时；`study` 模式提示词仍夹带生理不应期/`climax` 噪声干扰 Matt 严谨教学；且后端/前端设置仍残余已放弃使用的 `RAGFlow` 接口负担。
- **解决路线（`/grill-me` 四问定案闭环）**：
  1. **大纲状态机与双向同步 ([course_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py) / [side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py) / [response_pipeline.py](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) / [routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py))**：
     - 提炼 `list_course_progress`、`sync_syllabus_markdown`、`ensure_active_lesson` 与 `clear_pending_syllabus`；`/lesson` 开课时懒激活首个 `'pending'` 课时并同步写入 `Lessons/syllabus.md`；
     - `SystemPassHandler` 显式透传 `active_course_id`，`advance_course_progress` 自动更新 `Lessons/syllabus.md`；`GET /api/chat/status` 补全返回 `course_progress`；
     - `TagStreamInterceptor` 与 `ResponsePipeline` 新增单回合幂等的 `<reset_pending_syllabus />` 与 `<new_course mode="replace_pending" />` 支持，保护 `[已完成]` 与 `[当前]` 课时并干净重排 `[未修]` 课时（[memory_search_engine.py](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py) 与 [blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) 同步剥离控制标签）。
  2. **`/lesson` 空大纲轻引导气泡、`/plan` 水平校准与 `study` 提示词降噪 ([slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) / [prompts.py](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py) / [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py))**：
     - 当大纲为空或阶段修完直接进入 `/lesson` 试学时，流式注入 `hint_kind: "plan_suggestion"` 提示帧；`PlanCommandStrategy` 显式注入 `/set_mission` 已测初始水平与课程资料目录索引；
     - `get_dynamic_attributes_prompt(..., atmosphere_mode="study")` 完整保留原本四维人物属性结构（好感阶位、格局修养、为人处世、生理不应期当前态）且不重复叠写模式提示，仅在 `study` 模式下隐藏 `climax="true"` / `is_cooldown` 触发诱因与 `<post_intimacy_cooldown_directive>`。
  3. **右侧栏灰/蓝/绿三态时间线 UI 与 `/plan` 引导渲染 ([StatusPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) / [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：
     - 在右侧课题卡下方新增零 Emoji `.course-progress-card`，渲染顶部进度条、已完成/总计计数、`已完成(绿)` / `进行中(蓝)` / `未开始(灰)` 状态圆点时间线（>4 条智能窗口折叠与展开）、空大纲「一键用 `/plan` 拆解大纲」引导及 `ChatPanel` 聊天区同款零 Emoji `plan_suggestion` 气泡。
  4. **彻底下线 `RAGFlow` ([rag_factory.py](file:///d:/MeiWenfeng-Classroom/backend/services/rag_factory.py) / [routers/rag.py](file:///d:/MeiWenfeng-Classroom/backend/routers/rag.py) / [scripts/test_memory.py](file:///d:/MeiWenfeng-Classroom/backend/scripts/test_memory.py) / [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx))**：
     - 删除 `backend/services/ragflow_client.py`，移除设置页 `RAGFlow` 选项与 API 表单，并为历史 `rag_config.backend_type='ragflow'` 行保留平滑回退至内置 `ChromaDB` 的兼容保护。
  5. **TDD 回归闭环**：
     - 扩展 [test_lesson_course_flow.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_course_flow.py)、[test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)、[test_rag_factory.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_factory.py)、[StatusPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)、[ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 与 [App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx)；实测后端 `pytest -m "not slow" -q` `256` 项通过（`2` 项慢测跳过），前端 `11` 个测试文件 `119` 项通过，Vite 生产构建成功（`650ms`）。

### 59. [已解决 / PLAN-05 Phase 1 · `ISSUE-70`] 工作区独立 Git 追溯层、`<explainer>` 自动入库 RAG 及 `course_id`/相对路径向量隔离闭环
- **现象描述**：
  `<explainer>` 只写盘 `References/*.md` 不入库 ChromaDB；`/prepare`、`/api/chat/sync_knowledge`、`/api/chat/files/sync` 与 `memory_decay` 漏传 `course_id`；`ChromaRAGClient.sync_knowledge` 按纯文件名截断 `source_file` 引发跨目录同名覆盖；且实库残留 `14` 条缺 `course_id` 的早期 STM32 测试切片。
- **解决路线（垂直切片 TDD 落地）**：
  1. **工作区独立 Git 追溯层 ([git_tracker.py](file:///d:/MeiWenfeng-Classroom/backend/curator/git_tracker.py))**：建立 `WorkspaceGitTracker`（硬锁定 `GIT_CEILING_DIRECTORIES` / `GIT_DIR` / `GIT_WORK_TREE`），支持独立 `.git` 初始化、UTF-8 中文路径提交、历史列表、Diff 查看与线性安全回滚。
  2. **Chroma 相对路径 `source_file` 与定向清理 ([chroma_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py))**：引入 `_normalize_source_key` 保留相对子路径（去重冗余 `course_id/` 前缀），消除 `Lessons/README.md` 与 `References/README.md` 互相覆盖；新增 `delete_knowledge_source`。
  3. **统一课程 RAG 重刷器与自动入库 ([rag_reindexer.py](file:///d:/MeiWenfeng-Classroom/backend/curator/rag_reindexer.py) / [side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py))**：提供 `sync_course_file`、`remove_course_file`、`reindex_course_references`、`resolve_sync_course_and_key` 与 `call_sync_knowledge`；`ExplainerHandler` 落盘后自动同步当前课程 `Classroom_Knowledge`。
  4. **全链路 `course_id` 透传与测试残留清理 ([slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) / [routers/rag.py](file:///d:/MeiWenfeng-Classroom/backend/routers/rag.py) / [memory_decay.py](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py) / [routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py))**：全部补齐 `course_id` 与相对路径键透传；经用户确认精准清空 `14` 条 STM32 旧切片与 `data/materials/courses/course_a/` 空目录。
  5. **TDD 回归闭环**：新增 [test_workspace_git_tracker.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_workspace_git_tracker.py)、[test_rag_reindexer.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_reindexer.py) 并扩展 [test_rag_course_isolation.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_rag_course_isolation.py)；实测后端 `pytest -m "not slow" -q` 共 **`267 passed, 2 deselected`**（22.47s）。

### 60 & 62. [已解决 / PLAN-05 Phase 2 · `ISSUE-71`] `Lessons/` 单文件块级主权、`Settings/` 双向同步、分级去重 `glossary` 与上课态精准上下文注入
- **现象描述**：
  1. `#60`：`glossary` 表与 `Settings/glossary.json` 长期双写零读、缺乏规范化去重与分级筛选，且从未回流教学上下文；
  2. `#62`：`user_mission` 表与 `Settings/user_mission.md` 存在双写单读割裂，档案库修改配置不回写 DB，`default` 课程仍硬编码 `WHERE id = 1`。
- **解决路线（`/grill-me` 四问定案 + 垂直切片 TDD 落地）**：
  1. **`Lessons/` 单文件块级主权与按需懒建档 ([lesson_doc.py](file:///d:/MeiWenfeng-Classroom/backend/curator/lesson_doc.py) / [course_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py) / [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py))**：`/plan` 输出结构化 `key_points` 落入 `course_progress.key_points`；激活课时才懒创建 `Lessons/XX_topic.md`，以 `AI_MANAGED` / `USER_OWNED` 锚点严格保障任何 AI 刷新对用户总结与知识框图区块逐字节无损。
  2. **分级去重术语引擎 ([glossary_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/glossary_manager.py) / [database.py](file:///d:/MeiWenfeng-Classroom/backend/database.py) / [side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py))**：为 `glossary` 幂等迁移 `scope`/`category`/`lesson_no`/`aliases`/`status`；同课程规范化去重（剥离尾缀括号合并别名）；课堂 `<glossary>` 强制归入当前课时 `local`，仅由用户编辑 `Settings/glossary.json` 或后续教务整理引擎 (`ISSUE-74`) 升格 `global`。
  3. **`Settings/` 双向同步、Git 快照与前端适配 ([materials_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py) / [mission_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py) / [routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py) / [KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx))**：档案库暴露 `Settings/glossary.json`（修复 `.json.md` 面包屑并提供 JSON 语法高亮与「保存并同步配置」按钮）；保存 `Settings/` 先校验再双向回写 SQLite + 自动生成 `WorkspaceGitTracker` 快照并跳过无效 RAG 推送；新增 `MissionManager.upsert_user_mission` 彻底消除 `WHERE id = 1` 硬编码。
  4. **上课态解耦精准注入 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py))**：仅当 `is_in_lesson() == True`（与生活/研学氛围按钮解耦）时，动态注入带 `Key Points` 的 `<active_lesson_context>`、精简 `<course_settings>` 与上限受控（`global <= 15` + 当前课时 `local <= 10`）的 `<course_glossary>`；下课态零注入。
  5. **TDD 回归闭环**：新增 [test_lesson_doc.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_doc.py)、[test_glossary_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_glossary_manager.py) 并扩展 [test_materials_save.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_save.py)、[test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)、[KnowledgeLibraryModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)；实测后端 `pytest -m "not slow" -q` **`273 passed, 2 deselected`**（23.24s），前端 `11` 个测试文件 **`122 passed`**（9.42s），Vite 构建通过（674ms）。

### 61. [已解决 / PLAN-05 Phase 3 · `ISSUE-72` & `ISSUE-02`] 错题驱动 `LDRs`、5 阶间隔复习调度、下线冗余 `mission_drift` 与档案库一键取消/恢复
- **现象描述**：
  `learning_decision_records` 表与 `LDRs/` 目录长期彻底割裂、缺乏 `course_id` 与间隔复习调度且从未回流课堂上下文；同时 `mission_manager.py` 仍在 `LDRs/` 写入零读取的冗余 `*_mission_drift.md`。
- **解决路线（`/grill-me` 四问定案 + 垂直切片 TDD 落地）**：
  1. **错题 LDR 架构与 5 阶间隔复习 ([ldr_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/ldr_manager.py) / [database.py](file:///d:/MeiWenfeng-Classroom/backend/database.py) / [mission_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py))**：幂等扩展 `course_id`、`lesson_no`、`misconception`、`correction`、`review_stage`、`next_review_at`、`last_reviewed_at`、`status`，自动将旧库无 `misconception` 的 2026-06 `Mission Drift` 记录归档为 `archived`；实现 `1d → 3d → 7d → 15d → 30d` 5 阶升级（满 5 阶自动 `graduated`，答错回退一阶重排 `+1d`）、同课程误区去重合并与 `LDRs/ldr_tracker.md` 自动镜像（同步 `WorkspaceGitTracker` 快照）；下线冗余 `*_mission_drift.md`，目标修改改由 `WorkspaceGitTracker` 精准记录 Diff。
  2. **标签护栏与双通道回测幂等 ([side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py) / [response_pipeline.py](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) / [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) / [memory_search_engine.py](file:///d:/MeiWenfeng-Classroom/backend/services/memory_search_engine.py) / [blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx))**：新增 `<ldr_record>` / `<ldr_review>` 自闭合拦截与记忆剥离；Quiz 答对回合后端物理拒收 `<ldr_record>` 杜绝流水账；支持 `<quiz ldr_id="X">` 与 `<ldr_review id="X" result="pass|fail" />` 双通道联动及同回合防重推进幂等保护。
  3. **上课态单条到期注入 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py))**：仅当 `is_in_lesson() == True` 且存在到期记录时，动态注入至多 **1 条** `<due_misconception_review>`；下课态及无到期记录时零注入。
  4. **REST 接口与档案库零 Emoji 管理面板 ([routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py) / [KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：新增 `GET /api/chat/course/ldrs`、`POST /api/chat/course/ldrs/{id}/dismiss`、`POST /api/chat/course/ldrs/{id}/restore`，档案库内置「易错点复习追踪」筛选卡片列表，支持一键「取消误判」与「恢复复习」。
  5. **TDD 回归闭环**：新增 [test_ldr_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_ldr_manager.py) 并扩展 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py)、[blockParser.test.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)、[KnowledgeLibraryModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)；实测后端 `pytest -m "not slow" -q` **`279 passed, 2 deselected`**（37.32s），前端 `11` 个测试文件 **`124 passed`**（9.81s），Vite 生产构建通过（521ms）。

### 63. [已解决 / PLAN-05 Phase 4 · `ISSUE-73` & `ISSUE-01`] 跨学科协商式作业闭环、两级防堆积劝阻、沙盒边界统一、知识梳理草案卡与演进 Diff 视图
- **现象描述**：
  `SandboxVFS`、`ReadFileTool`、`GrepSearchTool` 与资料树扫描未统一到当前课程沙盒且屏蔽代码与 `.html` 微课；系统缺少跨学科协商式作业单、UI 待办提醒/防堆积机制、批改回写 `Lessons/XX.md` 闭环及 `replace_file_content` 差异展示。
- **解决路线（`/grill-me` 六大决策定案 + 6 切片垂直 TDD 落地）**：
  1. **沙盒物理隔离与全学科白名单 ([sandbox_vfs.py](file:///d:/MeiWenfeng-Classroom/backend/services/sandbox_vfs.py) / [agent_tools.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py) / [materials_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py))**：`SandboxVFS` 动态跟随活跃课程沙盒；`ReadFileTool` / `GrepSearchTool` 相对路径统一绑定当前课程沙盒并严禁 `..` 穿越（保留绝对路径兼容 `@file` 读外部 PDF）；资料树递归扫描 `Sandbox/lesson_XX/` 全学科文本/代码白名单（严禁 `.exe/.bat/.ps1/.sh/.dll`）并支持 `Lessons/*.html` 只读展示。
  2. **作业状态机与精准回写 ([assignment_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/assignment_manager.py) / [lesson_doc.py](file:///d:/MeiWenfeng-Classroom/backend/curator/lesson_doc.py) / [database.py](file:///d:/MeiWenfeng-Classroom/backend/database.py))**：新增 `course_assignments` 表，立项自动创建 `Sandbox/lesson_XX/` 初始草稿 + Git 快照；批改通过 (`verified`) 后精准回写至作业原本所属课时的 `Lessons/XX.md` `AI_MANAGED` 区且零改动 `USER_OWNED`；新增受控 `update_user_owned_section` 服务。
  3. **三步自然结课节奏与两级防堆积 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) / [side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py) / [response_pipeline.py](file:///d:/MeiWenfeng-Classroom/backend/services/response_pipeline.py) / [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) / [routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py))**：升级三步结课节奏（确认结课 → 知识梳理草案卡 → 可选协商留作业）；`<course_assignments>` 注入 1–2 份软提醒、≥3 份 `BACKLOG LIMIT REACHED` 防堆积劝阻及改轻/取消协商通道；`/submit [assignment_id=X]` 注入强制 `read_file` 与 `<grade_homework>` 契约。
  4. **前端全闭环零 Emoji UI ([StatusPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.jsx) / [KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) / [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [blockParser.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.js) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：右侧栏按需挂出零 Emoji 课后待办卡与滞留预警，点击直达 `KnowledgeLibraryModal` 编辑并「保存并提交批改」；`<lesson_summary_draft>` 渲染「写入本讲笔记 (`USER_OWNED`)」一键落盘卡；`ToolBlock` 为 `replace_file_content` 渲染「演进实操沙盒」与 `Before / After` 差异视图（收口 `ISSUE-01`）。
  5. **TDD 回归闭环**：新增 [test_assignment_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_assignment_manager.py) 并扩展 [test_sandbox_vfs.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_sandbox_vfs.py)、[test_agent_tools.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_tools.py)、[test_materials_save.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_save.py)、[test_lesson_course_flow.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_lesson_course_flow.py)、[blockParser.test.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/blockParser.test.js)、[StatusPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/StatusPanel.test.jsx)、[ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx)、[KnowledgeLibraryModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)；实测后端 `pytest -m "not slow" -q` **`285 passed, 2 deselected`**（40.36s），前端 `11` 个测试文件 **`128 passed`**（9.33s），Vite 生产构建通过（610ms）。

### 64 & 65. [已解决 / PLAN-05 Phase 5 · `ISSUE-74`] 内置独立教务整理引擎 (`backend/curator/`)、全链路线性回滚及 `#64`/`#65` 收口
- **现象描述**：
  1. 缺少独立可追溯的课后教案/术语整理引擎与自然语言配置助手；
  2. `#64`：课程列表存在 DB 与磁盘双源并存、`/course/active` 绕过上课锁、`App.jsx` 残留遗留死回调 `onFileClick`；
  3. `#65`：`PLAN-02` 中 `<community_delegate>` 长期无运行时承接。
- **解决路线（`/grill-me` 四问定案 + 5 切片垂直 TDD 落地）**：
  1. **独立教务子工程与物理记忆隔离 ([prompts.py](file:///d:/MeiWenfeng-Classroom/backend/curator/prompts.py) / [service.py](file:///d:/MeiWenfeng-Classroom/backend/curator/service.py) / [router.py](file:///d:/MeiWenfeng-Classroom/backend/curator/router.py) / [database.py](file:///d:/MeiWenfeng-Classroom/backend/database.py) / [main.py](file:///d:/MeiWenfeng-Classroom/backend/main.py))**：建立 `curator_runs` 工作日志表与 `WorkspaceCurator`（结构化 JSON 规划 + 确定性安全降级、逐字节保护 `USER_OWNED`、Git 快照、ChromaDB 重刷、全链路一致线性回滚同步还原磁盘/SQLite/向量）；静态全包审计测试强制保障 `backend/curator/` 零接触主导师记忆/人设表与模块。
  2. **档案库零 Emoji「教务整理（白提子）」工作台 ([KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：一屏集成一键整理教案与术语、自然语言调整 `Settings` 配置、工作日志时间轴、展开查看 Git Diff 与一键线性撤销回滚。
  3. **收口 `#64` 与 `#65` ([course_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py) / [routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py) / [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [02_learning_engine_arch.md](file:///d:/MeiWenfeng-Classroom/docs/planning/02_learning_engine_arch.md))**：新增 `list_unified_courses()` 统一合并 DB 与磁盘课程列表；`POST /api/chat/course/active` 补齐 `is_in_lesson` 409 上课锁；删除 `App.jsx` 遗留死回调 `onFileClick`；在 `PLAN-02` 明确裁剪 `<community_delegate>` 并由原生 `web_search` + `read_url_content` 取代。
  4. **TDD 回归闭环**：新增 [test_curator_engine.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_curator_engine.py) 并扩展 [KnowledgeLibraryModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx)；实测后端 `pytest -m "not slow" -q` **`290 passed, 2 deselected`**（49.20s），前端 `11` 个测试文件 **`129 passed`**（9.62s），Vite 生产构建通过（482ms）。

### 67. [已解决 / 会话回滚一致性] 「编辑并重新发送」联动单轮副作用回执 (`turn_side_effects`) 与 LIFO 幂等撤回
- **现象描述**：点击历史消息的「编辑并重新发送」仅清理对话记录与记忆切片，未同步撤回该轮产出的 `References/` 教案、`glossary` 术语、`LDRs` 易错点、作业单及好感/课时进度快照。
- **解决路线（`/grill-me` 两点定案 + 垂直 TDD 落地）**：
  1. **幂等单向撤回与 LIFO 快照推进 ([turn_feedback.py](file:///d:/MeiWenfeng-Classroom/backend/services/turn_feedback.py))**：新增 `ensure_turn_rolled_back()`（仅对 `is_rolled_back == 0` 的轮次执行单向撤回，避免把已手动点 👎 撤回的轮次误翻回恢复态）与 `find_turn_id_by_memory_log_id()`；将 `is_latest_turn` 判定收紧为最新活跃未回滚轮次（`is_rolled_back = 0`），使多轮 LIFO 回滚可逐轮准确回退好感度与课时进度快照；
  2. **单步回滚接口全联动 ([routers/memory.py](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py))**：`POST /api/chat/sessions/{session_id}/rollback_step` 按 `chat_messages.turn_id` → 请求透传 `turn_id` → `memory_log_id` 反查三级定位回执，联动撤回 `References/`（Git 回滚 + Chroma 清理重刷）、`glossary`（含 `Settings/glossary.json` 镜像）、`LDRs`（含 `LDRs/ldr_tracker.md` 镜像）、`course_assignments`、`memory_logs` 与最新轮快照；保持「删除整条历史会话」独立不动已沉淀教案与术语；
  3. **前端透传与状态即时刷新 ([rollbackService.js](file:///d:/MeiWenfeng-Classroom/frontend/src/services/rollbackService.js) / [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx))**：`executeRecursiveRollback` 按 LIFO 透传助手消息 `turn_id`，`handleEditAndResend` 回滚完成后立即刷新 `fetchStatus()` 与 `fetchMemoryStatus()`；
  4. **TDD 回归闭环**：扩展 [test_memory_rollback.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_rollback.py) 与 [rollbackService.test.js](file:///d:/MeiWenfeng-Classroom/frontend/src/services/rollbackService.test.js)；实测后端 `pytest -m "not slow" -q` **`295 passed, 2 deselected`**，前端 `11` 个测试文件 **`122 passed`**，Vite 生产构建通过（635ms）。

### 66. [已解决 / 网络代理兼容] 开启 Sparkle 系统代理/TUN 时，后端自动绕过代理直连本机回环与局域网内网端点
- **现象描述**：在 Windows 开启 Sparkle（系统代理 / TUN）状态下，后端所有默认 `trust_env=True` 的 `httpx` / `OpenAI` 客户端会误将发往 `http://127.0.0.1:18200/v1` 等本地模型的请求转发至代理端口导致拒连。
- **解决路线（`/grill-me` 对齐 + 真实回环 TCP 探针 TDD）**：
  1. **统一代理绕过工厂 ([http_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/http_client.py))**：实现 `normalize_local_url()`（`localhost` → `127.0.0.1` 防 IPv6 与 TUN Fake-IP 劫持）、`is_local_or_private_host()` / `should_trust_env()`（覆盖回环 `127.0.0.0/8`/`::1`/`0.0.0.0`、`.local` 及 RFC1918 局域网段 `10.x`/`172.16-31.x`/`192.168.x`/`169.254.x`）、`create_openai_client()`（本地/内网注入 `httpx.Client(trust_env=False)`，公网域名保留 `trust_env=True` 走 Sparkle 代理）与幂等 `ensure_local_no_proxy_env()`；
  2. **全后端调用点与启动脚本覆盖 ([main.py](file:///d:/MeiWenfeng-Classroom/backend/main.py) / [start.bat](file:///d:/MeiWenfeng-Classroom/start.bat) / [routers/models.py](file:///d:/MeiWenfeng-Classroom/backend/routers/models.py) / [agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) / [compact_service.py](file:///d:/MeiWenfeng-Classroom/backend/services/compact_service.py) / [memory_decay.py](file:///d:/MeiWenfeng-Classroom/backend/services/memory_decay.py) / [routers/memory.py](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py) / [curator/service.py](file:///d:/MeiWenfeng-Classroom/backend/curator/service.py) / [external_rag_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/external_rag_client.py) / [agent_tools.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py))**：全链路接入代理绕过策略，同时补齐 `_update_model_max_tokens_task` 探测本地 `/models` 时的 `Authorization` 请求头；
  3. **TDD 回归闭环**：新增 [test_http_client_proxy.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_http_client_proxy.py)（含真实本机 TCP HTTP Server + 毒化 `HTTP_PROXY` 模拟 Sparkle 实测）并升级 [test_compact_routing.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_compact_routing.py) 与 [test_memory_decay_routing.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_memory_decay_routing.py)；实测后端 `pytest -m "not slow" -q` **`298 passed, 2 deselected`**。

### 68. [已解决 / 前后端响应契约错位] 修复助手回复下方 👍/👎 按钮点击后未解析 `data.receipt` 导致界面无状态反馈
- **现象描述**：点击助手回复下方 👍 / 👎 按钮时后端已落库切换，但前端按钮不高亮也不显示「已撤回本轮副作用」徽章。
- **解决路线（TDD 闭环）**：
  1. 修复 [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx#L1672-L1684) 中 `handleTurnFeedback`，正确从 `const receipt = data?.receipt || data || {}` 读取 `receipt.is_liked` 与 `receipt.is_rolled_back` 更新消息状态；
  2. 在 [App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx) 新增真实后端 `{"status": "success", "receipt": {...}}` 信封契约集成测试，完整覆盖 👍 点赞激活、👎 撤回柔化+徽章、以及再次点击 👎 恢复且保持 👍 独立；
  3. 实测前端全量单测 **`11 个测试文件 / 123 passed`**，Vite 生产构建通过（`587ms`）。

### 69. [已解决 / 教务整理引擎升级] 将白提子 (`backend/curator/`) 升级为 8 项沙盒工具的多轮流式 Agent 与实时轨迹工作台
- **现象描述**：原单轮 One-Shot JSON 规划器在 10+ 份长教案课题下易触 45s 超时 / 4096 输出截断并静默 `degraded`，且前端黑盒等待看不到过程。
- **解决路线（`/grill-me` 三问定案 + 4 步垂直 TDD 落地）**：
  1. **8 项独立教务沙盒工具集 ([tools.py](file:///d:/MeiWenfeng-Classroom/backend/curator/tools.py))**：实现 `list_course_files`、`read_course_file`（支持行号分页读取长教案）、`write_reference_file`、`delete_reference_file`、`update_glossary_terms`、`sync_lesson_index`（逐字节保护 `USER_OWNED`）、`update_course_settings`、`move_sandbox_file`（仅移动严禁删草稿/覆写）；继续通过全包静态扫描审计保障零触碰主导师记忆；
  2. **多轮流式执行器与 SSE 端点 ([agent.py](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py) / [prompts.py](file:///d:/MeiWenfeng-Classroom/backend/curator/prompts.py) / [router.py](file:///d:/MeiWenfeng-Classroom/backend/curator/router.py))**：新增 `CuratorAgentRunner.run_stream`（默认最多 12 轮、单轮 120s 超时不硬截断输出、原生 `reasoning_content` 与 `<think>` 双向流解析、走 `create_openai_client` 享 Sparkle 本地直连）与 `POST /api/curator/run/stream`、`POST /api/curator/stop`；任务完成、报错或手动停止均执行保证收尾（保留已完成改动 → 清理/重刷 ChromaDB → Git 提交 → 记 `curator_runs` 并明示真实错误原因，随时一键线性回滚）；
  3. **实时流式轨迹工作台 ([KnowledgeLibraryModal.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：保留「一键整理教案与术语」按钮 + 升级通用教务指令框，运行时同屏展示零 Emoji 折叠思考过程块、分步工具调用卡片（可展开查看输出）、流式 Markdown 总结、真实报错条与「停止整理」按钮；
  4. **TDD 回归闭环**：新增 [test_curator_agent.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_curator_agent.py) 并升级 [KnowledgeLibraryModal.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/KnowledgeLibraryModal.test.jsx) 测试 14；实测后端 `pytest -m "not slow" -q` **`301 passed, 2 deselected`**，前端 `11` 个测试文件 **`123 passed`**，Vite 生产构建通过（`1.02s`）。

### 70. [已解决 / 上下文报文与课程知识隔离] 拆分 `<retrieved_course_knowledge>` 独立知识卡片分区、按来源文件聚合标头并收紧课程知识库隔离
- **现象描述**：在「实时组装报文视窗」中，`Classroom_Knowledge` 知识卡片被直接与 `conversation_memory` / `Memory_Knowledge` 混拼塞入 `<retrieved_past_memory_archives>`，且缺乏来源文件标头；同时在具体课程中检索 `Classroom_Knowledge` 时会连带召回 `default` 日常随笔，导致课外资料串台。
- **解决路线（`/grill-me` 两点定案 + TDD 闭环）**：
  1. **带元信息检索与严格课程隔离 ([chroma_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py))**：新增 `ChromaRAGClient.retrieve_with_metadata()`（拉取 `documents` / `distances` / `metadatas`，返回含 `content`、`source_file`、`course_id`、`dataset` 的结构化条目），原 `retrieve()` 委托复用；收紧 `classroom_knowledge` 检索过滤为严格 `{"course_id": course_id}`（在专属课程内仅召回本课程知识卡片，不再串入 `default` 随笔；课外 `default` 仍检索日常随笔），同时保持 `memory_knowledge` 的 `$or` 策略使归档日记在课内仍可被召回；
  2. **双区块上下文解耦与按来源聚合 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py))**：新增 `_retrieve_dataset_items()` 兼容新接口与旧 Mock；将 `Classroom_Knowledge` 切片移入独立的 `<retrieved_course_knowledge>` 区块（附带 `[KNOWLEDGE CARD NOTICE: ...]` 说明其为参考资料卡片、非对话指令，需全文时调用 `read_file`），按 `source_file` 聚合归组在 `### 【知识卡片 | 来源：<source_file>】` 下（同文件多切片用 `---` 分隔）；保持 `<retrieved_past_memory_archives>` 纯粹仅含历史对话与记忆归档；`recalled_items` 透传 `source_file` 与 `course_id`；
  3. **前端召回溯源弹窗展示来源路径 ([ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx))**：在「课程讲义片段（只读溯源）」条目卡片头展示 `来源：<source_file>`；
  4. **TDD 回归闭环**：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 新增 `test_course_knowledge_and_past_memory_strictly_separated_and_grouped_by_source_bug_70` 与 `test_chroma_classroom_knowledge_strict_course_isolation_excludes_default_bug_70`，并在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) `TDD 33` 补齐 `来源：References/01_pointers.md` 断言；实测后端 `pytest -m "not slow" -q` **`303 passed, 2 deselected`**，前端 `11` 个测试文件 **`123 passed`**，Vite 生产构建通过（`1.16s`）。

### 71. [已解决 / 测试防污染红线] 补齐 `data/materials/` 全局测试隔离与运行时写保护红线，根除 `courses/course_a` 污染
- **现象描述**：`conftest.py` 缺少 `data/materials/` 全局隔离，`test_course_isolation_db.py` 与 `test_agent_tools.py` 运行时会向真实生产 `data/materials/courses/course_a` 及 `Sandbox/` 写文件。
- **解决路线（TDD 闭环）**：
  1. **全局测试目录隔离 ([conftest.py](file:///d:/MeiWenfeng-Classroom/backend/tests/conftest.py))**：新增 `autouse` 夹具 `isolate_materials_dir`，通过 `MATERIALS_DIR` 环境变量自动将全部测试重定向至 `tmp_path/test_materials`；
  2. **运行时生产写拦截红线 ([materials_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py) / [git_tracker.py](file:///d:/MeiWenfeng-Classroom/backend/curator/git_tracker.py))**：新增 `MaterialsManager._check_mutation_safety()`，测试环境下若任何写/删/创建课程/Git 初始化操作指向生产 `data/materials/` 则直接抛出 `RuntimeError("【全域红线拦截】...")`；
  3. **清理历史测试写入与污染目录 ([test_agent_tools.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_agent_tools.py))**：移除 `test_agent_tools.py` 中直写生产 `Sandbox` 的遗留代码，彻底删除生产目录 `data/materials/courses/course_a`，并在 [test_materials_courses.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_materials_courses.py) 新增红线拦截单测；实测全量 `pytest` 跑完后生产 `data/materials/` 零新增、零修改。

### 72. [已解决 / 目录架构重构] 将 `data/materials/` 重构为 `daily/default/` 与 `courses/<id>/` 层级对称双空间，并收口全后端路径与独立 Git 仓
- **现象描述**：原 `data/materials/` 根目录同时充当工作区根与 `default` 日常空间宿主（`.git`、`courses/` 与日常五件套平铺混排），易引发 AI 认知错位，且后端多处手拼 `courses/<id>` 分支，甚至导致 `routers/course.py` 误将课程提交写到顶层 `.git`。
- **解决路线（`/grill-me` 三问定案 + TDD 闭环）**：
  1. **单一路径出口与对称层级 ([materials_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/materials_manager.py))**：保持内部 `course_id = "default"` 零迁移，将 `_get_materials_dir(course_id)` 统一收口为 `daily/default/`（默认日常空间）与 `courses/<id>/`（正式课程空间）；`list_courses()` 与 `create_course()` 改走 `_get_base_materials_dir()`；
  2. **全后端路径与课程级 Git 仓收口 ([lesson_doc.py](file:///d:/MeiWenfeng-Classroom/backend/curator/lesson_doc.py) / [rag_reindexer.py](file:///d:/MeiWenfeng-Classroom/backend/curator/rag_reindexer.py) / [course_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/course_manager.py) / [glossary_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/glossary_manager.py) / [side_effects.py](file:///d:/MeiWenfeng-Classroom/backend/services/side_effects.py) / [mission_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/mission_manager.py) / [agent_tools.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_tools.py) / [sandbox_vfs.py](file:///d:/MeiWenfeng-Classroom/backend/services/sandbox_vfs.py) / [openclaw.py](file:///d:/MeiWenfeng-Classroom/backend/routers/openclaw.py) / [slash_handler.py](file:///d:/MeiWenfeng-Classroom/backend/services/slash_handler.py) / [routers/course.py](file:///d:/MeiWenfeng-Classroom/backend/routers/course.py) / [AGENTS.md](file:///d:/MeiWenfeng-Classroom/AGENTS.md))**：清除各模块重复手拼 `courses/<id>` 分支，并顺手修复 `routers/course.py` 中 `save`/`delete` 的 `WorkspaceGitTracker` 未传 `target_cid` 的隐藏缺陷；
  3. **生产目录无痛迁移与 Git 历史隔离**：将原 `data/materials/` 根下五件套及 `.git` 迁入 `data/materials/daily/default/`（完整保留全部历史提交与相对路径，并通过 `git rm -r --cached courses` 剥离早年误追踪的 `courses/` 记录），使 `data/materials/` 顶层仅余 `daily/` 与 `courses/`；
  4. **TDD 回归闭环**：新增 `test_default_course_maps_to_daily_default_and_courses_dir_bug_72` 等单测并清理旧测试中的 `_get_materials_dir` 粗糙 mock；实测后端 `pytest -m "not slow" -q` **`305 passed, 2 deselected`**，前端 `11` 个测试文件 **`123 passed`**，Vite 生产构建通过（`683ms`）。

### 73. [已解决 / 人物记忆时间连续性] 建立固定时间连续锚点、向量召回轻度新近度加权去重与跨会话压缩轻提醒 UI
- **现象描述**：跨会话对话时未满 10 轮的活跃 `Level 0` 轮次形成近期失忆空窗；`<recent_journal_summaries>` 按 `id DESC LIMIT 5` 混抓导致后压缩的 `L4` 远古月报倒挂插队；向量召回结果未按时间排序、未过滤当前会话与已升格 `compressed` 旧日记，容易产生时间跳跃与重复。
- **解决路线（`/grill-me` 三问定案 + 3 切片垂直 TDD 闭环）**：
  1. **固定时间连续锚点与上下文去重 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py) / [routers/chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py))**：`build_base_system_prompt` 接收 `session_id`；`<recent_journal_summaries>` 内拆分为「近期压缩日记摘要」（仅取活跃 `L1`–`L3`、严格排除 `L4+`、按正文 `【时间跨度】` 真实结束时间取最近 3 条并按时间正序呈现）与「跨会话近期未归档对话」（自动兜底注入非当前会话最近最多 4 轮活跃 `Level 0`，按时间正序）；`<retrieved_past_memory_archives>` 自动剔除当前会话、固定锚点已有内容及 `Memory_Knowledge` 中已被升格的 `compressed`/`rolled_back` 切片，最终按时间正序排布；
  2. **向量召回轻度新近度加权与跨会话计数接口 ([chroma_client.py](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py) / [routers/memory.py](file:///d:/MeiWenfeng-Classroom/backend/routers/memory.py))**：`retrieve_memory_with_metadata` 新增 `exclude_session_id`，在 `dist <= 0.75` 候选集内叠加轻度时间衰减加权（`max 0.06`、30 天衰减常数，语义相近偏向近期而强相关远期仍优先）并按时间正序返回；`GET /api/chat/memory/status?session_id=...` 新增返回 `cross_session_uncompacted_count`；
  3. **跨会话未压缩轻提醒条 UI ([App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx) / [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) / [index.css](file:///d:/MeiWenfeng-Classroom/frontend/src/index.css))**：新建或切换会话检测到其他会话仍有未归档 `Level 0` 时，在输入区上方展示零 Emoji 纯 SVG 温和提示条，提供「立即压缩归档」（一键沉淀后自动消隐）与「暂不压缩」（本会话隐藏并由后端兜底衔接跨会话 `Level 0` 尾段）；
  4. **TDD 回归闭环**：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 新增 4 项 Bug `#73` 后端单测，在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) 新增 `TDD 34`；实测后端 `pytest -m "not slow" -q` **`309 passed, 2 deselected`**，前端 `11` 个测试文件 **`124 passed`**，Vite 生产构建通过（`612ms`）。

### 74. [已解决 / 提示词分层与 KV-Cache 优化] 重构四层动静分离提示词架构，显著提升多轮 KV-Cache 前缀命中率与认知阅读顺序
- **现象描述**：原 `<agent_execution_protocol>`、`<recent_journal_summaries>` 及上课时的 `<course_settings>` / `<course_glossary>` 均塞在最后一条 `user` 消息尾部且排在每轮变动的 RAG 之后，导致每轮重复 Prefill ~1500–3000 tokens；且知识卡片、远期记忆与当前课次/模式顺序倒置，静态前缀中 `<response_format_rules>` 排在人设前并重复描述 `<system_pass />`。
- **解决路线（`/grill-me` 三问定案 + TDD 闭环）**：
  1. **Layer 0 永久静态前缀理顺 ([prompts.py](file:///d:/MeiWenfeng-Classroom/backend/services/prompts.py))**：按「`<character_persona>` → `<relationship_context>` → `<user_profile>` → `<pedagogy_and_worldview>` → `<response_format_rules>`」重排，不删减任何人设属性或卡片示范，同时消除 `<pedagogy_and_worldview>` 与 `<active_lesson_context>` 重复的 `<system_pass />` 细则；
  2. **四层 `ContextBundle` 动静分离与前缀上移 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py))**：为 `ContextBundle` 新增 `session_stable_context` 字段；`assemble_messages()` 将 `<agent_execution_protocol>`（Layer 0）与 `<recent_journal_summaries>` + 上课时的 `<course_settings>` / `<course_glossary>`（Layer 1）全部上移至 `Message 0` System Prefix（`<current_session_history>` 之前），确保跨轮不同 RAG 召回下 `Message 0` 字节级 100% 恒定吃满 KV-Cache；
  3. **Layer 3 尾部认知重排 ([context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py))**：尾部 `<system_injection>` 精简并严格按「本轮实时状态（`<active_atmosphere_mode>` → `<dynamic_attributes>` → `<active_lesson_context>` → `<course_assignments>` → `<due_misconception_review>` → `<ide_context>`）→ 本轮语义召回（`<retrieved_past_memory_archives>` → `<retrieved_course_knowledge>`）→ `<openclaw_gateway_status>` / `<current_time>` → 2 行极简 `[EXECUTION POINTER]`」排布，知识卡片与联想记忆紧贴 `<current_user_instruction>`；
  4. **TDD 回归闭环**：在 [test_context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/tests/test_context_manager.py) 新增 `test_four_layer_kv_cache_prefix_and_cognitive_order_bug_74`（验证四层完整顺序、无重复及跨轮 `Message 0` 字节级恒等），并同步更新既有位置断言；实测后端 `pytest -m "not slow" -q` **`310 passed, 2 deselected`**。

### 75. [已解决 / 前端键盘交互] 修复 `/` 快捷指令浮窗按 `Enter`/`Tab` 未选中填充完整指令及 `ArrowUp` 无法上移高亮
- **现象描述**：输入 `/` 弹出 `Quick Commands` 补全浮窗后，按方向键选择指令再按 `Enter` 未填入完整指令，反而直接输入了回车换行；同时按上方向键 `ArrowUp` 高亮不会向上移动。
- **解决路线（TDD 闭环）**：
  1. 修复 [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx#L1186-L1220) 中 `handleKeyDown`：增加中文输入法 `isComposing` 保护，补全 `ArrowUp` 循环上移（`(prev - 1 + len) % len`）、`Enter`（非 `Shift+Enter`）与 `Tab` 拦截默认换行并调用 `selectCommand(chosen)` 填入完整指令并关闭浮窗；
  2. 在 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx#L1915-L1920) 为当前激活 `.command-item` 绑定 `scrollIntoView({ block: 'nearest' })`，长指令列表键盘翻选时自动跟随滚动；
  3. 在 [App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx#L744-L775) 新增键盘上下切换与 `Enter`/`Tab` 选中回归测试；实测前端 `11` 个测试文件 **`125 passed`**，Vite 生产构建通过（`684ms`）。

### 76. [已解决 / 启动时序竞态] 修复应用启动时未等 `activeSessionId` 恢复就查询 `/api/chat/memory/status` 导致误弹跨会话压缩横幅
- **现象描述**：每次打开前端时，即便未归档的 `Level 0` 对话全部属于当前正要加载的会话，界面仍会抢先弹出「上一会话尚有 N 轮对话未压缩归档」提示条。
- **解决路线（TDD 闭环）**：
  1. 移除 [App.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.jsx#L525-L535) 初始化 `useEffect` 中不带 `session_id` 的提前 `fetchMemoryStatus()` 调用；
  2. 将监听 `activeSessionId` 的 `useEffect` 守卫收紧为 `if (!isBackendReady || !activeSessionId) return;`，且 `crossSessionUncompactedCount` 仅在 `activeSessionId` 非空时透传给 `ChatPanel`；
  3. 在 [App.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/App.test.jsx#L777-L821) 新增启动时序防误弹集成测试；实测前端 `11` 个测试文件 **`127 passed`**，Vite 生产构建通过（`1.37s`）。

### 77. [已解决 / 报文预览重复] 修复 `ChatPanel` 请求 `/api/chat/system_context` 漏传 `session_id` 导致预览窗重复展示当前会话对话
- **现象描述**：真实对话接口 `/api/chat/send` 已正确排除当前会话，但「实时组装报文视窗」与右上角 Token 估算调用 `/api/chat/system_context` 时未传 `session_id`，导致当前会话的近期未归档轮次同时出现在「跨会话近期未归档对话」和「当前窗口实时会话历史」中并虚高估算 Token。
- **解决路线（TDD 闭环）**：
  1. 在 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx#L1160-L1176) 的 `fetchSystemTokens` 请求体补全 `session_id: activeSessionId || null`；
  2. 在 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx#L1643-L1671) 新增 `TDD 35` 断言校验 `session_id` 透传；实测前端 `11` 个测试文件 **`127 passed`**，Vite 生产构建通过（`1.37s`）。

### 78. [已解决 / 移动端附件上传] 修复移动端点击回形针仅调起系统相册、无法选择 PDF/Word/Markdown 等文档文件的问题
- **现象描述**：手机浏览器（Android Chrome/Edge/厂商 ROM 及 iOS Safari）点击主聊天或教研助手「白提子」输入框的回形针附件按钮时，系统仅弹出图片/相册选择器，无法选取 `.pdf`、`.docx`、`.md`、`.txt`、`.xlsx` 等文档附件。
- **根因分析**：[`ATTACHMENT_ACCEPT`](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/attachments.js) 将 `image/*`、`video/*` MIME 类型与 `.pdf`、`.docx` 等点扩展名混写进 `<input type="file" accept={...}>`。移动端系统文件选择器遇到混写列表时会忽略点扩展名、仅识别媒体 MIME，从而强制拉起系统相册而隐藏文件管理器。
- **解决路线（方案 A / TDD 闭环）**：
  1. 移除 [ChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.jsx) 与 [CuratorChatPanel.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/workbench/CuratorChatPanel.jsx) 中附件 `<input type="file">` 的 `accept={ATTACHMENT_ACCEPT}` 限制，使 Android 可同时拉起「相册 + 文件管理器」、iOS 弹出原生「照片图库 / 拍照 / 选取文件」菜单；格式校验继续由前端 `isImageFile`/`isVideoFile` 与后端 `/api/chat/attachments/upload` 白名单兜底；
  2. 保留 [attachments.js](file:///d:/MeiWenfeng-Classroom/frontend/src/utils/attachments.js) 中 `ATTACHMENT_ACCEPT` 导出并加注移动端兼容说明，同步更新 [ChatPanel.test.jsx](file:///d:/MeiWenfeng-Classroom/frontend/src/components/ChatPanel.test.jsx) `TDD 12` 回归断言；验证单测与 Vite 生产构建全绿。

### 79. [已解决 / `ISSUE-114` Qwen4 思考链保留与采样对齐] 工具调用循环与 Qwen4 多轮历史独立保留 `reasoning_content`，对齐 Strata 采样与 `chat_template_kwargs`
- **现象描述**：本地 `Qwen4-35B-A3B` + `strata-kvmem-poly` 下，主对话与教研助手工具循环丢弃 `reasoning_content`，多轮历史按旧 `ISSUE-36` 剥离 `<think>`，且 `agent_executor.py` 硬编码 `temperature=1.0` 与顶层 `enable_thinking`，导致多步推理断层、KV 前缀反复击穿及 `off` 档温度被覆盖。
- **解决路线（TDD 闭环）**：
  1. [stream_parser.py](file:///d:/MeiWenfeng-Classroom/backend/services/stream_parser.py)、[agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 与 [curator/agent.py](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py) 在工具调用循环中独立累计并回传 `assistant_msg["reasoning_content"]`（不混入 `content` 与 L0 记忆，严守 `ISSUE-106`）；
  2. [context_manager.py](file:///d:/MeiWenfeng-Classroom/backend/services/context_manager.py)、[model_router.py](file:///d:/MeiWenfeng-Classroom/backend/services/model_router.py) 与 [routers/chat.py](file:///d:/MeiWenfeng-Classroom/backend/routers/chat.py) 按「本地 vs 云端」部署边界分流（不硬编码模型名）：本地端点通用将历史 `<think>` 提取为结构化 `assistant.reasoning_content` 透传，云端端点跨轮保持剥离以保护 DeepSeek/云端前缀计费，并在 [agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 内置 400 自动剥离重试与端点记忆；
  3. [agent_executor.py](file:///d:/MeiWenfeng-Classroom/backend/services/agent_executor.py) 移除硬编码 `temperature=1.0`（保留显式调用方覆写），[curator/agent.py](file:///d:/MeiWenfeng-Classroom/backend/curator/agent.py) 对本地端点省略硬编码 `temperature=0.2` 并共享 400 自动降级重试；本地端点 `reasoning_effort="off"` 改传 `chat_template_kwargs: {"enable_thinking": false}`；实测 Strata 实机 HTTP 200 生效，定向与宪法门禁 `pytest` 全绿。
