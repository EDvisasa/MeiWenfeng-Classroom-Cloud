# 媚吻锋随身课堂 (MeiWenfeng Classroom)

> 轻量化本地 Agentic 伴学与角色扮演教学引擎 — FastAPI + React + 独立多轮教务整理 Agent + 本地双轨 RAG + 自主记忆召回架构

---

## 📖 项目简介

**媚吻锋随身课堂**是一个完全独立运行的本地 Web 伴学与教学应用。后端基于 Python **FastAPI** 与标准 OpenAI 兼容直连客户端构建，前端采用 **React 19 + Vite 8**（并附带 `vscode-extension/` VS Code 侧边栏插件工程），通过分层上下文管线（`ContextManager`）、多轮工具执行器（`AgentExecutor`）、字符级响应拦截管道（`ResponsePipeline`）与独立教务整理引擎（`backend/curator/`），兼顾流式对话体验、跨学科课程沙盒教学、多轮后台教务整理与跨日长程记忆管理。

### 核心特性
- ✅ **UI 2.0 三栏工作台与杂志化交互体验** — 采用去顶栏三栏可拖拽布局、无框杂志化阅读流与底部实时遥测条；内置 **`light`（冷白极简）/ `paper`（暖米纸书卷）/ `dark`（深石板暗色）** 三套克制主题、左侧栏独立字号调节（`--ui-font-size`）与全局零占位交互式双轴悬浮滚动条；右侧多标签动态工作台（含全屏切换与 `3/5/4` 模块启动台）原生嵌入知识档案库、教务整理、变更记录、易错点、数据库、报文视窗、外观主题与数据备份页；新建会话首条消息自动生成标题，支持行内重命名与摘要展开。
- ✅ **双氛围模式、人设切换与本地操作权限分级** — 支持一键切换 **【生活 / 研学】** 与 **【精简 / 原版】** 人设，支持多模态图片上传与剪贴板粘贴提问；底部工具栏提供 **`Ask`（逐次询问）/ `Auto`（自动审核）/ `Full`（无限制）** 三档本地操作权限模式，灵活平衡沙盒安全与自动化效率。
- ✅ **流式渲染与完整教学闭环组件** — 原生支持 Markdown GFM 表格、`KaTeX` 数学公式（`$...$` / `$$...$$`，长公式横向自适应滚动）、三套主题自适应 **`Mermaid` 知识框图**（悬停全屏/复制/导出 SVG + 同步缓存防闪动）、知识档案库 **`Markmap` 交互式思维导图**（支持节点折叠缩放与嵌套 Mermaid 预渲染）、`<explainer>` 理论讲义卡、`<quiz>` 四选一互动测验卡、跨学科综合大作业卡（`HomeworkCard`）、沙盒 Diff 预览，以及支持「预览 / 分屏 / 编辑」与主动回忆留白填空的课后知识梳理卡一键落盘（自动对齐标题层级至 `USER_OWNED`）。
- ✅ **SQLite 在线安全热备与每日增量自动备份** — 右侧工作台内置「系统与配置 → 数据备份」模块与通用脚本 [`scripts/backup_personal_data.py`](scripts/backup_personal_data.py)，调用 SQLite 原生 `.backup()` 在线打包 `classroom.db` + `data/`（自动跳过可重建的 `rag_index/`）；手动快照（`mwf_backup_*.zip`）与每日自动快照（`mwf_auto_YYYYMMDD.zip`）双轨独立循环保留 10 份，自动备份内置 SHA-256 指纹校验（无变化静默跳过）。
- ✅ **12 工具四类正交智能体路由** — 集成 **`[Memory]`**（4）、**`[Workspace]`**（5）、**`[Web]`**（2）、**`[Collab]`**（1）共 12 个安全工具，支持 AST 级 Bash 防注入、高危操作人工确认（`HITL`）、多步无硬编码截断探索，并在前端自动收敛为多步卡片。
- ✅ **内置独立多轮教务整理 Agent（白提子）** — 位于 [`backend/curator/`](backend/curator)，配备 8 项独立教务沙盒工具，物理隔离主导师记忆与人设；支持流式思考展示、连续同类工具调用折叠合并、逐字节保护 `USER_OWNED` 人类笔记主权区、Git 快照与全链路线性一键回滚（磁盘 / SQLite / ChromaDB 同步还原）。
- ✅ **严格隔离的双轨 RAG 与上下文分舱** — 默认内置零依赖本地 **ChromaDB** 向量库（可选外部 RAG API），课程知识卡片（`Classroom_Knowledge`）与历史记忆归档（`Memory_Knowledge` / `conversation_memory`）在检索范围与组装报文中彻底分家：知识卡片独立呈现于 `<retrieved_course_knowledge>` 并按来源文件聚合标头，历史对话归档纯粹保留在 `<retrieved_past_memory_archives>`；支持 `/compact` 压缩、跨日四段式记忆衰减 `/summarize` 与主动日历/时间线/关键词回溯。
- ✅ **对称双空间课程架构、大纲进度与错题记忆曲线** — 工作区按 `data/materials/daily/default/`（日常空间）与 `data/materials/courses/<id>/`（正式课程）对称物理隔离且各自拥有独立 `.git` 仓库；支持 `/plan` 三态进度大纲与点击任意讲无缝切换、两步确认自然进阶、分级术语表（`Settings/glossary.json` 双向同步）以及错题驱动的 5 阶艾宾浩斯易错点追踪（`LDRs`）。
- ✅ **消息级可逆治理与召回溯源** — 助手回复下方提供纯 SVG 点赞 / 可逆撤回按钮，支持一键撤回或恢复单轮副作用（`References/` 教案、术语、易错点、作业单、记忆切片与好感/课时快照），编辑重发自动 LIFO 级联回滚；点击召回气泡可审查本轮召回的记忆与讲义来源并单条管控；内置 `DatabaseViewer` 支持多维自适应筛选。
- ✅ **多模型直连切换、思考强度控制与局域网跨屏** — 通过右侧工作台「模型与 API」标签页与底部渐进式重叠抽屉直连任意 OpenAI 兼容端点（DeepSeek、Gemini/Claude 兼容端点、本地 llama.cpp / LM Studio / Ollama），支持按模型持久化思考强度（`Auto` / `Off` / `Low` / `Medium` / `High`）与 `400` 自动降级；后端统一 `http_client.py` 自动为回环与局域网端点绕过系统代理（兼容 Sparkle / TUN），同时保留公网 API 代理通道；内置局域网 IP 白名单支持手机/平板同 Wi-Fi 访问。

---

## 📁 目录结构

```text
MeiWenfeng-Classroom/
├── backend/                          # Python FastAPI 后端
│   ├── main.py                       # 应用入口、本地免代理环境初始化、CORS 与局域网 IP 白名单
│   ├── database.py                   # SQLite Schema 初始化、渐进迁移与连接管理
│   ├── mcp_server.py                 # FastMCP 服务接口（暴露记忆检索与当前课程读取）
│   ├── requirements.txt              # Python 核心依赖声明
│   ├── curator/                      # 独立教务整理子工程（白提子，物理隔离主导师记忆）
│   │   ├── agent.py                  # ↳ 多轮流式执行器（SSE 实时轨迹、停止与保底收尾）
│   │   ├── tools.py                  # ↳ 8 项教务沙盒工具（读写教案/术语/配置/沙盒归档）
│   │   ├── service.py                # ↳ 教务运行编排、日志持久化与全链路线性回滚
│   │   ├── router.py                 # ↳ /api/curator/* 流式运行、停止、Diff 与回滚接口
│   │   ├── git_tracker.py            # ↳ 单课程独立工作区 Git 快照与回滚追踪器
│   │   ├── lesson_doc.py             # ↳ 单讲单文件 Lessons/ 渲染与 USER_OWNED 逐字节保护
│   │   ├── rag_reindexer.py          # ↳ 课程级 ChromaDB 增量同步、删源与全量重刷
│   │   └── prompts.py                # ↳ 独立教务整理系统提示词
│   ├── routers/                      # API 路由层
│   │   ├── chat.py                   # ↳ 流式对话、中断控制、会话存储与消息回滚
│   │   ├── course.py                 # ↳ 课题切换、大纲进度、作业/LDR/档案读写删除接口
│   │   ├── rag.py                    # ↳ 知识库同步与向量检索接口
│   │   ├── memory.py                 # ↳ 遗忘曲线衰减、单轮/单条记忆反馈治理与人设更新流
│   │   ├── files.py                  # ↳ 本地教学物料与沙盒安全读写路由
│   │   ├── models.py                 # ↳ 模型探测、切换与上下文预算查询
│   │   ├── db_viewer.py              # ↳ 内置只读数据库多维筛选审查接口
│   │   ├── openclaw.py               # ↳ OpenClaw 外部系统桥接接口
│   │   └── backup.py                 # ↳ SQLite 在线热备、每日自动增量备份与目录打开接口
│   ├── services/                     # 核心业务引擎（上下文管线/工具执行器/记忆检索/作业/LDR/术语/副作用回执等）
│   ├── scripts/                      # 独立联调探针与手工检查脚本
│   ├── tests/                        # pytest 自动化测试套件（SQLite + ChromaDB + data/materials 三重物理隔离）
│   ├── classroom.db                  # [运行期自动生成，.gitignore 屏蔽] 本地 SQLite 数据库
│   └── rag_index/                    # [运行期自动生成，.gitignore 屏蔽] Chroma 向量与模型缓存
├── frontend/                         # React + Vite 前端工作台（UI 2.0 三栏架构）
│   ├── AGENTS.md                     # 前端 UI 2.0 审美标准与交互防退化铁律
│   ├── src/
│   │   ├── components/               # ChatPanel / StatusPanel / DatabaseViewer / PreviewEditModal / MarkmapViewer
│   │   │   ├── chat/                 # ↳ MessageBlocks / MermaidBlock / BashApprovalCard / SessionListPopover
│   │   │   ├── layout/               # ↳ LeftSidebar（左侧品牌导航与历史会话分栏）
│   │   │   ├── workbench/            # ↳ RightWorkbench / LauncherGrid / PayloadTabPanel / ChangesTabPanel / BackupTabPanel
│   │   │   └── ...                   # ↳ KnowledgeLibraryModal / MissionProposalCard / QuizBlock / FileTree / CropModal
│   │   ├── hooks/                    # useColumnResize / useAutoHideScrollbars / useComposerController
│   │   ├── constants/commands.js     # 全局斜杠指令表 (SSOT)
│   │   ├── services/                 # commandDispatcher（指令分发）与 rollbackService（消息回滚）
│   │   ├── utils/                    # markdownPlugins.js / blockParser.js / cropImage.js
│   │   ├── styles/                   # base-and-chat.css / components-and-cards.css / curator-and-toolbar.css
│   │   ├── config.js                 # 跨端动态 API 寻址配置
│   │   ├── App.jsx                   # 主布局入口
│   │   └── index.css                 # 主题样式入口
│   ├── package.json                  # 前端脚本与依赖（含 Vitest 单测）
│   └── vite.config.js                # Vite 配置（绑定 0.0.0.0:12703）
├── vscode-extension/                 # VS Code 侧边栏 Webview 插件工程
├── data/                             # 用户本地学习资产与角色配置
│   ├── materials/                    # [.gitignore 全量本地隐私隔离，按双空间对称组织]
│   │   ├── daily/
│   │   │   └── default/              # 日常/课外探索空间（独立 .git + 五件套）
│   │   │       ├── Lessons/          # ↳ 课时总纲 syllabus.md 与单讲笔记（含 USER_OWNED 区）
│   │   │       ├── References/       # ↳ 理论讲义卡片（落盘自动同步至 RAG）
│   │   │       ├── Sandbox/          # ↳ 互动沙盒与按讲分目录演练草稿
│   │   │       ├── Settings/         # ↳ user_mission.md 与 glossary.json 双向同步镜像
│   │   │       └── LDRs/             # ↳ 错题驱动的 5 阶易错点追踪镜像
│   │   └── courses/
│   │       └── <course_id>/          # 正式课程空间（每门课独立 .git + 同构五件套 + course.json）
│   └── persona/simplified/           # 精简人设配置目录
├── docs/                             # 工程规范、规划文档与架构决策
│   ├── architecture/                 # ADR-000 ~ ADR-014 单文件 HTML 系统架构决策记录
│   ├── planning/                     # 路线图、冲刺工单 (01_sprint_tasks.md)、PLAN-05 架构蓝图与 bug-tracker.md
│   ├── reports/                      # 静态分析与架构评估报告快照
│   ├── GLOSSARY.md                   # 全局领域权威术语字典与双系统隔离表
│   ├── 00_doc_guidelines.md          # 文档分级存储、命名与元数据总纲
│   └── 01_dev_and_test_guide.md      # 自动化测试体系、性能准则与防污染红线
├── scripts/
│   └── backup_personal_data.py       # 通用 SQLite 在线安全热备与每日增量自动备份脚本（零隐私硬编码）
├── AGENTS.md                         # AI 智能体协作宪法与自动寻址路由表
├── pytest.ini                        # pytest 配置与 slow marker 定义
├── start.bat                         # Windows 一键初始化与全栈启动脚本
├── .env.example                      # 环境变量参考模板
└── README.md                         # 本文件
```

---

## 🚀 快速开始

### 前置要求
- **Node.js**（推荐 `18+`）
- **Python**（推荐 `3.10+`，已验证兼容 Python `3.13`）
- **模型配置**：准备可用的 OpenAI 兼容 API Key（如 DeepSeek 等），或本地运行 **Ollama / llama.cpp** 服务。
- **网络环境说明**：日常运行与本地/局域网模型对话无需代理（系统自动对 `127.0.0.1` / `localhost` / 局域网段绕过 Sparkle 等系统代理）；仅在**首次使用本地向量检索自动下载 HuggingFace 嵌入模型**或直连海外公网 API 时需确保网络可达，模型缓存后即可离线使用。

### 第一步：获取代码

```bash
git clone https://github.com/EDvisasa/MeiWenfeng-Classroom-Cloud.git
cd MeiWenfeng-Classroom-Cloud
```

### 第二步：启动服务

#### 方式 A：Windows 一键启动（推荐）
直接双击根目录下的 **[`start.bat`](start.bat)**，脚本会自动完成：
1. 若缺少 `.env`，自动复制 [`.env.example`](.env.example) 生成初始配置；
2. 自动创建并校验 `.venv` 虚拟环境，按需安装 [`backend/requirements.txt`](backend/requirements.txt)；
3. 自动检测并按需补充 [`frontend/package.json`](frontend/package.json) 依赖；
4. 自动清理占用 `12701` / `12703` 端口的残留进程并配置本机 `NO_PROXY`；
5. 通过 `concurrently` 在单窗口内并发拉起两个核心服务：
   - **前端 Vite 界面**：`http://localhost:12703/`
   - **FastAPI 后端服务**：`http://127.0.0.1:12701`

#### 方式 B：手动命令行启动（跨平台适用）

```bash
# 1. 初始化环境变量与 Python 虚拟环境
cp .env.example .env
python -m venv .venv
# Windows: .venv\Scripts\pip install -r backend/requirements.txt
# macOS/Linux: .venv/bin/pip install -r backend/requirements.txt
npm --prefix frontend install

# 2. 分别启动后端与前端（建议使用虚拟环境中的可执行文件）
python -m backend.main
npm --prefix frontend run dev
```

> 💡 **局域网跨屏访问**：项目默认内置局域网 IP 白名单校验，允许本机及 `192.168.x.x` / `10.x.x.x` / `172.16-31.x.x` 内网网段访问，可通过同 Wi-Fi 下的手机浏览器直接打开 `http://你的电脑局域网IP:12703`。

### 第三步：API 与路径配置
- 大模型的 Base URL、API Key、默认模型名以及 **自定义最大上下文 Tokens** 均可直接在右侧工作台 **「开始 → 模型与 API」** 标签页（或左下角快捷入口）中配置并即时生效。
- 如需自定义服务端口、HuggingFace 缓存路径、本地角色立绘目录（`IMAGE_DIR`）或原始/精简人设同步目录（`PERSONA_SOURCE_DIR` / `PERSONA_SIMPLIFIED_OUTPUT_DIR`），请编辑根目录 `.env`（参数说明见 [`.env.example`](.env.example)）。

---

## ⚙️ 核心架构解析

### 🤖 12 工具四类正交路由与 `AgentExecutor` 执行引擎
系统在 [`backend/services/agent_tools.py`](backend/services/agent_tools.py) 统一注册了 12 个工具，并按四类正交标签路由（适配云端大模型与本地小模型）：
- **`[Memory]` 主动记忆召回（4 个）**：
  - `get_memory_calendar`：按日历查看有对话/日记的活跃日期，查天/查月为空时渐进返回同月活跃日或同年活跃月；
  - `get_memory_timeline`：按单天、月份、年份或 `all` 顺/逆序浏览日记与会话摘要；
  - `search_memory`：支持空格多词打分、SQL `LIKE` 通配符转义与标准化时间戳优先排序；
  - `expand_memory`：展开完整日记正文或同会话上下文窗口，自动剥离历史内部控制标签。
- **`[Workspace]` 工作区与安全沙盒（5 个）**：
  - `read_file`（支持行号分页与 800 行截断保护，原生提取 `.pdf` / `.docx` 文本）、`grep_search`、`create_file`、`replace_file_content`（受路径守卫严格限定于当前课题沙盒 `courses/<id>/Sandbox/` 或 `daily/default/Sandbox/`）、`execute_bash`（AST 级高危指令拦截 + 前端 `BashApprovalCard` 人工确认机制）。
- **`[Web]` 联网检索与阅读（2 个）**：`web_search`（DuckDuckGo `ddgs`）与 `read_url_content`（`httpx` + `BeautifulSoup4` + `markdownify` 分页长文读取）。
- **`[Collab]` 外部系统协作（1 个）**：`call_openclaw_agent`（桥接 OpenClaw 原生网关）。

底层配合 [`context_manager.py`](backend/services/context_manager.py) 的“静先动后”上下文分层与 O(1) 尾部组装（锁定长会话前缀 KV-Cache 命中，知识卡片与历史记忆分舱隔离注入），以及 [`response_pipeline.py`](backend/services/response_pipeline.py) 的流式拦截、标签清洗、副作用回执记录与原子回滚守卫。

### 🧹 独立多轮教务整理引擎（白提子 · `backend/curator/`）
- **物理记忆隔离**：与主导师共用模型 API 配置，但静态全包审计强制约束其零触碰主导师聊天记录、记忆表与人设系统。
- **8 项沙盒工具多轮协作**：支持 `list_course_files`、`read_course_file`（行号分页读长教案）、`write_reference_file`、`delete_reference_file`、`update_glossary_terms`、`sync_lesson_index`（逐字节保留 `USER_OWNED` 人类笔记区）、`update_course_settings`、`move_sandbox_file`。
- **可观测与可回滚**：前端知识档案库内置「教务整理（白提子）」工作台，实时流式展示折叠思考、合并后的工具调用批次、操作摘要、Git Diff 审查与全链路一键线性回滚。

### 🧠 双轨 RAG 与双层记忆体系
- **教学与记忆物理隔离**：课程讲义写入 `Classroom_Knowledge`（按 `course_id` 严格隔离，课内不串入日常随笔，组装报文独立渲染于 `<retrieved_course_knowledge>` 并标注来源文件）；长期记忆归档写入 `Memory_Knowledge`，每轮原始切片存于 SQLite `memory_logs` 与 ChromaDB `conversation_memory`（支持单条记忆与单轮副作用双向撤回/恢复）。
- **可插拔向量后端**：默认内置即开即用的 ChromaDB；亦可在前端「API 设置」接入自定义外部 RAG API（`external`）。
- **动态遗忘曲线与会话防溢出**：支持自动阈值触发 / 手动 `/compact` 会话历史滚动浓缩，以及 `/summarize` 按日跨阶段提炼浓缩长期记忆。

### 🖥️ UI 2.0 三栏教研工作台与模块化标签页
- **三栏可拖拽与杂志化阅读流**：左侧栏收拢品牌徽标、「小白有话说」与「日常伴读」历史会话（支持首句自动拟题、行内重命名/删除与摘要展开）；中栏采用无框杂志化阅读流与底部实时遥测条；三栏边界及内嵌侧栏均支持拖拽调宽，原生滚动条全量 0px 隐藏并由交互式双轴悬浮滚动条接管。
- **右侧动态多标签工作台（`RightWorkbench` & `LauncherGrid`）**：启动台按 **课堂与导师**（导师状态 / 课程大纲 / 记忆中枢）、**知识与教务**（知识档案库 / 教务整理 / 易错点 LDR / 数据库查看器）、**系统与配置**（模型与 API / 外观与主题 / 报文视窗）三组归类，所有模块均以去重标题头的内嵌标签页形态运行，支持一键全屏展开。
- **知识档案与微交互闭环**：知识档案库内嵌预览/编辑合一（右上角铅笔 ↔ 保存自动切回预览并自动淡出提示）、悬停内联删除联动 RAG/Git；教务整理（白提子）与易错点（LDR）各自独占单窗格；数据库查看器内置多维自适应筛选与输入框内嵌 SVG 检索/重置控件。

---

## 📋 斜杠命令速查

在聊天输入框中输入 `/` 可触发联想补全与快捷菜单（契约定义见 [`frontend/src/constants/commands.js`](frontend/src/constants/commands.js) 与 [`backend/services/slash_handler.py`](backend/services/slash_handler.py)）：

| 类别 | 命令 | 支持别名 | 功能描述 |
| :--- | :--- | :--- | :--- |
| **课题与教学** | `/set_mission [目标]` | — | 设定或变更长期学习目标（进入审问定稿并生成 `MissionProposalCard`） |
| **课题与教学** | `/cancel_mission` | — | 取消当前目标设定草稿流程 |
| **课题与教学** | `/plan [course_id]` | — | 结合历史进度生成或动态修订课题分阶段大纲与课时知识点 |
| **课题与教学** | `/lesson [course_id]` | — | 开始或切入指定课题课时，锁定当前课题并切入【研学】授课状态 |
| **课题与教学** | `/next` | `/next_lesson` | 标记当前课时已完成并顺次切换至下一讲继续上课 |
| **课题与教学** | `/submit` | — | 提交沙盒/作业成果接受考核，进入苏格拉底式严格追问与进阶演进 |
| **课题与教学** | `/end_lesson` | `/下课`、`recess`、`dismiss` | 结算并封存当前课时状态，解除课题锁定并切回【生活】模式与日常归档 |
| **记忆与知识库** | `/compact` | — | 手动浓缩当前会话较早轮次为结构化纪要，防止上下文溢出 |
| **记忆与知识库** | `/summarize` | — | 触发遗忘曲线时间衰减，将未压缩交互切片沉淀为长期记忆 |
| **记忆与知识库** | `/prepare` | — | 将当前选中的讲义文件按课程命名空间分块同步至知识库（RAG） |
| **人物与人设** | `/reward` | — | 课后奖励互动，增加隐藏好感度并触发专属回馈 |
| **人物与人设** | `/cooldown` | `cooldown` | 降温转场，好感度阻尼回退并进入【静心专注 / 余韵温存】状态 |
| **人物与人设** | `/update_persona` | `/更新人设` | 根据最新长期记忆动态迭代并精简系统人设卡 |

> 注：用户在前端提交 `<quiz>` 选择题后，前端会自动通过内部指令 `/lesson_continue` 回传答题结果以更新 ZPD 难度与易错点记忆曲线，无需手动输入。

---

## 🧪 自动化测试与开发者指引

### 常用测试与构建命令

```bash
# 后端日常快速回归（跳过 @pytest.mark.slow 慢速集成测试）
.venv\Scripts\python.exe -m pytest -m "not slow" -q

# 后端全量测试（提交前完整验收）
.venv\Scripts\python.exe -m pytest -q

# 前端单测 (Vitest)
npm --prefix frontend test -- --run

# 前端生产构建校验
npm --prefix frontend run build
```

> ⚠️ **防污染红线**：后端 `pytest` 通过 [`backend/tests/conftest.py`](backend/tests/conftest.py) 自动将 `SQLite`、`ChromaDB` 与 `data/materials/` 三者全部重定向至独立临时目录，并在向量库与工作区管理器内置测试期运行时写保护拦截；手工联调生产端点请务必使用 `"dry_run": true` 或 `test-` 前缀会话，详见 [`docs/01_dev_and_test_guide.md`](docs/01_dev_and_test_guide.md)。

### 工程文档与 AI 协作寻址
接手二次开发或使用 AI 智能体协作时，请先阅读以下权威入口：
- **[`AGENTS.md`](AGENTS.md)**：智能体进入仓库的最高寻址路由表与交接自检协议。
- **[`frontend/AGENTS.md`](frontend/AGENTS.md)**：前端 UI 2.0 审美标准、组件微交互规范与视觉防退化铁律。
- **[`docs/GLOSSARY.md`](docs/GLOSSARY.md)**：全工程通用语言字典与“严肃教学底座 vs 角色扮演系统”双领域隔离法则。
- **[`docs/00_doc_guidelines.md`](docs/00_doc_guidelines.md)**：文档分级存储规范、YAML 元数据与 ASCII 文件命名铁律。
- **[`docs/01_dev_and_test_guide.md`](docs/01_dev_and_test_guide.md)**：TDD 规范、测试速度准则与数据库/工作区防污染守卫。
- **[`docs/planning/`](docs/planning)**：演进路线图（`00_project_roadmap.md`）、冲刺任务卡（`01_sprint_tasks.md`）、工作区与教务整理蓝图（`05_workspace_curator_and_homework_arch.md`）、UI 2.0 三栏工作台蓝图（`06_ui_2_0_workbench_arch.md`）、缺陷追踪（`bug-tracker.md`）与变更日志（`CHANGELOG.md`）。
- **[`docs/architecture/`](docs/architecture)**：长期生效的单文件 HTML 系统架构决策记录（`ADR-000` ~ `ADR-014`）。

---

*最后更新: 2026-12-23*
