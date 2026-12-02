# 学习配置与个性化偏好 (Learning Settings)

> **🔒 隐私保护与数据隔离说明**
> 本目录 (`data/materials/Settings/`) 用于保存学习环境的**个性化配置与契约**。

---

## 本目录存放什么

Settings 是"当前学习空间"的个性化配置区,由后端在授课与目标设定过程中动态写入,包含两类文件:

1. **`user_mission.md` —— 目标契约 (Mission Contract)**
   - 由 `/set_mission` 设定目标、用户签署 `<finalize_mission>` 后写入。
   - 结构固定为 `# Mission Objective` + `**Goal** / **Time Budget** / **Constraints** / **Verified Skill Level**` 四段,是 AI 导师判断"用户终极目标"的唯一权威来源。
   - 出现在目标所归属的学习空间:全局/default 课程写入 `data/materials/Settings/user_mission.md`;独立课程写入 `data/materials/courses/<course_id>/Settings/user_mission.md`。

2. **`glossary.json` —— 领域术语表 (Domain Glossary)**
   - 由导师触发 `<glossary term=...>定义</glossary>` 标签时动态收录,键为术语、值为释义。
   - 与 `course_progress` 表、`docs/GLOSSARY.md` 字典保持领域语义一致。

---

## 双层结构 (全局空间 vs 分课程隔离空间)

本 README 描述的是**全局/default 空间** (`data/materials/Settings/`)。每个独立课程会在
`data/materials/courses/<course_id>/Settings/` **镜像一份同构目录**,存放该课程自己的
`user_mission.md` 与 `glossary.json`,彼此隔离、互不污染。

---

## 核心准则

1. **本地环境适配**:
   保存用户当前的学习目标、时间预算、约束与术语偏好,供前端状态栏与教学调度读取。

2. **全量隐私屏蔽(禁止上云同步)**:
   涉及用户的学习契约与私密偏好,受 `.gitignore` 保护,仅于本地计算机流转,严禁上云同步。
