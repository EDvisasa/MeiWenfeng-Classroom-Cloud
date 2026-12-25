import os
import sqlite3
from datetime import datetime

# 获取当前文件所在文件夹，从而拼出绝对路径
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BACKEND_DIR, "classroom.db")

def get_db_connection():
    """获取 SQLite 连接，并开启外键支持、设为 dict 形式"""
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """初始化数据库表并预置初始数据"""
    conn = get_db_connection()
    cursor = conn.cursor()

    # 1. 创建表
    # 聊天会话
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS chat_sessions (
        id TEXT PRIMARY KEY,
        title TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 聊天消息
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        role TEXT,
        content TEXT,
        images TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
    );
    """)

    # 记忆日志
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS memory_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        content TEXT,
        summary TEXT,
        level INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active',
        session_id TEXT DEFAULT NULL,
        chroma_doc_id TEXT DEFAULT NULL
    );
    """)

    # 课程大纲与进度
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS course_progress (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase TEXT,
        topic TEXT,
        status TEXT,
        score INTEGER DEFAULT 0,
        zpd_coefficient REAL NOT NULL DEFAULT 1.0,
        consecutive_correct INTEGER NOT NULL DEFAULT 0,
        consecutive_wrong INTEGER NOT NULL DEFAULT 0,
        total_consecutive_wrong INTEGER NOT NULL DEFAULT 0
    );
    """)

    # 好感度表 (动态属性)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS affection (
        id INTEGER PRIMARY KEY,
        value INTEGER DEFAULT 50,
        social_status INTEGER DEFAULT 50,
        social_skills INTEGER DEFAULT 50,
        refractory_period INTEGER DEFAULT 0,
        daily_gain_date TEXT DEFAULT NULL,
        daily_gain_amount INTEGER DEFAULT 0,
        reunion_warmup_turns INTEGER DEFAULT 0,
        last_updated DATETIME
    );
    """)

    # 兼容性升级：如果表已经存在，则尝试动态添加新列
    try:
        cursor.execute("ALTER TABLE chat_sessions ADD COLUMN compact_summary TEXT DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE chat_sessions ADD COLUMN compact_cutoff_id INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE memory_logs ADD COLUMN session_id TEXT DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE memory_logs ADD COLUMN chroma_doc_id TEXT DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE memory_logs ADD COLUMN source_ids TEXT DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE affection ADD COLUMN social_status INTEGER DEFAULT 50")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE affection ADD COLUMN social_skills INTEGER DEFAULT 50")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE affection ADD COLUMN refractory_period INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE affection ADD COLUMN daily_gain_date TEXT DEFAULT NULL")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE affection ADD COLUMN daily_gain_amount INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE affection ADD COLUMN reunion_warmup_turns INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE course_progress ADD COLUMN total_consecutive_wrong INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    # 模型配置表
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS model_config (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE,
        protocol TEXT,
        base_url TEXT,
        api_key TEXT,
        is_active INTEGER DEFAULT 0,
        selected_model_id TEXT,
        max_context_tokens INTEGER DEFAULT 8192,
        is_custom_tokens INTEGER DEFAULT 0,
        supports_vision INTEGER DEFAULT 1,
        reasoning_effort TEXT DEFAULT 'auto'
    );
    """)

    # 兼容性升级：如果表已经存在，则尝试动态添加新列
    try:
        cursor.execute("ALTER TABLE model_config ADD COLUMN selected_model_id TEXT")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE model_config ADD COLUMN max_context_tokens INTEGER DEFAULT 8192")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE model_config ADD COLUMN is_custom_tokens INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE model_config ADD COLUMN supports_vision INTEGER DEFAULT 1")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE model_config ADD COLUMN supports_video INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE model_config ADD COLUMN reasoning_effort TEXT DEFAULT 'auto'")
    except sqlite3.OperationalError:
        pass

    # RAG 知识库后端配置表
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS rag_config (
        id INTEGER PRIMARY KEY DEFAULT 1,
        backend_type TEXT DEFAULT 'chromadb',
        ragflow_url TEXT DEFAULT 'http://localhost/api/v1',
        ragflow_key TEXT DEFAULT '',
        external_url TEXT DEFAULT '',
        external_key TEXT DEFAULT ''
    );
    """)

    # 用户的宏大目标 Mission (Matt Pocock 理念)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS user_mission (
        id INTEGER PRIMARY KEY DEFAULT 1,
        mission_text TEXT,
        last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 任务设定的临时审问表 (Hard Block Interceptor)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS mission_draft (
        id INTEGER PRIMARY KEY DEFAULT 1,
        goal TEXT,
        daily_time_budget TEXT,
        hard_constraints TEXT,
        current_skill_level TEXT,
        is_active INTEGER DEFAULT 0,
        last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 学习决策记录 LDR (Hybrid Storage)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS learning_decision_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        topic TEXT,
        evidence TEXT,
        implications TEXT,
        superseded_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(superseded_by) REFERENCES learning_decision_records(id)
    );
    """)

    # 核心课程术语字典表 Glossary (Matt Pocock 理念)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS glossary (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        term TEXT UNIQUE,
        definition TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 多课题实体主表 (ADR-013 & ISSUE-61)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 跨学科协商式作业任务表 (PLAN-05 / ISSUE-73)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS course_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id TEXT NOT NULL DEFAULT 'default',
        lesson_no INTEGER NOT NULL DEFAULT 1,
        title TEXT NOT NULL,
        requirements TEXT DEFAULT '',
        sandbox_dir TEXT NOT NULL,
        entry_file TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'assigned',
        feedback_summary TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 独立教务整理引擎工作日志表 (PLAN-05 / ISSUE-74)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS curator_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id TEXT NOT NULL DEFAULT 'default',
        action TEXT NOT NULL,
        summary TEXT DEFAULT '',
        git_commit_before TEXT DEFAULT '',
        git_commit_after TEXT DEFAULT '',
        affected_files TEXT DEFAULT '[]',
        rag_reindexed INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'completed',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 独立教务整理多轮对话历史表 (ISSUE-89，与主导师会话物理隔离)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS curator_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id TEXT NOT NULL DEFAULT 'default',
        role TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        metadata TEXT NOT NULL DEFAULT '{}',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)
    cursor.execute("""
    CREATE INDEX IF NOT EXISTS idx_curator_messages_course
    ON curator_messages(course_id, id);
    """)

    # 单轮副作用回执与可逆撤回状态表 (PLAN-05 / ISSUE-75)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS turn_side_effects (
        turn_id TEXT PRIMARY KEY,
        session_id TEXT DEFAULT '',
        course_id TEXT NOT NULL DEFAULT 'default',
        memory_log_id INTEGER,
        chroma_doc_id TEXT DEFAULT '',
        git_commit_before TEXT DEFAULT '',
        git_commit_after TEXT DEFAULT '',
        affected_files TEXT DEFAULT '[]',
        glossary_ids TEXT DEFAULT '[]',
        ldr_ids TEXT DEFAULT '[]',
        assignment_ids TEXT DEFAULT '[]',
        affection_snapshot TEXT DEFAULT '{}',
        progress_snapshot TEXT DEFAULT '[]',
        is_liked INTEGER NOT NULL DEFAULT 0,
        is_rolled_back INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 多课题运行时状态持久表 (Bug #55)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS course_runtime_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        selected_course_id TEXT DEFAULT 'default',
        active_course_id TEXT DEFAULT 'default',
        is_in_lesson INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)
    cursor.execute(
        "INSERT OR IGNORE INTO course_runtime_state (id, selected_course_id, active_course_id, is_in_lesson) VALUES (1, 'default', 'default', 0)"
    )

    # 兼容性升级：多课题隔离字段迁移 (ISSUE-61)
    for tbl in ["user_mission", "course_progress", "glossary", "mission_draft", "chat_sessions"]:
        try:
            cursor.execute(f"ALTER TABLE {tbl} ADD COLUMN course_id TEXT DEFAULT 'default'")
        except sqlite3.OperationalError:
            pass

    try:
        cursor.execute("ALTER TABLE course_progress ADD COLUMN lesson_no INTEGER DEFAULT 1")
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute("ALTER TABLE course_progress ADD COLUMN key_points TEXT DEFAULT ''")
    except sqlite3.OperationalError:
        pass

    # 术语表分级与分类字段迁移 (PLAN-05 / ISSUE-71)
    glossary_extra_cols = {
        "scope": "TEXT DEFAULT 'local'",
        "category": "TEXT DEFAULT ''",
        "lesson_no": "INTEGER DEFAULT NULL",
        "aliases": "TEXT DEFAULT '[]'",
        "status": "TEXT DEFAULT 'active'",
    }
    for g_col, g_ddl in glossary_extra_cols.items():
        try:
            cursor.execute(f"ALTER TABLE glossary ADD COLUMN {g_col} {g_ddl}")
        except sqlite3.OperationalError:
            pass

    # 学习决策记录 LDR 错题间隔复习列兼容性升级 (PLAN-05 / ISSUE-72)
    ldr_extra_cols = {
        "course_id": "TEXT DEFAULT 'default'",
        "lesson_no": "INTEGER",
        "misconception": "TEXT DEFAULT ''",
        "correction": "TEXT DEFAULT ''",
        "review_stage": "INTEGER NOT NULL DEFAULT 0",
        "next_review_at": "DATETIME",
        "last_reviewed_at": "DATETIME",
        "status": "TEXT NOT NULL DEFAULT 'active'",
    }
    for l_col, l_ddl in ldr_extra_cols.items():
        try:
            cursor.execute(f"ALTER TABLE learning_decision_records ADD COLUMN {l_col} {l_ddl}")
        except sqlite3.OperationalError:
            pass

    # 历史无 misconception 的旧 Mission Drift 行自动归档，绝不进入间隔复习队列
    try:
        cursor.execute(
            "UPDATE learning_decision_records "
            "SET status = 'archived', next_review_at = NULL "
            "WHERE COALESCE(TRIM(misconception), '') = '' AND COALESCE(status, 'active') = 'active'"
        )
    except sqlite3.OperationalError:
        pass

    for tbl in ["user_mission", "course_progress", "glossary", "mission_draft", "chat_sessions", "learning_decision_records"]:
        try:
            cursor.execute(f"UPDATE {tbl} SET course_id = 'default' WHERE course_id IS NULL OR course_id = ''")
        except sqlite3.OperationalError:
            pass

    # 2. 预置初始数据
    # 初始化全局日常记录文件
    cursor.execute("SELECT COUNT(*) FROM courses")
    if cursor.fetchone()[0] == 0:
        cursor.execute(
            "INSERT OR IGNORE INTO courses (id, name, status) VALUES ('default', '全局日常记录文件（通用）', 'active')"
        )

    # 初始化好感度
    cursor.execute("SELECT COUNT(*) FROM affection")
    if cursor.fetchone()[0] == 0:
        cursor.execute(
            "INSERT INTO affection (id, value, last_updated) VALUES (1, 50, ?)",
            (datetime.now().strftime("%Y-%m-%d %H:%M:%S"),)
        )

    # 初始化 RAG 配置（只插一次，默认用 chromadb）
    cursor.execute("SELECT COUNT(*) FROM rag_config")
    if cursor.fetchone()[0] == 0:
        cursor.execute(
            "INSERT INTO rag_config (id, backend_type, ragflow_url, ragflow_key, external_url, external_key) VALUES (1, 'chromadb', 'http://localhost/api/v1', '', '', '')"
        )

    # 仅在空库首次初始化时写入默认 OpenAI 兼容直连模型模板（已下线 LiteLLM 本地网关）
    cursor.execute("SELECT COUNT(*) FROM model_config")
    if cursor.fetchone()[0] == 0:
        default_models = [
            ("DeepSeek (在线)", "openai", "https://api.deepseek.com/v1", "", 1, "deepseek-chat"),
            ("Local OpenAI-Compatible", "openai", "http://127.0.0.1:8080/v1", "no-key-required", 0, "local-model"),
        ]
        for name, protocol, base_url, api_key, is_active, selected_model_id in default_models:
            try:
                cursor.execute(
                    "INSERT OR IGNORE INTO model_config (name, protocol, base_url, api_key, is_active, selected_model_id) VALUES (?, ?, ?, ?, ?, ?)",
                    (name, protocol, base_url, api_key, is_active, selected_model_id)
                )
            except sqlite3.Error:
                pass


    # 初始化课程大纲（如果为空）
    cursor.execute("SELECT COUNT(*) FROM course_progress")
    if cursor.fetchone()[0] == 0:
        default_syllabus = [
            ("第一阶段：环境与基础", "编程环境配置与基础语法入门", "active", 0),
            ("第一阶段：环境与基础", "变量数据类型与控制流逻辑", "pending", 0),
            ("第一阶段：环境与基础", "函数抽象与模块化编程思维", "pending", 0),
            ("第二阶段：核心进阶", "面向对象设计与类方法封装", "pending", 0),
            ("第二阶段：核心进阶", "异常处理与文件异步I/O操作", "pending", 0),
            ("第三阶段：架构实践", "API服务构建与网络通讯管线", "pending", 0)
        ]
        cursor.executemany(
            "INSERT INTO course_progress (phase, topic, status, score) VALUES (?, ?, ?, ?)",
            default_syllabus
        )

    # ZPD 指标列兼容性升级 (ISSUE-03)：为历史库补充最近发展区动态难度追踪列
    zpd_columns = {
        "zpd_coefficient": "REAL NOT NULL DEFAULT 1.0",
        "consecutive_correct": "INTEGER NOT NULL DEFAULT 0",
        "consecutive_wrong": "INTEGER NOT NULL DEFAULT 0",
    }
    for zpd_col, zpd_ddl in zpd_columns.items():
        try:
            cursor.execute(f"ALTER TABLE course_progress ADD COLUMN {zpd_col} {zpd_ddl}")
        except sqlite3.OperationalError:
            pass

    # 聊天消息图片列与单轮回执关联列兼容性升级
    try:
        cursor.execute("ALTER TABLE chat_messages ADD COLUMN images TEXT")
    except sqlite3.OperationalError:
        pass
    try:
        cursor.execute("ALTER TABLE chat_messages ADD COLUMN turn_id TEXT DEFAULT ''")
    except sqlite3.OperationalError:
        pass
    try:
        cursor.execute("ALTER TABLE memory_logs ADD COLUMN is_liked INTEGER NOT NULL DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    conn.commit()
    conn.close()
    print("Database initialized successfully.")

if __name__ == "__main__":
    # 简易测试，如果直接运行该文件，从环境变量加载并在当前目录建库
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(BACKEND_DIR), ".env"))
    init_db()
