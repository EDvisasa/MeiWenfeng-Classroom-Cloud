---
id: PLAN-05
title: 课程工作区所有权规范、独立教务整理引擎与全学科作业闭环架构蓝图
status: completed
created: 2026-12-09
completed: 2026-12-10
domain: learning-engine
---
# 05 - 课程工作区所有权规范、独立教务整理引擎与全学科作业闭环架构蓝图

> **制定日期**：2026-12-09  
> **前置对齐**：继承 [`PLAN-02`](file:///d:/MeiWenfeng-Classroom/docs/planning/02_learning_engine_arch.md) 核心教学哲学与 [`ADR-013`](file:///d:/MeiWenfeng-Classroom/docs/architecture/ADR-013_多课题物理沙盒隔离与课时授课闭环决策.html) 多课题隔离底座，正式定案并收口 [`bug-tracker.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/bug-tracker.md#L12-L80) 中的 `#59`–`#65` 架构债。  
> **用词规范**：严格遵守 [`docs/GLOSSARY.md`](file:///d:/MeiWenfeng-Classroom/docs/GLOSSARY.md) 双系统物理隔离铁律；底层模块、类名、表名及接口全部采用现代软件工程术语（严禁在技术标识中混入角色昵称）。

---

## 一、设计总则与核心产品原则

1. **用户是学生，不是教务管理员**：
   - 教案合并、去冗余、格式规整、术语筛查、按讲归位与 ChromaDB 向量重刷，全部默认由后台独立教务模块自动落盘执行，**不弹窗要求用户逐条审阅 Diff**，避免打断学习心流。
   - 安全性与可恢复性不靠人工点击确认，而靠**三道硬工程护栏**：**块级/目录所有权隔离** + **工作区独立 Git 追溯层 (`data/materials/.git`)** + **执行运行日志 (`curator_runs`)**。
2. **全学科通用（不限于编程代码）**：
   - 作业、演练与知识沉淀必须原生支持任意学科形态：原典批注、案例解析、数学推导、读书报告、代码项目等；不假设所有练习都能通过 `execute_bash` 跑单测。
3. **只长期保存高价值三件套，演练草稿可随时丢弃**：
   - 真正值得长期保存与回看的核心资产只有三类：**精炼教案 (`References/`)**、**单讲总览与个人知识框图 (`Lessons/` 内 `USER_OWNED` 区块)**、**易错点/认知纠偏 (`LDRs/`)**；
   - `Sandbox/` 定位为按讲归类的“演练草稿本 & 交作业区”，作业验收通过后，进度、项点与导师评语概括记入 `Lessons/`，草稿本身留作历史证明，空间大时可直接清理。
4. **教学与教务双引擎记忆物理隔离**：
   - 主教学引擎负责授课、随堂单点 `Quiz`、协商留作业、批改作业与引导自我总结；
   - 独立教务整理引擎（`backend/curator/`，界面交互别名“白提子”，复用当前 `model_router` API）**物理禁止访问主导师的情感与私密记忆表**（`memory_logs`、`memory_knowledge`、`affection`、`chat_sessions` 情感/日记数据完全隔离），仅按流程维护课程文件、教务数据表与课程知识向量。

---

## 二、五文件夹精确契约与块级所有权隔离

保持现有 **5 个标准子目录**（不新开第 6 个目录），在课程隔离空间 `data/materials/courses/<course_id>/`（及全局 `data/materials/`）下实行严格的职责与写权限划分：

| 目录 | 所有权与维护主体 | 精确职责与存放内容 | 文件格式与颗粒度契约 | RAG 同步策略 |
| :--- | :--- | :--- | :--- | :--- |
| **`Lessons/`** | **混合主权（块级隔离）**：<br>• `AI_MANAGED` 区块由规划与教务引擎维护<br>• `USER_OWNED` 区块仅用户主导（教务引擎代码级只读禁改） | 每讲/每章的**唯一总档案**：<br>1. 本讲详细知识点拆解清单与教案索引；<br>2. 本讲综合作业进度、考核项点、导师评语概括与草稿路径；<br>3. 学生的个人自我总结与知识框图。 | **每讲/每章严格仅留 1 个主 `.md` 文件**（如 `01_版本源流与注疏体系.md`）。DB `course_progress` 仅管轻量进度索引、状态、ZPD 与任务状态。 | 索引摘要按需同步（或仅索引 `References/` 避免与长文教案重复切片） |
| **`References/`** | **AI 全权维护区**（教务引擎可去冗余/合并/淘汰旧稿，Git 自动留底） | AI 课堂 `<explainer>` 产出的正式教案、理论卡片与外部参考白名单文档。 | 规范 `.md`（含统一元信息头：`course_id` / `lesson_no` / `topic` / `updated_at`）；**严禁混入练习草稿或代码题解**。 | **ChromaDB 核心知识源**：落盘/保存/整理后即时以相对路径 `source_file` 重刷向量 |
| **`Sandbox/`** | **共享实操区**（协商建模板、用户编辑提交、教务引擎按讲归位） | 当前活跃的演练场、草稿本与**交作业现场**（按讲分目录：`Sandbox/lesson_XX/`）。 | 全学科任意格式（`.md`、`.py`、`.c`、`.js`、`.html` 等）；前端资料树放开代码与 `.html` 可见性；**严禁AI将纯讲义写入此目录**。 | 不自动入 `Classroom_Knowledge`（避免草稿与未验收错题污染教案检索） |
| **`Settings/`** | **配置契约区（DB 双向同步）** | 1. `user_mission.md`：学习目标、每日时间预算、硬性约束、媒体偏好、基准水平；<br>2. `glossary.json`：分级分类的课程标准术语口径表。 | 磁盘保存自动回写 SQLite；通过教务引擎口头提需求改配置也同步写盘 + DB + Git commit。 | 不进 RAG，改为按需精准注入上下文 |
| **`LDRs/`** | **错题与认知纠偏归档区**（SQLite 调度 + `.md` 镜像导出） | **仅记录真实做错的易错点 / 概念误解 / 目标漂移**（绝不记流水账）。 | SQLite 驱动 5 阶间隔复习曲线；同步镜像可读 `.md` 供学生翻阅留存。 | 不走通用 RAG，由间隔复习调度器按到期时间精准注入 |

### `Lessons/` 单文件块级主权规范 (`Block-Level Ownership Isolation`)

每讲文件严格采用双锚点结构，教务引擎写入模块 (`LessonDocumentManager`) 必须通过解析器强制校验——**任何自动化更新只能替换 `AI_MANAGED` 区间，原封不动透传 `USER_OWNED` 区间**：

```markdown
# 课时 01：版本源流与注疏体系

<!-- AI_MANAGED:START -->
## 1. 本讲知识点拆解
- 核心项点 1：...
- 核心项点 2：...
- 关联教案：`References/01_第一阶_版本源流_xxx.md`

## 2. 作业与实操概括
- 作业状态：已完成 / 进行中 / 未布置
- 考核项点：...
- 导师评语概括：...
- 演练草稿目录：`Sandbox/lesson_01/`
<!-- AI_MANAGED:END -->

<!-- USER_OWNED:START -->
## 3. 我的知识总结与知识框图
（每讲结束提醒用户填写；用户可要求 AI 起草初版框图，后续仅在用户主动指示时协助迭代，后台教务整理绝对禁改）
<!-- USER_OWNED:END -->
```

---

## 三、核心数据模型与运行机制演进

### 1. 上下文精准注入（彻底解耦氛围按钮）
- **触发条件**：仅与**授课状态 (`is_in_lesson == True`)** 以及课程指令（`/lesson`, `/plan`, `/submit`, `/next`）绑定，**与右上角“生活/研学”氛围切换按钮无关**。下课回归日常闲聊时零注入。
- **注入内容（严格控制 Token 占用，避免稀释注意力）**：
  1. `<course_settings>`：当前课程精简 `user_mission`（目标、时间预算、硬约束、基准水平）；
  2. `<course_glossary>`：从 SQLite `glossary` 仅抽取 **`scope='global'`（每课上限 10–15 条核心底座词）** + **`scope='local' AND lesson_no = 当前课时`** 的局部词；
  3. `<active_lesson_context>`：当前课时号、本讲知识点拆解摘要、队列下一讲、两步确认推进契约；
  4. `<due_misconception_review>`（仅当有到期 `LDR` 时，每次最多注入 **1 条**）。

### 2. 分级术语表 (`glossary`) 维护契约
- SQLite `glossary` 扩展字段：`scope` (`'global'` | `'local'`)、`category`（分类名，如“干支基础/外设硬件”）、`lesson_no`、`aliases`（近义词/弃用俗称）、`status` (`'active'` | `'deprecated'`)。
- 课堂中 AI 产出的 `<glossary>` 先以待整理状态收录；白提子整理时执行**清洗降噪**：淘汰低价值水词、合并近义重复词条（如 `三元（天元、地元、人元）` 与 `三元`）、归类并划分 `global` / `local`，然后双向同步写入 `Settings/glossary.json`。

### 3. 错题驱动 + 间隔复习 `LDR` 引擎 (`learning_decision_records`)
- **严格写入边界**：仅当学生**真实答错**（随堂 `Quiz` 错题、作业批改暴露的误区、对话中明显的认知偏差）或目标漂移时写入，严禁记录“完成了某课”类流水账。
- **SQLite 表结构扩展**：新增 `course_id`、`lesson_no`、`misconception`、`correction`、`review_stage`（0~5）、`next_review_at`、`status`（`'active'` | `'graduated'` | `'dismissed'`）。
- **5 阶间隔记忆曲线**：`1 天 → 3 天 → 7 天 → 15 天 → 30 天`。
  - 平时不反复死磕同一知识点；仅当到达 `next_review_at` 且后续上课进行到随堂测验环节时，系统挑选 **最多 1 条** 到期记录，让导师自然穿插 1 道巩固 `Quiz`：
    - 答对 → `review_stage + 1`，推后至下一间隔；通过第 5 阶自动置为 `graduated`（留档归档，不再注入）；
    - 答错 → `review_stage` 回退并缩短复习间隔。
- **人类一键取消权**：前端提供每条 `LDR` 的**「忽略 / 取消记录 (`dismiss`)」**操作，纠偏 AI 误判。

### 4. 单讲闭环：单点 Quiz · 必要总结 · 可选协商式作业 (`course_assignments`)
- **环节 1 — 讲授 + 单点 `Quiz`**：按 `Lessons/xx.md` 拆解好的知识点逐项讲透，用单点 `Quiz` 巩固当前概念。
- **环节 2 — 课后必要项（个人总结与知识框图）**：本讲核心讲完后，系统/导师固定提醒用户沉淀本讲总结（可直接编辑 `Lessons/xx.md` 的 `USER_OWNED` 区，或让 AI 先起草第一版知识框图再共同完善）。
- **环节 3 — 课后可选项（全学科协商式综合作业）**：
  - **禁止静默强留**：仅在讲完本讲知识点后由导师询问“是否布置综合实战作业”，或由用户主动提出；**必须允许讨价还价**（调整难度、篇幅或直接跳过）；
  - **新建作业单 (`course_assignments`)**：学生确认接下后，写库记录（`id`, `course_id`, `lesson_no`, `title`, `requirements`, `sandbox_dir`, `entry_file`, `status`: `assigned` | `submitted` | `revision_needed` | `verified` | `cancelled`, `feedback_summary`）并在 `Sandbox/lesson_XX/` 创建作业模板文件；
  - **UI 显式提醒与一键交作业闭环**：前端状态栏/课堂卡片醒目展示待完成作业 → 用户点击卡片直接打开编辑器修改保存 → 点击**「提交批改」**将明确文件路径回传给导师 → 导师必须真实调用 `read_file` 审阅（代码类可选配 `execute_bash` 验测，文科/推导类逐条批注）→ 通过后标记 `verified`，并将进度、项点、评语概括与 `Sandbox/lesson_XX/` 路径同步写入 `Lessons/xx.md` 的 `AI_MANAGED` 区。

---

## 四、独立教务整理引擎 (`backend/curator/`) 与工作区 Git 追溯设计

作为内置在后端的**独立、高内聚、可平滑迁移子工程模块**（目录：`backend/curator/`）：

```text
backend/curator/
├── __init__.py
├── git_tracker.py        # 管理 data/materials/.git 独立本地仓库：init / commit / log / diff / rollback
├── lesson_doc.py         # Lessons/ 单文件解析器：强制保护 USER_OWNED 块，仅允许改写 AI_MANAGED 块
├── rag_reindexer.py      # 课程级 ChromaDB 增量重刷：按相对路径 source_file 删旧建新，强制绑定 course_id
├── prompts.py            # 版本化专职教务提示词（教案去冗余合并、术语分级筛选、Settings 变更解析）
├── service.py            # CurriculumCurator 核心编排：按固定流程执行整理/改配置并写 curator_runs 日志
└── router.py             # 独立 FastAPI 路由：/api/curator/organize, /api/curator/settings, /api/curator/runs, /api/curator/rollback
```

### 硬性安全与隔离契约
1. **记忆零交叉**：`backend/curator/` 严禁 import 或查询 `memory_logs`、`memory_knowledge`、`affection`、`chat_sessions`（可通过单测静态检查与运行时隔离保障）。
2. **共享模型出口**：调用 `backend.services.model_router` 复用现有大模型配置。
3. **Git 自动留底与一键撤销**：
   - 首次初始化在 `data/materials/` 下创建独立 `.git`（主项目 `.gitignore` 已屏蔽 `data/materials/`，双仓库零冲突）；
   - 每次白提子执行文件整理、改写 `Settings/`、合并删旧讲义、按讲归位 `Sandbox/` 后自动生成结构化 commit，并记录 `commit_hash`、`changed_files`、`summary` 到 SQLite `curator_runs` 表；
   - 用户随时可在界面查看“白提子工作日志”与 Diff，支持按 `run_id` / `commit_hash` 一键撤销回滚（回滚后同样自动重刷 ChromaDB 向量）。
4. **明确触发入口**：
   - **「一键整理教案」按钮**：触发白提子对当前课程运行教务整理（整理 `References/` 去冗余合并 → 清洗分级 `glossary` → 同步 `Lessons/` `AI_MANAGED` 区与 `Sandbox/` 按讲落位 → Git commit → 重刷 ChromaDB）；
   - **教务配置指令入口**：用户直接对白提子提需求（如“每天改成学 40 分钟”“不要推视频”）→ 修改 `Settings/user_mission.md` & SQLite `user_mission` → Git commit → 写 `curator_runs`。

---

## 五、单轮副作用可逆撤回、召回溯源治理与数据库筛选 (`ISSUE-75`)

为彻底解决“AI 偶发答偏污染记忆/教案/术语”与“历史错误记忆被反复召回”两大痛点，在对话交互与数据库查看层补充一套**完全可逆的反馈治理闭环**：

1. **消息气泡下方 👍 / 👎 纯 SVG 按钮与可逆撤回 (`turn_side_effects`)**：
   - `ResponsePipeline` 每次执行完本轮副作用后，将当轮变更清单写入 `turn_side_effects`（含 `memory_log_id`、`chroma_doc_id`、`git_commit_before`/`after`、受影响 `References/*.md`、`glossary_ids`、`ldr_ids`、`progress_snapshot`、`affection_snapshot`、`is_rolled_back`）；
   - **点 👎（Toggle 软撤回）**：`memory_logs.status` 置 `'rolled_back'`（[`chroma_client.py`](file:///d:/MeiWenfeng-Classroom/backend/services/chroma_client.py) 实时过滤不召回，且对话上下文跳过该条）；本轮 `References/*.md` 经 `WorkspaceGitTracker` 撤回并从 `Classroom_Knowledge` 移除切片；`glossary` / `LDR` 软标 `'rolled_back'`；未冲突的进度/属性按快照回退；
   - **手误再点 👎（取消撤回 / 恢复正常）**：因为采用**软状态 + Git 快照**而非不可逆硬删，再次点击 👎 即可将记忆、`glossary`/`LDR` 切回 `'active'`，从 Git 恢复文档并自动重刷向量（若后续已叠加新进度改动，则保留后续进度并提示）；
   - **点 👍（认可/收藏，`is_liked = 1`）**：记录用户认可的高价值回复；在白提子整理教案或压缩记忆时作为高保留权重参考，同时便于在数据库查看器中按收藏筛选回看。
2. **可点击「本次召回记忆气泡」溯源弹窗**：
   - 后端在 `system_hint`（`成功检索并加载：X 个讲义片段 和 Y 个长期记忆`）中附带精简 `recalled_items` 元数据列表；
   - 点击该聊天气泡弹出**「本次召回历史明细」弹窗**，逐条展示被召回的对话记录/讲义切片，并在每条右侧提供 **👍（点赞收藏）** 与 **👎（标为 `rolled_back` / 再次点击恢复）**，一键掐断错误记忆在后续轮次中反复被召回的循环。
3. **数据库查看器多维筛选 (`DatabaseViewer.jsx` & `db_viewer.py`)**：
   - 为 `memory_logs`（及兼容的教务表）新增组合筛选条件：**日期区间（`date_from` / `date_to`）**、**关键词（`keyword`）**、**状态（`active` 激活 / `rolled_back` 回滚 / `compressed` 压缩 / `archived` 归档）**、**点赞收藏（`is_liked = 1`）**。

---

## 六、分期实施路线图与工单映射 (`ISSUE-70` – `ISSUE-75`)

所有改动按低风险、强验证、渐进交付原则拆分为 **6 期工单**（详细验收标准见 [`01_sprint_tasks.md`](file:///d:/MeiWenfeng-Classroom/docs/planning/01_sprint_tasks.md)）：

| 阶段 | 对应工单 | 收口缺陷 | 核心交付物 |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **[ISSUE-70]** (`DONE`) | `#59` | 工作区独立 Git 追溯层 (`WorkspaceGitTracker`)；`<explainer>` 自动入库 ChromaDB；补全 `/prepare`、`rag.py`、`memory_decay.py` 的 `course_id` 传递；改相对路径 `source_file` 根治覆盖污染。 |
| **Phase 2** | **[ISSUE-71]** (`DONE`) | `#60`, `#62` | `Lessons/` 单文件知识点拆解 + 块级主权解析器 (`AI_MANAGED` / `USER_OWNED`)；`Settings/user_mission.md` 保存双向回写 DB（清 `id=1` 硬编码）；`glossary` 分级 (`global`/`local`)；`is_in_lesson` 精准上下文注入。 |
| **Phase 3** | **[ISSUE-72]** (`DONE`) | `#61`, `ISSUE-02` | `learning_decision_records` 错题写入 + 5 阶间隔复习调度器 + 上课自然穿插回测 + 前端一键 `dismiss` 取消误判 + `LDRs/` 文档镜像。 |
| **Phase 4** | **[ISSUE-73]** (`DONE`) | `#63`, `ISSUE-01` | 全学科协商式作业闭环（`course_assignments`、待办作业提醒 UI、点击编辑提交批改、评语概括写入 `Lessons/`）；`SandboxVFS`/读搜工具课程隔离；资料树放开代码与 `.html`；课后必要总结引导。 |
| **Phase 5** | **[ISSUE-74]** (`DONE`) | `#64`, `#65` | 独立教务整理引擎 (`backend/curator/` 记忆物理隔离、`curator_runs` 日志、一键整理按钮、Settings 配置指令、Git 历史回滚)；统一课程双源、收紧无锁 `/course/active`、文档裁剪 `<community_delegate>`。 |
| **Phase 6** | **[ISSUE-75]** (`DONE`) | 体验闭环 | 消息级 👍/👎 纯 SVG 按钮与**可逆**单轮副作用撤回 (`turn_side_effects`)；可点击「召回记忆气泡」溯源治理弹窗；`DatabaseViewer` 按日期/关键词/状态/收藏多维筛选。 |

---

## 七、前置历史残留清理记录（已于 2026-12-09 经用户确认清理完成）

1. **ChromaDB `classroom_knowledge` 中 `14` 条缺 `course_id` 键的旧测试切片**（对应 6 份早期 STM32/FreeRTOS 文档）：已于 2026-12-09 经用户确认全部清空（`before_total=14 -> after_total=0`）。
2. **空测试目录 `data/materials/courses/course_a/`**（仅含 1 个测试遗留 `Lessons/syllabus.md`）：已于 2026-12-09 经用户确认物理删除。
