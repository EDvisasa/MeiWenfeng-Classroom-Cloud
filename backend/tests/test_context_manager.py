import pytest
from backend.services.context_manager import get_cross_reference_protocol, build_base_system_prompt

def test_get_cross_reference_protocol_structure():
    """
    验证 get_cross_reference_protocol() 是否正确包含分回合工具调用与独白约束规则，
    确保大模型在调工具回合不输出多余文本或独白标签。
    """
    protocol = get_cross_reference_protocol()
    
    # 验证核心分流关键字与防 XML 标签幻觉规则
    assert "Tool Calling Turn" in protocol
    assert "Final Dialogue Turn" in protocol
    assert "Emit ONLY the native tool call silently" in protocol
    assert "pseudo-XML tags (`<call_openclaw_agent>...`)" in protocol
    
    # 验证 GPS 导航锚点 (Cross-reference)
    assert "(Cross-reference: <environment_constraints>)" in protocol
    assert "(Cross-reference: <response_format_rules>)" in protocol
    assert "(Cross-reference: <response_format_rules>, <dynamic_property_update_rules>)" in protocol

def test_build_base_system_prompt(mock_db_path):
    """
    验证 build_base_system_prompt 能正常构建系统提示词并隔离生产库，
    并在传入 IDE 光标选区及选中代码片段时准确构建 <ide_context> 区域提示词。
    """
    from backend.services.context_manager import ContextBundle

    prompt, kb_count, mem_count = build_base_system_prompt(
        last_user_msg="请解释这段代码",
        persona_type="default",
        current_file_path="/path/to/app.js",
        cursor_line=15,
        selection_start_line=10,
        selection_end_line=20,
        selected_text="function hello() { return 'world'; }",
    )
    assert isinstance(prompt, (str, ContextBundle))
    assert len(prompt) > 0
    assert kb_count >= 0
    assert mem_count >= 0
    assert "<ide_context>" in prompt
    assert "- Highlighted Region: Lines 10 to 20" in prompt
    assert "function hello() { return 'world'; }" in prompt


def test_assemble_messages_injects_timestamp():
    """
    TDD [Bug #5 / Bug #9] 回归用例:
    验证 assemble_messages 仅针对 role == 'user' 前置精简时序标尺 [YYYY-MM-DD HH:MM]，
    绝不对 assistant 对白前置时间戳，保持 <think> 开头。
    """
    from backend.services.context_manager import assemble_messages
    messages = [
        {"role": "user", "content": "早上讨论的那个问题", "timestamp": "2026-07-05 08:30:00"},
        {"role": "assistant", "content": "<think>\n1. User Intent...\n</think>\n*轻笑* 好呀，什么问题？<monologue>哼~</monologue>", "timestamp": "2026-07-05 08:30:05"},
        {"role": "user", "content": "就是关于GPIO的", "timestamp": "2026-07-05 10:00:00"},
    ]
    assembled = assemble_messages(messages, "你是导师媚吻锋")

    user_msgs = [m["content"] for m in assembled if m["role"] == "user"]
    assistant_msgs = [m["content"] for m in assembled if m["role"] == "assistant"]

    assert "[2026-07-05 08:30] 早上讨论的那个问题" in user_msgs[0]
    assert "[2026-07-05 10:00] 就是关于GPIO的" in user_msgs[1]
    for amsg in assistant_msgs:
        assert not amsg.startswith("[2026-07-05"), f"Assistant message should not start with timestamp: {amsg}"
        assert amsg.startswith("<think>"), f"Assistant message must cleanly start with <think>: {amsg}"

def test_assemble_messages_filters_system_info_bug_6():
    """
    TDD [Bug #6] RED step:
    验证 assemble_messages 在洗净边界（Sanitization Seam）建立合法 LLM 角色白名单 {"user", "assistant", "system"}，
    彻底拦截并过滤掉 role == 'system_info' 等 UI 提示卡片报文，防止对话记忆污染。
    """
    from backend.services.context_manager import assemble_messages
    messages = [
        {"role": "user", "content": "你好"},
        {"role": "system_info", "content": "🔍 成功检索并加载 3 条相关资料..."},
        {"role": "assistant", "content": "夫君，你来啦~"},
        {"role": "system_info", "content": "⚠️ 当前沙盒代码未保存"}
    ]
    system_prompt = "你是导师媚吻锋"
    assembled = assemble_messages(messages, system_prompt)
    
    roles = [m["role"] for m in assembled]
    assert "system_info" not in roles
    assert len([m for m in assembled if m["role"] == "system"]) == 1 # Index 0 static system
    assert len([m for m in assembled if m["role"] == "user" and "[下一轮提问等待中" not in m["content"]]) == 1
    assert len([m for m in assembled if m["role"] == "assistant"]) == 1


def test_context_bundle_contract_and_three_step_pipeline(mock_db_path):
    """
    TDD [ISSUE-10] RED step:
    验证 build_base_system_prompt 返回结构化的 ContextBundle 对象，
    并且 assemble_messages 能够接收 ContextBundle 完成标准化三步组装管线（不再使用魔法字符串切割）。
    """
    from backend.services.context_manager import build_base_system_prompt, assemble_messages, ContextBundle
    
    bundle, kb_count, mem_count = build_base_system_prompt(last_user_msg="测试消息", persona_type="default")
    assert isinstance(bundle, ContextBundle)
    assert hasattr(bundle, "static_system_prompt")
    assert hasattr(bundle, "dynamic_tail")
    
    messages = [{"role": "user", "content": "测试问候"}]
    assembled = assemble_messages(messages, bundle)
    assert len(assembled) >= 2
    assert assembled[0]["role"] == "system"
    assert bundle.static_system_prompt in assembled[0]["content"]
    assert "<current_session_history>" in assembled[0]["content"]
    assert "<system_injection>" in assembled[-1]["content"]


def test_assemble_messages_ignores_empty_assistant_placeholder_bug_7():
    """
    TDD [Bug #7] 回归用例:
    验证 assemble_messages 能够自动忽略并过滤内容为空或纯空白的 assistant 消息（如前端等待流式返回时的占位符），
    防止对空内容错误拼接时间戳前缀（变成 [2026-07-05 04:18] ），造成末尾残留无效空消息报文。
    """
    from backend.services.context_manager import assemble_messages
    messages = [
        {"role": "user", "content": "臭宝！来找你啦", "timestamp": "2026-07-05T04:18:00Z"},
        {"role": "assistant", "content": "", "timestamp": "2026-07-05T04:18:02Z"},
        {"role": "assistant", "content": "   ", "timestamp": "2026-07-05T04:18:03Z"}
    ]
    assembled = assemble_messages(messages, "你是导师")
    assistant_msgs = [m for m in assembled if m["role"] == "assistant"]
    assert len(assistant_msgs) == 0, f"Expected 0 assistant messages, got {len(assistant_msgs)}: {assistant_msgs}"


def test_assemble_messages_o1_tail_injection_no_reverse_scanning_bug_12():
    """
    TDD [Bug #12 / ISSUE-11]:
    验证尾部夹层在末尾非 user（无论是 assistant 还是 system）时绝不倒序污染历史 user 提问，
    而是独立挂载到末尾 [下一轮提问等待中] 容器。
    """
    from backend.services.context_manager import assemble_messages

    assembled_asst_end = assemble_messages([
        {"role": "user", "content": "问题1"},
        {"role": "assistant", "content": "回答1"},
    ], "你是导师")
    user_1 = [m for m in assembled_asst_end if "问题1" in m["content"]][0]
    assert "<system_injection>" not in user_1["content"], "Historical user message should not contain system_injection when turn ended with assistant!"

    assembled_sys_end = assemble_messages([
        {"role": "user", "content": "前期历史提问"},
        {"role": "assistant", "content": "前期历史回答"},
        {"role": "system", "content": "动态环境参数变更与通知"},
    ], "你是导师")
    user_msg = [m for m in assembled_sys_end if "前期历史提问" in m["content"]][0]
    assert "<system_injection>" not in user_msg["content"], "Historical user message must NEVER be polluted by reverse scanning!"

    last_msg = assembled_sys_end[-1]
    assert last_msg["role"] == "user", "When last physical message is not user, should append a user container for injection"
    assert "[下一轮提问等待中 / Waiting for next prompt]" in last_msg["content"], "Should contain waiting prompt container"
    assert "<system_injection>" in last_msg["content"], "New container should carry system_injection"

def test_assemble_messages_injects_openclaw_gateway_status():
    """
    TDD [ISSUE-17]:
    Verify assemble_messages injects canonical <openclaw_gateway_status> tag
    into dynamic tail injection per docs/GLOSSARY.md ubiquitous language.
    """
    from unittest.mock import patch
    from backend.services.context_manager import assemble_messages
    messages = [{"role": "user", "content": "帮我叫白提子"}]

    with patch("backend.services.openclaw_client.check_openclaw_status", return_value={"online": True, "status_str": "ONLINE (WSL OpenClaw Gateway ready)"}):
        assembled = assemble_messages(messages, "系统提示")
        last_content = assembled[-1]["content"]
        assert "<openclaw_gateway_status>" in last_content
        assert "</openclaw_gateway_status>" in last_content
        assert "ONLINE (WSL OpenClaw Gateway ready)" in last_content


def test_assemble_messages_context_pipeline_transition_directive_issue_20():
    """
    TDD [ISSUE-19 / ISSUE-20]:
    Verify assemble_messages places tail_injection + transition directive BEFORE user instruction
    ending cleanly with </current_user_instruction>.
    """
    from backend.services.context_manager import assemble_messages
    user_prompt = "请回答关于白提子辈分的问题"
    messages = [{"role": "user", "content": user_prompt}]

    assembled = assemble_messages(messages, "你是导师")
    last_msg = assembled[-1]
    assert last_msg["role"] == "user"
    content = last_msg["content"]

    directive = (
        "[System Directive: Distinguish strictly between retrieved past memory archives (`<retrieved_past_memory_archives>`, `<recent_journal_summaries>`) and the real-time active conversation history. "
        "Generate your response ONLY for the current user instruction inside `<current_user_instruction>` below.]"
    )
    assert directive in content

    idx_injection = content.find("<system_injection>")
    idx_directive = content.find(directive)
    idx_prompt = content.find(user_prompt)
    idx_end_tag = content.find("</current_user_instruction>")

    assert -1 not in (idx_injection, idx_directive, idx_prompt, idx_end_tag)
    assert idx_injection < idx_directive < idx_prompt < idx_end_tag, (
        f"Order must be <system_injection> ({idx_injection}) -> directive ({idx_directive}) -> user_prompt ({idx_prompt}) -> </current_user_instruction> ({idx_end_tag})"
    )
    assert content.strip().endswith("</current_user_instruction>")

def test_assemble_messages_dynamic_one_shot_preserves_actual_greeting():
    """
    验证 assemble_messages 在执行 Dynamic One-Shot 示教装配时：
    1. 不再使用写死固定的对白覆盖历史开场白；
    2. 忠实将真实的动态开场白 (actual_content) 保留在 One-Shot 对白主体位置；
    3. 规范包裹 <think>、<monologue> 与 <property_update>，同时维持大模型角色轮换规范。
    """
    from backend.services.context_manager import assemble_messages
    dynamic_greeting = "*夜深人静，她披着月白软纱斗篷，在书案前核验账目，见你进来，嫣然一笑：*“夫君，今日怎么这般晚才来？”"
    messages = [
        {"role": "assistant", "content": dynamic_greeting, "timestamp": "2026-09-09T00:20:00Z"},
        {"role": "user", "content": "今天手头有些工作耽搁了。", "timestamp": "2026-09-09T00:25:00Z"}
    ]
    assembled = assemble_messages(messages, "你是导师")
    
    # 验证不再插入虚假的 [USER] 你好，system 之后直接是 One-Shot Assistant 节点
    assert assembled[0]["role"] == "system"
    assert "<current_session_history>" in assembled[0]["content"]
    
    # 验证 One-Shot Assistant 节点 (index 1)
    asst_msg = assembled[1]
    assert asst_msg["role"] == "assistant"
    content = asst_msg["content"]
    
    # 验证保留了动态开场白本体，而非旧版写死的素净茜红长衫
    assert dynamic_greeting in content
    assert "*端坐在案头，身着素净茜红长衫" not in content
    
    # 验证标准示教包裹结构完整
    assert content.startswith("<think>")
    assert "</think>" in content
    assert "<monologue>" in content
    assert "</monologue>" in content
    assert "<property_update" in content

    # 验证最后一条 user 消息闭合会话历史（以分割线与闭合标签起始）
    assert assembled[2]["role"] == "user"
    assert assembled[2]["content"].strip().startswith("---\n</current_session_history>")


def test_assemble_messages_wraps_current_session_history():
    """
    验证 assemble_messages 在处理多轮对话时：
    1. System 消息末尾放置 <current_session_history> 标签与场域声明；
    2. 中间历史对话保持纯净，无多余标签污染；
    3. 最后一轮消息开头使用 --- 与 </current_session_history> 封闭历史对白，并保留 <current_user_instruction> 与层级指引。
    """
    from backend.services.context_manager import assemble_messages

    multi_turn_messages = [
        {"role": "user", "content": "师姐，推挽输出是什么原理？", "timestamp": "2026-10-15T20:00:00"},
        {"role": "assistant", "content": "<monologue>冤家想学单片机</monologue>*轻笑* 推挽就是一个推高一个拉低。", "timestamp": "2026-10-15T20:01:00"},
        {"role": "user", "content": "那开漏输出呢？", "timestamp": "2026-10-15T20:05:00"},
        {"role": "assistant", "content": "<monologue>开漏要讲上拉电阻</monologue>*轻触你的眉心* 开漏只能拉低。", "timestamp": "2026-10-15T20:06:00"},
        {"role": "user", "content": "上拉电阻选多大？", "timestamp": "2026-10-15T20:10:00"}
    ]

    assembled = assemble_messages(multi_turn_messages, "你是导师媚吻锋")

    # 1. 结构验证：System 消息末尾包含起始标签与醒目提示词
    sys_msg = assembled[0]
    assert sys_msg["role"] == "system"
    assert "<current_session_history>" in sys_msg["content"]
    assert "当前窗口实时会话历史开始" in sys_msg["content"]

    # 2. 中间历史对话保持纯净，无多余标签污染
    first_history_msg = assembled[1]
    assert first_history_msg["role"] == "user"
    assert "师姐，推挽输出是什么原理？" in first_history_msg["content"]
    assert "<current_session_history>" not in first_history_msg["content"]

    last_history_asst_msg = assembled[-2]
    assert last_history_asst_msg["role"] == "assistant"
    assert "</current_session_history>" not in last_history_asst_msg["content"]

    # 3. 最后一轮用户消息 (index -1) 前置闭合标签，并保留即时指令与防混淆指引
    current_prompt_msg = assembled[-1]
    assert current_prompt_msg["role"] == "user"
    assert current_prompt_msg["content"].strip().startswith("---\n</current_session_history>")
    assert "当前窗口实时会话历史结束" in current_prompt_msg["content"]
    assert "<current_user_instruction>" in current_prompt_msg["content"]
    assert "上拉电阻选多大？" in current_prompt_msg["content"]
    assert "<current_session_history>" in current_prompt_msg["content"]
    assert "Distinguish strictly between retrieved past memory archives" in current_prompt_msg["content"]


def test_assemble_messages_strips_subsequent_historical_think_issue_36():
    """
    TDD [ISSUE-36] RED step:
    验证 assemble_messages 在发包组装多轮历史时：
    1. 首轮 Dynamic One-Shot 示教报文中的标准六步 <think> 模板完整保留（确保小模型习得规范输出契约）；
    2. 首轮之后由大模型正式生成的后续所有历史 assistant 消息中的真实 <think>...</think> 思维链必须被动态剥离，
       避免大段推演过程（如八字排盘、长篇 CoT）进入 <current_session_history> 导致 Tiel 等 35B-A3B MoE 小模型思维严重劣化；
    3. 剥离过程不破坏台词、动作、<monologue> 与 <property_update>；
    4. 原始输入 messages 保持绝对零副作用（深拷贝保护，数据库与前端 UI 数据不受任何影响）。
    """
    from backend.services.context_manager import assemble_messages

    greeting_content = "*侧坐在红木椅上托腮凝望窗外晚霞* 夫君忙碌了一整天，回了屋里便只有咱们俩。"
    bazi_think = (
        "<think>\n"
        "Let me analyze the current user instruction. The user is sharing his day: researched the bazi of a female netizen.\n"
        "Female: 庚辰 庚辰 丙午 丁酉\n"
        "Male (user): 庚辰 壬午 庚子 庚辰\n"
        "Let me compute the bazi for both...\n"
        "</think>\n"
        "*轻蹙娥眉，指尖掐算* 夫君，这八字辰午暗冲，确叫人心神微滞。"
        "<monologue>这冤家怎么研究起旁人八字来了</monologue>"
        '<property_update affection_delta="0" social_status_delta="0" social_skills_delta="0" />'
    )
    love_think = (
        "<think>\n"
        "User Intent: User wants to talk about love. Delta = 1.\n"
        "Response Plan: Mei Wenfeng smiles tenderly.\n"
        "</think>\n"
        "*掩唇轻笑，眸中漾着春意* 奴家一直在呢，夫君想怎么谈？"
        "<monologue>贫嘴的冤家~</monologue>"
        '<property_update affection_delta="1" social_status_delta="0" social_skills_delta="0" />'
    )

    multi_turn_messages = [
        {"role": "assistant", "content": greeting_content},
        {"role": "user", "content": "老婆，我今天去了西安城墙，还排了一个八字：庚辰 庚辰 丙午 丁酉。"},
        {"role": "assistant", "content": bazi_think},
        {"role": "user", "content": "老婆，在不？出来谈恋爱"},
        {"role": "assistant", "content": love_think},
        {"role": "user", "content": "今晚想吃什么呀？"}
    ]

    assembled = assemble_messages(multi_turn_messages, "你是导师媚吻锋")

    asst_messages = [m for m in assembled if m["role"] == "assistant"]
    assert len(asst_messages) == 3, f"Expected 3 assistant messages, got {len(asst_messages)}"

    # 1. 第 1 轮示教 Assistant 节点：必须完整保留 <think> 示教规范
    one_shot_asst = asst_messages[0]["content"]
    assert "<think>" in one_shot_asst, "First assistant message must retain the One-Shot demonstration <think>!"
    assert "1. User Intent:" in one_shot_asst, "First assistant message must retain the 6-step prompt format!"
    assert "</think>" in one_shot_asst
    assert greeting_content in one_shot_asst
    assert "<monologue>" in one_shot_asst
    assert "<property_update" in one_shot_asst

    # 2. 第 2 轮真实历史 Assistant 节点：必须剥离 <think>，但保留台词与标签
    second_asst = asst_messages[1]["content"]
    assert "<think>" not in second_asst, "Second assistant message must STRIP <think>!"
    assert "</think>" not in second_asst
    assert "Let me analyze the current user instruction" not in second_asst
    assert "Female: 庚辰 庚辰 丙午 丁酉" not in second_asst
    assert "*轻蹙娥眉，指尖掐算*" in second_asst
    assert "<monologue>这冤家怎么研究起旁人八字来了</monologue>" in second_asst
    assert '<property_update affection_delta="0"' in second_asst

    # 3. 第 3 轮真实历史 Assistant 节点：必须剥离 <think>
    third_asst = asst_messages[2]["content"]
    assert "<think>" not in third_asst, "Third assistant message must STRIP <think>!"
    assert "</think>" not in third_asst
    assert "User Intent: User wants to talk about love" not in third_asst
    assert "*掩唇轻笑，眸中漾着春意*" in third_asst
    assert "<monologue>贫嘴的冤家~</monologue>" in third_asst
    assert '<property_update affection_delta="1"' in third_asst

    # 4. 原始入参深拷贝防护验证（零外部副作用 / Zero DB Pollution）
    assert "<think>" in multi_turn_messages[2]["content"], "Original messages must not be mutated!"
    assert "<think>" in multi_turn_messages[4]["content"], "Original messages must not be mutated!"


def test_atmosphere_mode_injection_issue_48():
    """
    TDD [ISSUE-48]:
    验证 assemble_messages 与 build_base_system_prompt 对生活与研学双氛围模式的动静解耦注入。
    """
    from backend.services.context_manager import build_base_system_prompt, assemble_messages, ContextBundle

    # 1. 验证 build_base_system_prompt 传参与 ContextBundle 属性赋值
    bundle_daily, _, _ = build_base_system_prompt(atmosphere_mode="daily")
    assert bundle_daily.atmosphere_mode == "daily"
    assert "[MODE: DAILY / 生活模式]" in bundle_daily.static_system_prompt
    assert "[MODE: STUDY / 研学模式]" in bundle_daily.static_system_prompt
    assert 'Do not mistake smooth reading ("fluency") for mastery' in bundle_daily.static_system_prompt

    bundle_study, _, _ = build_base_system_prompt(atmosphere_mode="study")
    assert bundle_study.atmosphere_mode == "study"

    # 2. 验证 assemble_messages 尾部注入的生活模式标签
    messages = [{"role": "user", "content": "今天吃什么"}]
    assembled_daily = assemble_messages(messages, bundle_daily)
    last_content_daily = assembled_daily[-1]["content"]
    assert "<active_atmosphere_mode>DAILY (warm domestic companion & everyday analogies)</active_atmosphere_mode>" in last_content_daily

    # 3. 验证 assemble_messages 尾部注入的研学模式标签
    assembled_study = assemble_messages(messages, bundle_study)
    last_content_study = assembled_study[-1]["content"]
    assert "<active_atmosphere_mode>STUDY (source-grounded rigor, 1 concept per turn, prioritize recall over fluency)</active_atmosphere_mode>" in last_content_study


def test_kv_cache_minute_time_and_static_first_ordering():
    """
    验证 KV-Cache Prefix 防击穿机制 (含 Bug #74 四层升级)：
    1. 静态协议 <agent_execution_protocol> 上移至 Message 0 System Prefix 永久吃满 KV-Cache；
    2. <current_time> 精确到分钟 (YYYY-MM-DD HH:MM)，避免重试时秒级变化破坏缓存；
    3. 尾部 <system_injection> 严格遵循：动态状态 -> 网关与分钟时间 -> 极简执行指针 -> 免责保护框。
    """
    import re
    from backend.services.context_manager import assemble_messages, ContextBundle

    bundle = ContextBundle(static_system_prompt="You are a mentor.", dynamic_tail="<dynamic_attributes>score=10</dynamic_attributes>")
    assembled = assemble_messages([{"role": "user", "content": "再讲一遍"}], bundle)
    sys_content = assembled[0]["content"]
    last_content = assembled[-1]["content"]

    assert "<agent_execution_protocol>" in sys_content
    assert "</agent_execution_protocol>" in sys_content
    assert "</agent_execution_protocol>" not in last_content
    assert "<environment_constraints>" not in last_content

    time_match = re.search(r"<current_time>(.*?)</current_time>", last_content)
    assert time_match is not None
    assert re.match(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$", time_match.group(1)), f"Expected YYYY-MM-DD HH:MM, got {time_match.group(1)}"

    idx_mode = last_content.find("<active_atmosphere_mode>")
    idx_dyn = last_content.find("<dynamic_attributes>score=10")
    idx_gw = last_content.find("<openclaw_gateway_status>")
    idx_time = last_content.find(f"<current_time>{time_match.group(1)}</current_time>")
    idx_ptr = last_content.find("[EXECUTION POINTER:")
    idx_note = last_content.find("[NOTE:")
    assert -1 not in (idx_mode, idx_dyn, idx_gw, idx_time, idx_ptr, idx_note)
    assert idx_mode < idx_dyn < idx_gw < idx_time < idx_ptr < idx_note


def test_file_content_extracted_before_session_history_end():
    """
    验证 @file 展开的大文件内容 <file_content> 会被前置归档在 </current_session_history> 之前，
    只把轻量的 tail_injection 与纯提问留在末尾，防止突破 --kvmem-query-max-tokens (8192)。
    """
    from backend.services.context_manager import assemble_messages

    large_body = "x = 1\n" * 3000
    user_msg = f"请帮我检查代码逻辑 @big.py \n\n<file_content filename=\"big.py\">\n{large_body}\n</file_content>\n"
    assembled = assemble_messages([{"role": "user", "content": user_msg}], "你是导师")
    content = assembled[-1]["content"]

    idx_file = content.find('<file_content filename="big.py">')
    idx_history_end = content.find("</current_session_history>")
    idx_sys_inj = content.find("<system_injection>")
    idx_instr_start = content.find("<current_user_instruction>")

    assert -1 not in (idx_file, idx_history_end, idx_sys_inj, idx_instr_start)
    assert idx_file < idx_history_end < idx_sys_inj < idx_instr_start

    tail_after_instr = content[idx_instr_start:]
    assert "请帮我检查代码逻辑 @big.py" in tail_after_instr
    assert "<file_content" not in tail_after_instr
    assert large_body not in tail_after_instr


def test_study_mode_preserves_full_traits_and_drops_climax_triggers():
    """Verify study mode keeps the full four-trait character structure without duplicating study posture, omitting climax/cooldown triggers."""
    from unittest.mock import patch
    from backend.services.context_manager import build_base_system_prompt
    from backend.services.character_state import CharacterStateManager

    with patch.object(CharacterStateManager, "evaluate_temporal_decay") as mock_eval:
        from backend.services.character_state import CharacterState
        mock_eval.return_value = (
            CharacterState(affection=90, social_status=53, social_skills=100, refractory_period=0),
            None,
        )
        bundle_study, _, _ = build_base_system_prompt(last_user_msg="干完了，看正事", atmosphere_mode="study")
        bundle_daily, _, _ = build_base_system_prompt(last_user_msg="干完了，看正事", atmosphere_mode="daily")

    # Study mode keeps full 4-dimensional character attribute structure & stage descriptions intact
    assert "Affection Score: 90/100" in bundle_study.dynamic_tail
    assert "[不分彼此期]" in bundle_study.dynamic_tail
    assert "Social Status (格局修养): 53/100" in bundle_study.dynamic_tail
    assert "[注重质量]" in bundle_study.dynamic_tail
    assert "Social Skills (为人处世): 100/100" in bundle_study.dynamic_tail
    assert "[真诚抚慰]" in bundle_study.dynamic_tail
    assert "Refractory Period (生理不应期): 0" in bundle_study.dynamic_tail
    assert "[生机勃勃]" in bundle_study.dynamic_tail
    assert "STUDY POSTURE" not in bundle_study.dynamic_tail
    assert 'climax="true"' not in bundle_study.dynamic_tail
    assert "<post_intimacy_cooldown_directive>" not in bundle_study.dynamic_tail

    # Daily mode preserves full triggers including climax and cooldown rules
    assert 'climax="true"' in bundle_daily.dynamic_tail
    assert "Example Cooldown:" in bundle_daily.dynamic_tail
    assert "<post_intimacy_cooldown_directive>" in bundle_daily.dynamic_tail


def test_in_lesson_injects_course_settings_glossary_and_key_points_decoupled_from_atmosphere(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-71 Slice 4]:
    1. Whenever is_in_lesson() is True (in BOTH atmosphere_mode='daily' and atmosphere_mode='study'),
       build_base_system_prompt injects:
       - Key Points inside <active_lesson_context>
       - <course_settings> from active course's user_mission
       - <course_glossary> capped to global<=15 + current lesson local<=10 (excluding other lessons & deprecated)
    2. Whenever is_in_lesson() is False, ZERO <active_lesson_context>, <course_settings>, or <course_glossary>
       are injected (preserving off-class daily KV cache).
    """
    from backend.services.materials_manager import MaterialsManager
    from backend.services.course_manager import (
        create_course,
        append_to_syllabus,
        enter_lesson_lock,
        exit_lesson_lock,
        ensure_active_lesson,
    )
    from backend.services.mission_manager import MissionManager
    from backend.services.glossary_manager import GlossaryManager

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_ctx_71"
    create_course(cid, "系统架构实战")
    MissionManager.upsert_user_mission(
        cid,
        "# Mission Objective\n\n"
        "**Goal**: 掌握高可靠架构设计与状态隔离\n\n"
        "**Time Budget**: 每天 45 分钟\n\n"
        "**Constraints**: 优先实战案例，拒绝空泛理论\n\n"
        "**Verified Skill Level**: 后端中级\n",
        course_name="系统架构实战",
    )
    append_to_syllabus(
        "Phase 1",
        "状态隔离与边界契约",
        course_id=cid,
        key_points="模块边界;单一事实来源;幂等性",
    )
    append_to_syllabus(
        "Phase 1",
        "日志与追踪体系",
        course_id=cid,
        key_points="结构化日志;TraceID",
    )

    # Seed 17 global terms (cap=15), 12 local terms for lesson 1 (cap=10), 2 local terms for lesson 2, 1 deprecated
    for i in range(1, 18):
        GlossaryManager.upsert_term(
            f"全局核心{i:02d}",
            f"全局定义{i:02d}",
            course_id=cid,
            scope="global",
            allow_global=True,
            sync_json=False,
        )
    for i in range(1, 13):
        GlossaryManager.upsert_term(
            f"本讲概念{i:02d}",
            f"本讲定义{i:02d}",
            course_id=cid,
            scope="local",
            lesson_no=1,
            allow_global=False,
            sync_json=False,
        )
    GlossaryManager.upsert_term(
        "下讲概念",
        "第二讲专属概念",
        course_id=cid,
        scope="local",
        lesson_no=2,
        allow_global=False,
        sync_json=False,
    )
    GlossaryManager.upsert_term(
        "废弃术语",
        "已废弃定义",
        course_id=cid,
        scope="global",
        status="deprecated",
        allow_global=True,
        sync_json=False,
    )

    ensure_active_lesson(cid)

    # Off-class: ZERO course settings / glossary / lesson context
    exit_lesson_lock()
    bundle_off, _, _ = build_base_system_prompt(last_user_msg="晚上好", atmosphere_mode="daily")
    assert "<active_lesson_context>" not in bundle_off.dynamic_tail
    assert "<course_settings>" not in bundle_off
    assert "<course_glossary>" not in bundle_off

    # In-lesson: injected in BOTH daily and study atmosphere modes (strictly decoupled)
    enter_lesson_lock(cid)
    for mode in ("daily", "study"):
        bundle_on, _, _ = build_base_system_prompt(last_user_msg="开始这一讲吧", atmosphere_mode=mode)
        tail = bundle_on.dynamic_tail
        stable = bundle_on.session_stable_context

        # Active lesson context includes key_points (Layer 3A dynamic tail)
        assert "<active_lesson_context>" in tail
        assert "模块边界" in tail
        assert "单一事实来源" in tail
        assert "幂等性" in tail

        # Course settings injected in Layer 1 session-stable prefix (KV-Cache)
        assert "<course_settings>" in stable
        assert "掌握高可靠架构设计与状态隔离" in stable
        assert "每天 45 分钟" in stable
        assert "优先实战案例，拒绝空泛理论" in stable
        assert "后端中级" in stable

        # Course glossary injected in Layer 1 session-stable prefix & strictly capped (15 global + 10 local for lesson 1)
        assert "<course_glossary>" in stable
        assert "全局核心01" in stable
        assert "全局核心15" in stable
        assert "全局核心16" not in stable
        assert "全局核心17" not in stable

        assert "本讲概念01" in stable
        assert "本讲概念10" in stable
        assert "本讲概念11" not in stable
        assert "本讲概念12" not in stable

        assert "下讲概念" not in stable
        assert "废弃术语" not in stable


def test_in_lesson_injects_at_most_one_due_ldr_and_skips_off_class_or_dismissed(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-72 Slice 3]:
    1. When is_in_lesson() is True and 2 LDRs are due, build_base_system_prompt injects
       STRICTLY 1 (the earliest due) inside <due_misconception_review ldr_id="...">.
    2. When dismissed or not yet due or off-class (is_in_lesson() is False), ZERO <due_misconception_review> is injected.
    """
    from datetime import datetime, timedelta
    from backend.services.materials_manager import MaterialsManager
    from backend.services.course_manager import create_course, append_to_syllabus, ensure_active_lesson, enter_lesson_lock, exit_lesson_lock
    from backend.services.ldr_manager import LDRManager

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_ldr_ctx"
    create_course(cid, "间隔复习上下文课")
    append_to_syllabus("Phase 1", "指针与内存", course_id=cid)
    ensure_active_lesson(cid)

    # Seed 2 past-due LDRs and 1 future-due LDR
    past = datetime.now() - timedelta(days=3)
    due1 = LDRManager.record_misconception(
        course_id=cid,
        topic="指针",
        misconception="最早到期的误区A",
        correction="正确理解A",
        lesson_no=1,
        now=past - timedelta(hours=4),
        sync_file=False,
    )
    due2 = LDRManager.record_misconception(
        course_id=cid,
        topic="数组",
        misconception="较晚到期的误区B",
        correction="正确理解B",
        lesson_no=1,
        now=past,
        sync_file=False,
    )
    future = LDRManager.record_misconception(
        course_id=cid,
        topic="引用",
        misconception="尚未到期的误区C",
        correction="正确理解C",
        lesson_no=1,
        now=datetime.now(),  # next_review_at is +1d
        sync_file=False,
    )

    # Off-class -> ZERO due LDR injection
    exit_lesson_lock()
    bundle_off, _, _ = build_base_system_prompt(last_user_msg="晚安", atmosphere_mode="daily")
    assert "<due_misconception_review" not in bundle_off.dynamic_tail

    # In-lesson -> strictly 1 earliest due LDR (due1), NOT due2, NOT future
    enter_lesson_lock(cid)
    bundle_on, _, _ = build_base_system_prompt(last_user_msg="继续上课", atmosphere_mode="study")
    tail = bundle_on.dynamic_tail
    assert tail.count("<due_misconception_review") == 1
    assert f'ldr_id="{due1["id"]}"' in tail
    assert "最早到期的误区A" in tail
    assert "较晚到期的误区B" not in tail
    assert "尚未到期的误区C" not in tail

    # Dismiss due1 & due2 -> future is not due yet -> ZERO injection
    LDRManager.dismiss_ldr(due1["id"], sync_file=False)
    LDRManager.dismiss_ldr(due2["id"], sync_file=False)
    bundle_none, _, _ = build_base_system_prompt(last_user_msg="下一题", atmosphere_mode="study")
    assert "<due_misconception_review" not in bundle_none.dynamic_tail
    assert future["id"] > 0


def test_course_knowledge_and_past_memory_strictly_separated_and_grouped_by_source_bug_70():
    """
    TDD [Bug #70]:
    1. Classroom_Knowledge chunks render in a dedicated `<retrieved_course_knowledge>` section,
       grouped by `source_file` under `### 【知识卡片 | 来源：...】` (never mixed into `<retrieved_past_memory_archives>`).
    2. `<retrieved_past_memory_archives>` contains ONLY conversation memory & Memory_Knowledge archives.
    3. `bundle.recalled_items` preserves `source_file` on knowledge items for frontend modal attribution.
    """
    from unittest.mock import MagicMock, patch
    from backend.services.context_manager import build_base_system_prompt

    mock_rag = MagicMock()

    def _fake_retrieve_with_meta(query, dataset_names=None, n_results=4, course_id=None, where=None):
        ds = dataset_names or ["Classroom_Knowledge"]
        if "Classroom_Knowledge" in ds:
            return [
                {"content": "《滴天髓》京图原著与任铁樵阐微简介。", "source_file": "References/01_version.md", "course_id": "ditiansui_bazi"},
                {"content": "徐乐吾补注的年代考证与特点。", "source_file": "References/01_version.md", "course_id": "ditiansui_bazi"},
                {"content": "排盘立极以年柱为根、月令为提纲。", "source_file": "References/02_paipan.md", "course_id": "ditiansui_bazi"},
            ]
        if "Memory_Knowledge" in ds:
            return [
                {"content": "【记录时间：2026-11-19 03:09:39】\n【详细纪要】：回顾青城山之行。", "source_file": "journal_20261119.md", "course_id": "default"},
            ]
        return []

    mock_rag.retrieve_with_metadata.side_effect = _fake_retrieve_with_meta
    mock_rag.retrieve_memory_with_metadata.return_value = [
        {
            "source_type": "memory",
            "chroma_doc_id": "doc_mem_b70",
            "memory_log_id": 70,
            "content": "【对话记录 (2026-08-18 21:36:11)】\n用户：今天聊聊八字\n媚吻锋：好呀",
            "timestamp": "2026-08-18 21:36:11",
            "is_liked": 0,
            "status": "active",
        }
    ]

    with patch("backend.services.rag_factory.get_rag_client", return_value=mock_rag):
        bundle, kb_cnt, mem_cnt = build_base_system_prompt(last_user_msg="滴天髓版本源流是什么？")

    assert kb_cnt == 3
    assert mem_cnt == 2
    tail = bundle.dynamic_tail

    # Dedicated <retrieved_course_knowledge> section exists and groups same source_file under ONE header
    assert "<retrieved_course_knowledge>" in tail
    assert "</retrieved_course_knowledge>" in tail
    kb_block = tail.split("<retrieved_course_knowledge>")[1].split("</retrieved_course_knowledge>")[0]
    assert kb_block.count("【知识卡片 | 来源：References/01_version.md】") == 1
    assert "京图原著" in kb_block
    assert "徐乐吾补注" in kb_block
    assert "【知识卡片 | 来源：References/02_paipan.md】" in kb_block
    assert "排盘立极" in kb_block
    assert "【对话记录" not in kb_block
    assert "【记录时间" not in kb_block

    # <retrieved_past_memory_archives> stays 100% pure (zero course knowledge chunks mixed in)
    assert "<retrieved_past_memory_archives>" in tail
    mem_block = tail.split("<retrieved_past_memory_archives>")[1].split("</retrieved_past_memory_archives>")[0]
    assert "【对话记录 (2026-08-18 21:36:11)】" in mem_block
    assert "【记录时间：2026-11-19 03:09:39】" in mem_block
    assert "京图原著" not in mem_block
    assert "排盘立极" not in mem_block

    # recalled_items carries source_file for frontend modal
    kb_items = [it for it in bundle.recalled_items if it.get("source_type") == "knowledge"]
    assert len(kb_items) == 3
    assert kb_items[0]["source_file"] == "References/01_version.md"


def test_chroma_classroom_knowledge_strict_course_isolation_excludes_default_bug_70():
    """
    TDD [Bug #70]:
    - Classroom_Knowledge for a specific course MUST NOT leak `default` general notes into class retrieval.
    - Classroom_Knowledge for `default` retrieves `default` notes cleanly.
    - Memory_Knowledge keeps global/default archived diaries recallable even during a specific course.
    """
    from unittest.mock import MagicMock, patch
    from backend.services.chroma_client import ChromaRAGClient

    client = ChromaRAGClient()
    collections = {}

    def _make_col(name):
        store = []

        def _matches(meta, where):
            if not where:
                return True
            if "$or" in where:
                return any(_matches(meta, c) for c in where["$or"])
            if "$and" in where:
                return all(_matches(meta, c) for c in where["$and"])
            return all(meta.get(k) == v for k, v in where.items())

        col = MagicMock()
        col.count.side_effect = lambda: len(store)

        def _upsert(documents, ids, metadatas):
            for doc, mid, meta in zip(documents, ids, metadatas):
                store.append((mid, doc, meta))

        def _query(query_texts, n_results, include, where=None):
            matched = [(doc, meta) for _, doc, meta in store if _matches(meta, where)]
            docs = [d for d, _ in matched[:n_results]]
            metas = [m for _, m in matched[:n_results]]
            dists = [0.25] * len(docs)
            res = {"documents": [docs], "distances": [dists]}
            if "metadatas" in include:
                res["metadatas"] = [metas]
            return res

        col.upsert.side_effect = _upsert
        col.query.side_effect = _query
        col.get.return_value = {"ids": []}
        return col

    def _get_col(name):
        if name not in collections:
            collections[name] = _make_col(name)
        return collections[name]

    with patch.object(client, "_get_collection", side_effect=_get_col):
        client.sync_knowledge({"References/01_bazi.md": "滴天髓原典注疏核心"}, dataset_name="Classroom_Knowledge", course_id="ditiansui_bazi")
        client.sync_knowledge({"References/01_casual.md": "八月十八三人小群闲聊"}, dataset_name="Classroom_Knowledge", course_id="default")
        client.sync_knowledge({"journal_1119.md": "【记录时间：2026-11-19】日记归档"}, dataset_name="Memory_Knowledge", course_id="default")

        # 1. Specific course Classroom_Knowledge -> strictly course-only, ZERO `default` leak
        bazi_items = client.retrieve_with_metadata("注疏", dataset_names=["Classroom_Knowledge"], course_id="ditiansui_bazi")
        assert len(bazi_items) == 1
        assert bazi_items[0]["source_file"] == "References/01_bazi.md"
        assert "滴天髓" in bazi_items[0]["content"]

        # 2. Off-class `default` Classroom_Knowledge -> retrieves `default` notes cleanly
        default_items = client.retrieve_with_metadata("小群", dataset_names=["Classroom_Knowledge"], course_id="default")
        assert len(default_items) == 1
        assert default_items[0]["source_file"] == "References/01_casual.md"

        # 3. Memory_Knowledge during specific course -> still recalls `default` diaries
        diary_items = client.retrieve_with_metadata("日记", dataset_names=["Memory_Knowledge"], course_id="ditiansui_bazi")
        assert len(diary_items) == 1
        assert "2026-11-19" in diary_items[0]["content"]


def test_fixed_temporal_anchors_exclude_l4_sort_by_event_span_and_include_cross_session_l0_bug_73(mock_db_path):
    """
    TDD [Bug #73 Slice 1]:
    - Fixed <recent_journal_summaries> picks top 3 active L1/L2/L3 sorted by true event end time (excluding L4+),
      preventing newer-id L4 monthly reports from inverting or crowding out recent journals.
    - Also appends up to 4 most recent active Level 0 turns from OTHER sessions (excluding current session_id),
      in chronological order, so cross-session continuity never drops fresh uncompacted turns.
    """
    from unittest.mock import patch
    from backend.database import get_db_connection
    from backend.services.context_manager import build_base_system_prompt

    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("DELETE FROM memory_logs")
    # Insert older L3 first, then an even older L4 with a LARGER id (mimics real decay order!)
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 3, 'active', '2026-11-18 17:46:03')",
        ("【时间跨度】：2026-11-10 11:23 ~ 2026-11-16 09:54\n【详细纪要】：十一月中旬L3纪要。",),
    )
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 4, 'active', '2026-11-18 17:46:28')",
        ("【时间跨度】：2026-10-19 15:39 ~ 2026-11-06 20:43\n【详细纪要】：十月远古L4月报。",),
    )
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 3, 'active', '2026-12-11 17:42:01')",
        ("【时间跨度】：2026-11-27 18:06 ~ 2026-12-09 12:00\n【详细纪要】：十二月初L3纪要。",),
    )
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 2, 'active', '2026-12-12 16:19:27')",
        ("【时间跨度】：2026-12-10 10:43 ~ 2026-12-11 19:02\n【详细纪要】：昨天L2阶段摘要。",),
    )
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 1, 'active', '2026-12-12 16:30:16')",
        ("【时间跨度】：2026-12-12 10:00 ~ 2026-12-12 15:00\n【详细纪要】：今天下午L1高细节日记。",),
    )
    # 5 uncompressed active Level 0 turns from previous session + 2 from current session
    for idx in range(1, 6):
        cur.execute(
            "INSERT INTO memory_logs (content, summary, level, status, session_id, chroma_doc_id, timestamp) VALUES (?, '', 0, 'active', 'sess_prev', ?, ?)",
            (f"【对话记录 (2026-12-12 20:0{idx}:00)】\n用户：上一会话第{idx}轮\n媚吻锋：回复第{idx}轮", f"doc_prev_{idx}", f"2026-12-12 20:0{idx}:00"),
        )
    for idx in range(1, 3):
        cur.execute(
            "INSERT INTO memory_logs (content, summary, level, status, session_id, chroma_doc_id, timestamp) VALUES (?, '', 0, 'active', 'sess_curr', ?, ?)",
            (f"【对话记录 (2026-12-13 00:1{idx}:00)】\n用户：当前会话第{idx}轮\n媚吻锋：当前回复{idx}", f"doc_curr_{idx}", f"2026-12-13 00:1{idx}:00"),
        )
    conn.commit()
    conn.close()

    bundle, _, _ = build_base_system_prompt(last_user_msg="", session_id="sess_curr")
    stable = bundle.session_stable_context
    assert "<recent_journal_summaries>" in stable
    journal_block = stable.split("<recent_journal_summaries>")[1].split("</recent_journal_summaries>")[0]

    # 1. L4 ancient monthly report and 4th-oldest L3 must be excluded
    assert "十月远古L4月报" not in journal_block
    assert "十一月中旬L3纪要" not in journal_block

    # 2. Top 3 L1/L2/L3 present in chronological ascending order (oldest -> newest)
    idx_l3 = journal_block.find("十二月初L3纪要")
    idx_l2 = journal_block.find("昨天L2阶段摘要")
    idx_l1 = journal_block.find("今天下午L1高细节日记")
    assert idx_l3 != -1 and idx_l2 != -1 and idx_l1 != -1
    assert idx_l3 < idx_l2 < idx_l1

    # 3. Cross-session Level 0 tail: only latest 4 from sess_prev (2..5), excluding #1 and sess_curr
    assert "上一会话第1轮" not in journal_block
    assert "当前会话第1轮" not in journal_block
    idx_p2 = journal_block.find("上一会话第2轮")
    idx_p3 = journal_block.find("上一会话第3轮")
    idx_p4 = journal_block.find("上一会话第4轮")
    idx_p5 = journal_block.find("上一会话第5轮")
    assert idx_p2 != -1 and idx_p3 != -1 and idx_p4 != -1 and idx_p5 != -1
    assert idx_l1 < idx_p2 < idx_p3 < idx_p4 < idx_p5


def test_vector_recall_deduplicates_current_session_anchors_and_compressed_diaries_and_sorts_chronologically_bug_73(mock_db_path):
    """
    TDD [Bug #73 Slice 1]:
    - <retrieved_past_memory_archives> removes duplicates already in <recent_journal_summaries> anchors,
      removes current-session memories, drops superseded `compressed` Memory_Knowledge summaries,
      and orders remaining archives chronologically (oldest -> newest).
    """
    from unittest.mock import MagicMock, patch
    from backend.database import get_db_connection
    from backend.services.context_manager import build_base_system_prompt

    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("DELETE FROM memory_logs")
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 2, 'active', '2026-12-12 16:00:00')",
        ("【时间跨度】：2026-12-10 10:00 ~ 2026-12-11 19:00\n【详细纪要】：近期L2锚点摘要。",),
    )
    anchor_l2_id = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 1, 'compressed', '2026-12-11 19:02:00')",
        ("【时间跨度】：2026-12-11 10:00 ~ 2026-12-11 19:00\n【详细纪要】：已升格旧L1摘要。",),
    )
    superseded_l1_id = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 4, 'active', '2026-10-15 14:00:00')",
        ("【时间跨度】：2026-09-01 09:00 ~ 2026-09-22 18:00\n【详细纪要】：九月远期L4归档。",),
    )
    older_l4_id = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, summary, level, status, session_id, chroma_doc_id, timestamp) VALUES (?, '', 0, 'active', 'sess_prev', 'doc_anchor_l0', '2026-12-12 20:00:00')",
        ("【对话记录 (2026-12-12 20:00:00)】\n用户：刚聊过的跨会话内容\n媚吻锋：好的",),
    )
    anchor_l0_id = cur.lastrowid
    conn.commit()
    conn.close()

    mock_rag = MagicMock()

    def _fake_retrieve_meta(query, dataset_names=None, n_results=4, course_id=None, where=None):
        ds = (dataset_names or [""])[0]
        if ds == "Memory_Knowledge":
            return [
                {"content": "【记录时间：2026-12-12 16:00:00】\n【时间跨度】：2026-12-10 10:00 ~ 2026-12-11 19:00\n【详细纪要】：近期L2锚点摘要。", "source_file": f"Memory_Level_2_{anchor_l2_id}.md", "course_id": "default", "dataset": ds},
                {"content": "【记录时间：2026-12-11 19:02:00】\n【时间跨度】：2026-12-11 10:00 ~ 2026-12-11 19:00\n【详细纪要】：已升格旧L1摘要。", "source_file": f"Memory_Level_1_{superseded_l1_id}.md", "course_id": "default", "dataset": ds},
                {"content": "【记录时间：2026-10-15 14:00:00】\n【时间跨度】：2026-09-01 09:00 ~ 2026-09-22 18:00\n【详细纪要】：九月远期L4归档。", "source_file": f"Memory_Level_4_{older_l4_id}.md", "course_id": "default", "dataset": ds},
            ]
        return []

    mock_rag.retrieve_with_metadata.side_effect = _fake_retrieve_meta
    # Intentionally returned out of chronological order + includes duplicate anchor & current session
    mock_rag.retrieve_memory_with_metadata.return_value = [
        {"source_type": "memory", "chroma_doc_id": "doc_curr", "memory_log_id": 9001, "session_id": "sess_curr", "content": "【对话记录 (2026-12-13 00:05:00)】\n用户：当前会话重复项", "timestamp": "2026-12-13 00:05:00", "is_liked": 0, "status": "active"},
        {"source_type": "memory", "chroma_doc_id": "doc_anchor_l0", "memory_log_id": anchor_l0_id, "session_id": "sess_prev", "content": "【对话记录 (2026-12-12 20:00:00)】\n用户：刚聊过的跨会话内容", "timestamp": "2026-12-12 20:00:00", "is_liked": 0, "status": "active"},
        {"source_type": "memory", "chroma_doc_id": "doc_nov", "memory_log_id": 9002, "session_id": "sess_old_2", "content": "【对话记录 (2026-11-20 15:00:00)】\n用户：十一月对话片段", "timestamp": "2026-11-20 15:00:00", "is_liked": 0, "status": "active"},
        {"source_type": "memory", "chroma_doc_id": "doc_aug", "memory_log_id": 9003, "session_id": "sess_old_1", "content": "【对话记录 (2026-08-18 21:36:11)】\n用户：八月对话片段", "timestamp": "2026-08-18 21:36:11", "is_liked": 0, "status": "active"},
    ]

    with patch("backend.services.rag_factory.get_rag_client", return_value=mock_rag):
        bundle, _, mem_cnt = build_base_system_prompt(last_user_msg="回忆一下之前聊过的事", session_id="sess_curr")

    assert mem_cnt == 3
    mem_block = bundle.dynamic_tail.split("<retrieved_past_memory_archives>")[1].split("</retrieved_past_memory_archives>")[0]
    assert "当前会话重复项" not in mem_block
    assert "刚聊过的跨会话内容" not in mem_block
    assert "近期L2锚点摘要" not in mem_block
    assert "已升格旧L1摘要" not in mem_block

    # Chronological order: Aug -> Sep -> Nov
    idx_aug = mem_block.find("八月对话片段")
    idx_sep = mem_block.find("九月远期L4归档")
    idx_nov = mem_block.find("十一月对话片段")
    assert idx_aug != -1 and idx_sep != -1 and idx_nov != -1
    assert idx_aug < idx_sep < idx_nov


def test_chroma_retrieve_memory_mild_recency_weighting_and_chronological_sort_bug_73(mock_db_path):
    """
    TDD [Bug #73 Slice 2]:
    - Mild recency boost favors newer memory when semantic distances are close (0.42 recent vs 0.40 old),
      while still letting a far stronger semantic match (0.20 old) win.
    - Excludes memories belonging to `exclude_session_id`.
    - Returns final top-k sorted chronologically (oldest -> newest).
    """
    from datetime import datetime, timedelta
    from unittest.mock import MagicMock, patch
    from backend.services.chroma_client import ChromaRAGClient

    now = datetime.now()
    ts_recent = (now - timedelta(days=1)).strftime("%Y-%m-%d %H:%M:%S")
    ts_old_close = (now - timedelta(days=120)).strftime("%Y-%m-%d %H:%M:%S")
    ts_old_strong = (now - timedelta(days=150)).strftime("%Y-%m-%d %H:%M:%S")
    ts_curr = now.strftime("%Y-%m-%d %H:%M:%S")

    client = ChromaRAGClient()
    fake_col = MagicMock()
    fake_col.count.return_value = 4
    fake_col.query.return_value = {
        "ids": [["doc_curr", "doc_old_strong", "doc_old_close", "doc_recent"]],
        "documents": [
            [
                f"【对话记录 ({ts_curr})】\n用户：当前会话消息",
                f"【对话记录 ({ts_old_strong})】\n用户：强相关远期记忆",
                f"【对话记录 ({ts_old_close})】\n用户：弱略近语义远期记忆",
                f"【对话记录 ({ts_recent})】\n用户：近期近似语义记忆",
            ]
        ],
        "distances": [[0.15, 0.20, 0.40, 0.42]],
        "metadatas": [
            [
                {"timestamp": ts_curr, "session_id": "sess_curr"},
                {"timestamp": ts_old_strong, "session_id": "sess_old_1"},
                {"timestamp": ts_old_close, "session_id": "sess_old_2"},
                {"timestamp": ts_recent, "session_id": "sess_prev"},
            ]
        ],
    }

    with patch.object(client, "_get_collection", return_value=fake_col), \
         patch.object(client, "_get_memory_log_metadata_map", return_value={}):
        items = client.retrieve_memory_with_metadata("查询测试", n_results=2, exclude_session_id="sess_curr")

    assert len(items) == 2
    ids = [it["chroma_doc_id"] for it in items]
    # Selected: strong old match (0.20) + recent close match (0.42 boosted < 0.40 old), sorted chronologically!
    assert ids == ["doc_old_strong", "doc_recent"]


def test_memory_status_endpoint_returns_cross_session_uncompacted_count_bug_73(mock_db_path):
    """
    TDD [Bug #73 Slice 2]:
    GET /api/chat/memory/status?session_id=... returns cross_session_uncompacted_count
    excluding active Level 0 rows from the current session.
    """
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from backend.database import get_db_connection
    from backend.routers.memory import router as memory_router

    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("DELETE FROM memory_logs")
    for i in range(3):
        cur.execute(
            "INSERT INTO memory_logs (content, level, status, session_id) VALUES (?, 0, 'active', 'sess_a')",
            (f"msg_a_{i}",),
        )
    for i in range(2):
        cur.execute(
            "INSERT INTO memory_logs (content, level, status, session_id) VALUES (?, 0, 'active', 'sess_b')",
            (f"msg_b_{i}",),
        )
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id) VALUES ('compressed_a', 0, 'compressed', 'sess_a')"
    )
    conn.commit()
    conn.close()

    app = FastAPI()
    app.include_router(memory_router)
    client = TestClient(app)

    res_b = client.get("/api/chat/memory/status?session_id=sess_b")
    assert res_b.status_code == 200
    data_b = res_b.json()
    assert data_b["uncompacted_count"] == 5
    assert data_b["cross_session_uncompacted_count"] == 3

    res_new = client.get("/api/chat/memory/status")
    assert res_new.status_code == 200
    data_new = res_new.json()
    assert data_new["uncompacted_count"] == 5
    assert data_new["cross_session_uncompacted_count"] == 5


def test_four_layer_kv_cache_prefix_and_cognitive_order_bug_74(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [Bug #74]:
    1. System Message (Message 0) holds Layer 0 (static persona -> relationship -> user_profile ->
       pedagogy -> format -> agent_execution_protocol) + Layer 1 (session-stable recent_journal_summaries,
       in-lesson course_settings & course_glossary) BEFORE <current_session_history>, staying byte-identical
       across turns even when per-turn RAG results change.
    2. Tail <system_injection> (Message N) holds ONLY Layer 3 per-turn dynamic state -> per-turn recall
       (past memories -> course knowledge) -> gateway & time -> compact execution pointer -> user instruction.
    3. <pedagogy_and_worldview> no longer duplicates <system_pass /> (owned by <active_lesson_context>).
    """
    from unittest.mock import MagicMock, patch
    from backend.database import get_db_connection
    from backend.services.assignment_manager import AssignmentManager
    from backend.services.context_manager import build_base_system_prompt, assemble_messages
    from backend.services.course_manager import (
        append_to_syllabus,
        create_course,
        enter_lesson_lock,
        ensure_active_lesson,
        exit_lesson_lock,
    )
    from backend.services.glossary_manager import GlossaryManager
    from backend.services.ldr_manager import LDRManager
    from backend.services.materials_manager import MaterialsManager
    from backend.services.mission_manager import MissionManager

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_bug74"
    MaterialsManager.create_course(cid, "架构优化课")
    create_course(cid, "架构优化课")
    MissionManager.upsert_user_mission(cid, "**Goal**: 精通上下文分层\n**Time Budget**: 每日30分钟")
    append_to_syllabus("第一阶段", "上下文分层", course_id=cid, lesson_no=1, key_points="动静分离;近因聚焦")
    ensure_active_lesson(cid)
    from datetime import datetime, timedelta
    GlossaryManager.upsert_term(term="KV缓存", definition="复用前缀注意力键值缓存", course_id=cid, scope="global", lesson_no=1)
    LDRManager.record_misconception(
        course_id=cid,
        topic="缓存失效",
        misconception="把时间戳放最前面",
        correction="时间放末尾",
        lesson_no=1,
        now=datetime.now() - timedelta(days=3),
        sync_file=False,
    )
    conn = get_db_connection()
    conn.execute("DELETE FROM memory_logs")
    conn.execute(
        "INSERT INTO memory_logs (content, summary, level, status, timestamp) VALUES ('', ?, 2, 'active', '2026-12-12 16:00:00')",
        ("【时间跨度】：2026-12-10 10:00 ~ 2026-12-11 19:00\n【详细纪要】：近期L2锚点摘要。",),
    )
    conn.execute(
        "INSERT INTO memory_logs (content, summary, level, status, session_id, chroma_doc_id, timestamp) VALUES (?, '', 0, 'active', 'sess_prev', 'doc_l0_prev', '2026-12-12 20:00:00')",
        ("【对话记录 (2026-12-12 20:00:00)】\n用户：上一会话未归档\n媚吻锋：明白",),
    )
    conn.commit()
    conn.close()
    AssignmentManager.create_assignment(cid, lesson_no=1, title="缓存对比实验", requirements="测算前缀命中率", entry_file="lesson_01/bench.md")

    enter_lesson_lock(cid)
    try:
        rag_turn1 = MagicMock()
        rag_turn1.retrieve_with_metadata.side_effect = lambda q, dataset_names=None, **kw: (
            [{"content": "知识卡片A：动静分层原理", "source_file": "References/01_kv.md", "course_id": cid, "dataset": "Classroom_Knowledge"}]
            if (dataset_names or [""])[0] == "Classroom_Knowledge"
            else []
        )
        rag_turn1.retrieve_memory_with_metadata.return_value = [
            {"source_type": "memory", "chroma_doc_id": "doc_old_1", "memory_log_id": 801, "session_id": "sess_old", "content": "【对话记录 (2026-10-01 10:00:00)】\n用户：十月记忆", "timestamp": "2026-10-01 10:00:00", "is_liked": 0, "status": "active"}
        ]

        with patch("backend.services.rag_factory.get_rag_client", return_value=rag_turn1):
            bundle1, _, _ = build_base_system_prompt(
                last_user_msg="帮我分析上下文分层",
                current_file_path="d:/MeiWenfeng-Classroom/backend/services/context_manager.py",
                cursor_line=100,
                atmosphere_mode="study",
                session_id="sess_curr_74",
            )
        assembled1 = assemble_messages([{"role": "user", "content": "帮我分析上下文分层"}], bundle1)
        sys_msg = assembled1[0]["content"]
        tail_msg = assembled1[-1]["content"]

        # 1. Layer 0 + Layer 1 strictly ordered in Message 0 (System Prefix)
        prefix_markers = [
            "<character_persona>",
            "<relationship_context>",
            "<user_profile>",
            "<pedagogy_and_worldview>",
            "<response_format_rules>",
            "<agent_execution_protocol>",
            "<recent_journal_summaries>",
            "<course_settings>",
            "<course_glossary>",
            "\n<current_session_history>",
        ]
        prefix_positions = [sys_msg.find(m) for m in prefix_markers]
        for marker, pos in zip(prefix_markers, prefix_positions):
            assert pos != -1, f"Missing {marker} in Message 0 system prefix"
        assert prefix_positions == sorted(prefix_positions), f"Out-of-order prefix markers: {list(zip(prefix_markers, prefix_positions))}"

        # Static prompt remains pure (no tool names) and pedagogy deduplicated <system_pass />
        assert "search_memory" not in bundle1.static_system_prompt
        pedagogy_block = bundle1.static_system_prompt.split("<pedagogy_and_worldview>")[1].split("</pedagogy_and_worldview>")[0]
        assert "<system_pass" not in pedagogy_block

        # Stable blocks MUST NOT be duplicated in tail_msg
        for moved_up in ("</agent_execution_protocol>", "<environment_constraints>", "</recent_journal_summaries>", "</course_settings>", "</course_glossary>"):
            assert moved_up not in tail_msg, f"{moved_up} should be in Message 0 prefix, not tail"

        # 2. Layer 3 strictly ordered in Message N (Tail Dynamic Injection)
        tail_markers = [
            "</current_session_history>",
            "<active_atmosphere_mode>",
            "<dynamic_attributes>",
            "<active_lesson_context>",
            "<course_assignments",
            "<due_misconception_review",
            "<ide_context>",
            "<retrieved_past_memory_archives>",
            "<retrieved_course_knowledge>",
            "<openclaw_gateway_status>",
            "<current_time>",
            "[EXECUTION POINTER:",
            "[NOTE:",
            "<current_user_instruction>",
        ]
        tail_positions = [tail_msg.find(m) for m in tail_markers]
        for marker, pos in zip(tail_markers, tail_positions):
            assert pos != -1, f"Missing {marker} in tail message"
        assert tail_positions == sorted(tail_positions), f"Out-of-order tail markers: {list(zip(tail_markers, tail_positions))}"

        # 3. Multi-turn KV-Cache prefix byte-identity across different RAG retrievals
        rag_turn2 = MagicMock()
        rag_turn2.retrieve_with_metadata.side_effect = lambda q, dataset_names=None, **kw: (
            [{"content": "知识卡片B：完全不同的第二轮讲义", "source_file": "References/02_other.md", "course_id": cid, "dataset": "Classroom_Knowledge"}]
            if (dataset_names or [""])[0] == "Classroom_Knowledge"
            else []
        )
        rag_turn2.retrieve_memory_with_metadata.return_value = []
        with patch("backend.services.rag_factory.get_rag_client", return_value=rag_turn2):
            bundle2, _, _ = build_base_system_prompt(
                last_user_msg="第二轮换个问题",
                atmosphere_mode="study",
                session_id="sess_curr_74",
            )
        assembled2 = assemble_messages(
            [
                {"role": "user", "content": "帮我分析上下文分层"},
                {"role": "assistant", "content": "好的<monologue>嗯</monologue><property_update affection_delta=\"0\" />"},
                {"role": "user", "content": "第二轮换个问题"},
            ],
            bundle2,
        )
        assert assembled1[0]["content"] == assembled2[0]["content"]
    finally:
        exit_lesson_lock()


def test_local_endpoint_preserves_historical_think_as_structured_reasoning_content():
    """
    - For local inference endpoints (regardless of model name), historical assistant `<think>...</think>`
      is extracted into structured `assistant.reasoning_content` and stripped from `content`.
    - For cloud endpoints (e.g. DeepSeek, OpenAI, relays), historical `<think>` is stripped without
      attaching `reasoning_content` to protect cloud prefix caching and input-token billing.
    """
    from backend.services.context_manager import ContextBundle, assemble_messages

    history = [
        {"role": "user", "content": "第一问：天干有几个？"},
        {
            "role": "assistant",
            "content": "<think>第一轮推演：十天干甲乙丙丁戊己庚辛壬癸。</think>\n\n十个天干。<monologue>基础扎实。</monologue>",
        },
        {"role": "user", "content": "第二问：地支呢？"},
        {
            "role": "assistant",
            "content": "<think>第二轮推演：十二地支子丑寅卯辰巳午未申酉戌亥。</think>\n\n十二个地支。<monologue>继续推进。</monologue>",
        },
        {"role": "user", "content": "第三问：两者怎么配对？"},
    ]

    local_bundle = ContextBundle(
        static_system_prompt="You are a mentor.",
        dynamic_tail="",
        base_url="http://127.0.0.1:18200/v1",
    )
    assembled_local = assemble_messages(history, local_bundle)
    asst_msgs_local = [m for m in assembled_local if m["role"] == "assistant"]
    assert len(asst_msgs_local) == 2

    # Both historical assistant turns carry structured reasoning_content and clean content
    assert asst_msgs_local[0].get("reasoning_content") == "第一轮推演：十天干甲乙丙丁戊己庚辛壬癸。"
    assert "<think>" not in asst_msgs_local[0]["content"]
    assert "十个天干。" in asst_msgs_local[0]["content"]

    assert asst_msgs_local[1].get("reasoning_content") == "第二轮推演：十二地支子丑寅卯辰巳午未申酉戌亥。"
    assert "<think>" not in asst_msgs_local[1]["content"]
    assert "十二个地支。" in asst_msgs_local[1]["content"]

    # Cloud endpoint keeps inline <think> on first one-shot assistant and strips subsequent ones without reasoning_content
    # Also verify pre-existing reasoning_content on input messages is stripped for cloud endpoints
    history_with_rc = list(history)
    history_with_rc[1] = dict(history_with_rc[1], reasoning_content="pre-existing thought")
    cloud_bundle = ContextBundle(
        static_system_prompt="You are a mentor.",
        dynamic_tail="",
        base_url="https://api.deepseek.com/v1",
    )
    assembled_cloud = assemble_messages(history_with_rc, cloud_bundle)
    asst_msgs_cloud = [m for m in assembled_cloud if m["role"] == "assistant"]
    assert len(asst_msgs_cloud) == 2
    assert "reasoning_content" not in asst_msgs_cloud[0]
    assert "reasoning_content" not in asst_msgs_cloud[1]
    assert "<think>" in asst_msgs_cloud[0]["content"]
    assert "<think>" not in asst_msgs_cloud[1]["content"]

    # Hostname parsing avoids substring false positives and supports IPv6 loopback
    from backend.services.context_manager import should_preserve_thinking_history
    assert should_preserve_thinking_history("https://localhost.example.com/v1") is False
    assert should_preserve_thinking_history("http://[::1]:18200/v1") is True






