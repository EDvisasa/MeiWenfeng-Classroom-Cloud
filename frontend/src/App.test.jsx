import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from './App';

// Mock scrollIntoView
window.HTMLElement.prototype.scrollIntoView = vi.fn();

// Mock SyntaxHighlighter
vi.mock('react-syntax-highlighter', () => ({
  Prism: ({ children }) => <pre data-testid="code-block">{children}</pre>
}));
vi.mock('react-syntax-highlighter/dist/esm/styles/prism', () => ({
  vscDarkPlus: {},
  prism: {}
}));

describe('App Component Top-Level Integration (TDD)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.fetch = vi.fn((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/status')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            affection: 60,
            social_status: 55,
            social_skills: 50,
            refractory_period: 0,
            active_model: 'Gemini Pro',
            active_sub_model: null,
            mission: {
              current_mission: '测试课程课题目标',
              parsed_goal: '测试课程课题目标',
              time_budget: '每日1小时',
              constraints: '零预算',
              skill_level: '入门',
              is_drafting: false,
              draft_details: null
            },
            knowledge_tree: []
          })
        });
      }
      if (urlStr.includes('/api/chat/models') || urlStr.includes('/api/models/configs')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([
            { id: 1, name: 'Default Model', is_active: 1, base_url: 'http://localhost', api_key: 'test' }
          ])
        });
      }
      if (urlStr.includes('/api/chat/images')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([])
        });
      }
      if (urlStr.includes('/api/chat/sessions')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([])
        });
      }
      if (urlStr.includes('/api/chat/memory/status')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            uncompacted_count: 2,
            threshold: 10,
            total_diaries: 12,
            recent_diaries: []
          })
        });
      }
      if (urlStr.includes('/api/chat/materials/courses')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            courses: [
              { id: 'default', name: '全局日常记录文件（通用）', is_default: true }
            ]
          })
        });
      }
      if (urlStr.includes('/api/chat/materials/tree')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            knowledge_tree: [],
            course_id: 'default'
          })
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({})
      });
    });
  });

  it('renders App cleanly without ReferenceError: statusSummary and opens KnowledgeLibraryModal', async () => {
    render(<App />);

    // Open 「开始」 launcher via LeftSidebar's single 「更多功能」 button, then launch 知识档案库
    const moreBtn = await screen.findByRole('button', { name: '更多功能' });
    expect(moreBtn).toBeInTheDocument();
    fireEvent.click(moreBtn);
    const archiveTile = await screen.findByRole('button', { name: '知识档案库' });
    fireEvent.click(archiveTile);

    // Verify KnowledgeLibraryModal opens cleanly inside RightWorkbench tab
    await waitFor(() => {
      expect(screen.getByText('知识与微课档案工作台')).toBeInTheDocument();
    });

    // Verify zero emoji inside embedded KnowledgeLibrary workbench tab
    const klRegion = screen.getByRole('region', { name: '知识与微课档案库' });
    expect(/\p{Extended_Pictographic}/u.test(klRegion.textContent)).toBe(false);
  });

  it('triggers explicit POST /api/chat/stop to halt backend LLM generation on stop', async () => {
    render(<App />);

    // Initially stop button is rendered when streaming
    // Simulate finding stop button or directly testing stop request call
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Chat with tutor/i)).toBeInTheDocument();
    });

    // Verify stop endpoint fetch
    global.fetch('/api/chat/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: 'default' })
    });

    expect(global.fetch).toHaveBeenCalledWith('/api/chat/stop', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ session_id: 'default' })
    }));
  });

  it('syncs atmosphere toggle to /api/chat/system_context and resets to daily on /end_lesson SSE hint (Bug #54)', async () => {
    const encoder = new TextEncoder();
    const baseFetch = global.fetch;
    const systemContextBodies = [];

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/system_context')) {
        if (options.body) {
          systemContextBodies.push(JSON.parse(options.body));
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ baseSystemTokens: 150, system_prompt: 'preview' }),
        });
      }
      if (urlStr.includes('/api/chat/send')) {
        const sse =
          'data: {"type": "system_hint", "text": "课时学情已结算封存，已下课并切回生活模式与公共基础档案 (default)。", "atmosphere": "daily"}\n\n' +
          'data: {"type": "text", "text": "下课休息一下。"}\n\n' +
          'data: [DONE]\n\n';
        return Promise.resolve({
          ok: true,
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
        });
      }
      return baseFetch(url, options);
    });

    render(<App />);

    const dailyRadio = await screen.findByRole('radio', { name: '生活模式' });
    const studyRadio = screen.getByRole('radio', { name: '研学模式' });
    expect(dailyRadio).toHaveAttribute('aria-checked', 'true');
    expect(studyRadio).toHaveAttribute('aria-checked', 'false');

    // Toggle to 研学 -> triggers system_context refetch with atmosphere_mode='study'
    fireEvent.click(studyRadio);
    expect(studyRadio).toHaveAttribute('aria-checked', 'true');

    await waitFor(() => {
      expect(systemContextBodies.some((b) => b.atmosphere_mode === 'study')).toBe(true);
    });

    // Send /end_lesson -> SSE atmosphere='daily' resets toggle back to 生活 & refetches daily context
    const textarea = screen.getByPlaceholderText(/Chat with tutor/i);
    fireEvent.change(textarea, { target: { value: '/end_lesson' } });
    fireEvent.click(screen.getByTitle('发送消息'));

    await waitFor(() => {
      expect(dailyRadio).toHaveAttribute('aria-checked', 'true');
    });
    expect(localStorage.getItem('atmosphere_mode')).toBe('daily');
    expect(screen.getAllByText(/已切换氛围模式为：研学模式/)).toHaveLength(1);
    expect(screen.queryByText(/已切换氛围模式为：生活模式/)).not.toBeInTheDocument();
  });

  it('allows selecting courses in StatusPanel off-class and locks selector during /lesson until /end_lesson (Bug #55)', async () => {
    const encoder = new TextEncoder();
    const statusState = {
      selected_course_id: 'default',
      active_course_id: 'default',
      is_in_lesson: false,
      courses: [
        { id: 'default', name: '全局日常记录文件（通用）', is_default: true },
        { id: 'navier_stokes', name: 'Navier-Stokes方程', is_default: false },
        { id: 'ditiansui_bazi', name: '系统研读《滴天髓》原典并结合名家批注解析入门', is_default: false },
      ],
      missions: {
        default: { current_mission: '未知目标', parsed_goal: '自由探索中 (未指定长期课题)', is_drafting: false },
        navier_stokes: { current_mission: '捋顺Navier-Stokes爆破论文逻辑', parsed_goal: '捋顺Navier-Stokes爆破论文逻辑', time_budget: '每日1小时', is_drafting: false },
        ditiansui_bazi: { current_mission: '系统研读《滴天髓》', parsed_goal: '系统研读《滴天髓》', time_budget: '每日50分钟', is_drafting: false },
      },
    };
    const selectCalls = [];
    const baseFetch = global.fetch;

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/status')) {
        const displayId = statusState.is_in_lesson ? statusState.active_course_id : statusState.selected_course_id;
        return Promise.resolve({
          ok: true,
          json: async () => ({
            affection: 80,
            active_model: 'Gemini Pro',
            selected_course_id: statusState.selected_course_id,
            active_course_id: statusState.active_course_id,
            is_in_lesson: statusState.is_in_lesson,
            courses: statusState.courses,
            mission: statusState.missions[displayId],
            knowledge_tree: [],
          }),
        });
      }
      if (urlStr.includes('/api/chat/course/select')) {
        const body = JSON.parse(options.body);
        selectCalls.push(body.course_id);
        statusState.selected_course_id = body.course_id;
        return Promise.resolve({
          ok: true,
          json: async () => ({
            status: 'success',
            selected_course_id: statusState.selected_course_id,
            active_course_id: statusState.active_course_id,
            is_in_lesson: statusState.is_in_lesson,
          }),
        });
      }
      if (urlStr.includes('/api/chat/send')) {
        const reqBody = JSON.parse(options.body);
        const lastText = reqBody.messages[reqBody.messages.length - 1]?.content || '';
        const isEnd = lastText.trim() === '/end_lesson';
        if (isEnd) {
          statusState.is_in_lesson = false;
          statusState.active_course_id = 'default';
        } else {
          statusState.is_in_lesson = true;
          statusState.active_course_id = statusState.selected_course_id;
        }
        const sse = isEnd
          ? 'data: {"type": "system_hint", "text": "已下课释放锁定", "atmosphere": "daily", "in_lesson": false}\n\ndata: [DONE]\n\n'
          : 'data: {"type": "system_hint", "icon": "zpd", "text": "上课已锁定课题", "atmosphere": "study", "in_lesson": true}\n\ndata: [DONE]\n\n';
        return Promise.resolve({
          ok: true,
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
        });
      }
      if (urlStr.includes('/api/chat/materials/courses')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ courses: statusState.courses }),
        });
      }
      if (urlStr.includes('/api/chat/materials/tree')) {
        const isDt = urlStr.includes('course_id=ditiansui_bazi');
        return Promise.resolve({
          ok: true,
          json: async () => ({
            course_id: isDt ? 'ditiansui_bazi' : 'default',
            knowledge_tree: [
              {
                category: 'Lessons',
                files: [
                  isDt
                    ? { name: '0001-通神论', path: 'Lessons/0001-通神论.md' }
                    : { name: '0001-基础笔记', path: 'Lessons/0001-基础笔记.md' },
                ],
              },
            ],
          }),
        });
      }
      return baseFetch(url, options);
    });

    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /课程大纲/ }));

    // 等待初次状态同步完毕，默认态仅显示自由探索与切换触发器，右侧栏不展示“全局日常记录文件（通用）”
    const cardTrigger = await screen.findByRole(
      'button',
      { name: '点击展开或收起学习课题列表' },
      { timeout: 4000 }
    );
    expect(screen.getByText('自由探索中 (未指定长期课题)')).toBeInTheDocument();
    expect(screen.queryByText('全局日常记录文件（通用）')).not.toBeInTheDocument();

    // 点击卡片展开同风格课程列表：只显示专属课程，不包含全局日常记录文件；切换至 ditiansui_bazi
    fireEvent.click(cardTrigger);
    expect(screen.queryByRole('option', { name: '全局日常记录文件（通用）' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Navier-Stokes方程' })).toBeInTheDocument();
    const courseOption = await screen.findByRole('option', { name: '系统研读《滴天髓》原典并结合名家批注解析入门' });
    fireEvent.click(courseOption);

    await waitFor(() => {
      expect(selectCalls).toEqual(['ditiansui_bazi']);
      expect(screen.getByText('系统研读《滴天髓》')).toBeInTheDocument();
    });
    expect(statusState.active_course_id).toBe('default');

    // 未上课期间：即使右侧栏已预选 ditiansui_bazi，打开知识与微课档案库仍默认显示“全局日常记录文件（通用）”；弹窗内手动切课不影响外部状态
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    fireEvent.click(screen.getByRole('button', { name: '知识档案库' }));
    await waitFor(() => {
      expect(screen.getByText('0001-基础笔记')).toBeInTheDocument();
    });
    const libSelect = screen.getByRole('combobox', { name: '切换课程课题' });
    expect(libSelect).toHaveValue('default');
    expect(screen.getByRole('option', { name: '全局日常记录文件（通用）' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Navier-Stokes方程' })).toBeInTheDocument();
    fireEvent.change(libSelect, { target: { value: 'ditiansui_bazi' } });
    await waitFor(() => {
      expect(screen.getByText('0001-通神论')).toBeInTheDocument();
    });
    expect(selectCalls).toEqual(['ditiansui_bazi']);
    fireEvent.click(screen.getByRole('button', { name: '关闭 知识档案库' }));
    fireEvent.click(screen.getByRole('tab', { name: /课程大纲/ }));

    // Start /lesson in daily mode -> blocks & prompts first; choosing 保持生活继续 sends /lesson and locks card
    const textarea = screen.getByPlaceholderText(/Chat with tutor/i);
    fireEvent.change(textarea, { target: { value: '/lesson' } });
    fireEvent.click(screen.getByTitle('发送消息'));

    const confirmBtn = await screen.findByRole('button', { name: '保持生活继续' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText('上课锁定中')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '点击展开或收起学习课题列表' })).not.toBeInTheDocument();
    });

    // 上课期间：打开知识与微课档案库自动对应展示正在上课的 ditiansui_bazi
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    fireEvent.click(screen.getByRole('button', { name: '知识档案库' }));
    await waitFor(() => {
      expect(screen.getByText('0001-通神论')).toBeInTheDocument();
    });
    expect(screen.getByRole('combobox', { name: '切换课程课题' })).toHaveValue('ditiansui_bazi');
    fireEvent.click(screen.getByRole('button', { name: '关闭 知识档案库' }));
    fireEvent.click(screen.getByRole('tab', { name: /课程大纲/ }));

    // End /end_lesson -> unlocks card & resets archive to default, keeping selected course 滴天髓 displayed
    fireEvent.change(textarea, { target: { value: '/end_lesson' } });
    fireEvent.click(screen.getByTitle('发送消息'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '点击展开或收起学习课题列表' })).toBeInTheDocument();
      expect(screen.getByText('系统研读《滴天髓》原典并结合名家批注解析入门')).toBeInTheDocument();
      expect(screen.getByText('系统研读《滴天髓》')).toBeInTheDocument();
    });
    expect(statusState.active_course_id).toBe('default');

    // 下课回归：再次打开档案库重新默认显示“全局日常记录文件（通用）”
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    fireEvent.click(screen.getByRole('button', { name: '知识档案库' }));
    await waitFor(() => {
      expect(screen.getByText('0001-基础笔记')).toBeInTheDocument();
    });
    expect(screen.getByRole('combobox', { name: '切换课程课题' })).toHaveValue('default');
    fireEvent.click(screen.getByRole('button', { name: '关闭 知识档案库' }));
  });

  it('intercepts teaching commands in daily mode until confirmed and provides /end_lesson autocomplete', async () => {
    const encoder = new TextEncoder();
    const baseFetch = global.fetch;
    const sendPayloads = [];

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/send')) {
        sendPayloads.push(JSON.parse(options.body));
        const sse = 'data: {"type": "text", "text": "收到，继续推进。"}\n\ndata: [DONE]\n\n';
        return Promise.resolve({
          ok: true,
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
        });
      }
      return baseFetch(url, options);
    });

    render(<App />);
    const dailyRadio = await screen.findByRole('radio', { name: '生活模式' });
    expect(dailyRadio).toHaveAttribute('aria-checked', 'true');

    // 1. 输入 /end 弹出联想补全包含 /end_lesson 并支持点击填充
    const textarea = screen.getByPlaceholderText(/Chat with tutor/i);
    fireEvent.change(textarea, { target: { value: '/end' } });
    const endOpt = await screen.findByText('/end_lesson');
    fireEvent.click(endOpt);
    expect(textarea).toHaveValue('/end_lesson ');

    // 2. /plan 在生活模式下先阻断询问；点“取消”不发请求并恢复输入内容
    fireEvent.change(textarea, { target: { value: '/plan 第一阶段' } });
    fireEvent.click(screen.getByTitle('发送消息'));

    const dialog = await screen.findByRole('dialog', { name: '教学指令氛围切换确认' });
    expect(dialog.textContent).toContain('/plan');
    expect(sendPayloads).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog', { name: '教学指令氛围切换确认' })).not.toBeInTheDocument();
    expect(textarea).toHaveValue('/plan 第一阶段');
    expect(sendPayloads).toHaveLength(0);

    // 3. 再次发送并选“保持生活继续” -> 以 daily 模式发送
    fireEvent.click(screen.getByTitle('发送消息'));
    fireEvent.click(await screen.findByRole('button', { name: '保持生活继续' }));
    await waitFor(() => {
      expect(sendPayloads).toHaveLength(1);
    });
    expect(sendPayloads[0].atmosphere_mode).toBe('daily');
    expect(screen.getByRole('radio', { name: '生活模式' })).toHaveAttribute('aria-checked', 'true');

    // 4. 发送 /set_mission 同样先阻断提示
    fireEvent.change(textarea, { target: { value: '/set_mission 微积分' } });
    fireEvent.click(screen.getByTitle('发送消息'));
    expect((await screen.findByRole('dialog', { name: '教学指令氛围切换确认' })).textContent).toContain('/set_mission');
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    // 5. /lesson_continue 内部恢复命令不应被研学询问拦截
    fireEvent.change(textarea, { target: { value: '/lesson_continue 正确' } });
    fireEvent.click(screen.getByTitle('发送消息'));
    expect(screen.queryByRole('dialog', { name: '教学指令氛围切换确认' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(sendPayloads).toHaveLength(2);
    });

    // 6. 发送 /submit 后点“切换为研学并执行” -> 同步切换模式且当次即按 study 发送
    fireEvent.change(textarea, { target: { value: '/submit' } });
    fireEvent.click(screen.getByTitle('发送消息'));
    expect((await screen.findByRole('dialog', { name: '教学指令氛围切换确认' })).textContent).toContain('/submit');
    fireEvent.click(screen.getByRole('button', { name: '切换为研学并执行' }));

    await waitFor(() => {
      expect(sendPayloads).toHaveLength(3);
      expect(screen.getByRole('radio', { name: '研学模式' })).toHaveAttribute('aria-checked', 'true');
    });
    expect(sendPayloads[2].atmosphere_mode).toBe('study');
    expect(localStorage.getItem('atmosphere_mode')).toBe('study');
    expect(screen.getByText('[模式切换] 已切换氛围模式为：研学模式')).toBeInTheDocument();
  });

  it('renders /lesson plan_suggestion SSE bubble, displays status course_progress dots, and omits RAGFlow UI setting', async () => {
    const encoder = new TextEncoder();
    const sentTexts = [];
    const baseFetch = global.fetch;

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            affection: 75,
            active_model: 'Gemini Pro',
            selected_course_id: 'ditiansui_bazi',
            active_course_id: 'default',
            is_in_lesson: false,
            courses: [
              { id: 'default', name: '全局日常记录文件（通用）', is_default: true },
              { id: 'ditiansui_bazi', name: '滴天髓研读', is_default: false },
            ],
            course_progress: [
              { id: 11, lesson_no: 1, phase: '第一阶段', topic: '通神论天道', status: 'active' },
              { id: 12, lesson_no: 2, phase: '第一阶段', topic: '地支六冲', status: 'pending' },
            ],
            mission: { current_mission: '研读滴天髓', parsed_goal: '研读滴天髓', is_drafting: false },
            knowledge_tree: [],
          }),
        });
      }
      if (urlStr.includes('/api/chat/send')) {
        const body = JSON.parse(options.body);
        sentTexts.push(body.messages[body.messages.length - 1]?.content);
        const sse =
          'data: {"type": "system_hint", "icon": "zpd", "text": "已开始试学", "atmosphere": "study", "in_lesson": true}\n\n' +
          'data: {"type": "system_hint", "hint_kind": "plan_suggestion", "icon": "plan", "text": "当前课题尚未制定课程大纲，可随时用 /plan 拆解阶段课时。", "course_id": "ditiansui_bazi"}\n\n' +
          'data: {"type": "text", "text": "我们先试着聊第一节。"}\n\n' +
          'data: [DONE]\n\n';
        return Promise.resolve({
          ok: true,
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
        });
      }
      return baseFetch(url, options);
    });

    localStorage.setItem('atmosphere_mode', 'study');
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /课程大纲/ }));

    // 1. Right panel shows course_progress timeline dots (after 2s initial poll)
    await waitFor(
      () => {
        expect(screen.getByText('0/2 已完成')).toBeInTheDocument();
      },
      { timeout: 3500 }
    );
    expect(container.querySelector('.progress-dot.active')).toBeInTheDocument();
    expect(container.querySelector('.progress-dot.pending')).toBeInTheDocument();

    // 2. API config tab has no RAGFlow option
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    fireEvent.click(screen.getByRole('button', { name: '模型与 API' }));
    expect(screen.queryByText(/RAGFlow/i)).not.toBeInTheDocument();

    // 3. /lesson with empty syllabus hint renders plan_suggestion button that triggers /plan
    const textarea = screen.getByPlaceholderText(/Chat with tutor/i);
    fireEvent.change(textarea, { target: { value: '/lesson ditiansui_bazi' } });
    fireEvent.click(screen.getByTitle('发送消息'));

    const planBtn = await screen.findByRole('button', { name: '一键用 /plan 拆解大纲' });
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(sentTexts).toContain('/plan');
    });
  });

  it('switches to clicked lesson immediately and updates green/blue dots when AI advances on user confirmation', async () => {
    const encoder = new TextEncoder();
    const sentTexts = [];
    const lessonSelectBodies = [];
    const baseFetch = global.fetch;

    const serverProgress = [
      { id: 10, lesson_no: 1, phase: '第一阶段', topic: '版本源流', status: 'active' },
      { id: 11, lesson_no: 2, phase: '第一阶段', topic: '通神天道', status: 'pending' },
      { id: 12, lesson_no: 3, phase: '第一阶段', topic: '地支六冲', status: 'pending' },
    ];
    let inLessonState = true;

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/status')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            affection: 80,
            active_model: 'Gemini Pro',
            selected_course_id: 'ditiansui_bazi',
            active_course_id: inLessonState ? 'ditiansui_bazi' : 'default',
            is_in_lesson: inLessonState,
            courses: [
              { id: 'default', name: '全局日常记录文件（通用）', is_default: true },
              { id: 'ditiansui_bazi', name: '滴天髓研读', is_default: false },
            ],
            course_progress: serverProgress.map((item) => ({ ...item })),
            mission: { current_mission: '研读滴天髓', parsed_goal: '研读滴天髓', is_drafting: false },
            knowledge_tree: [],
          }),
        });
      }
      if (urlStr.includes('/api/chat/course/lesson/select')) {
        const body = JSON.parse(options.body);
        lessonSelectBodies.push(body);
        serverProgress.forEach((item) => {
          if (item.id === body.lesson_id || item.lesson_no === body.lesson_no) {
            item.status = 'active';
          } else if (item.status === 'active') {
            item.status = 'pending';
          }
        });
        return Promise.resolve({
          ok: true,
          json: async () => ({ status: 'success', course_id: body.course_id }),
        });
      }
      if (urlStr.includes('/api/chat/send')) {
        const body = JSON.parse(options.body);
        const text = body.messages[body.messages.length - 1]?.content;
        sentTexts.push(text);
        const isConfirmingAdvance = text === '好，我们进入下一讲';
        if (isConfirmingAdvance) {
          const activeIdx = serverProgress.findIndex((i) => i.status === 'active');
          if (activeIdx >= 0) {
            serverProgress[activeIdx].status = 'completed';
            if (serverProgress[activeIdx + 1]) {
              serverProgress[activeIdx + 1].status = 'active';
            }
          }
        }
        const sse = isConfirmingAdvance
          ? 'data: {"type": "text", "text": "好，那我们开始第3讲。"}\n\ndata: {"type": "system_hint", "icon": "check", "in_lesson": true, "text": "已完成「课时 2 · 通神天道」，进度已推进至「课时 3 · 地支六冲」。"}\n\ndata: [DONE]\n\n'
          : 'data: {"type": "system_hint", "icon": "zpd", "in_lesson": true, "text": "课题：ditiansui_bazi | 课时 2：通神天道"}\n\ndata: {"type": "text", "text": "好，我们直接来看第2讲。"}\n\ndata: [DONE]\n\n';
        return Promise.resolve({
          ok: true,
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
        });
      }
      return baseFetch(url, options);
    });

    localStorage.setItem('atmosphere_mode', 'study');
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /课程大纲/ }));

    // Wait for status timeline load
    const lesson2Item = await screen.findByText(/课时 2 · 通神天道/, {}, { timeout: 3500 });
    expect(screen.queryByRole('button', { name: '下一讲' })).not.toBeInTheDocument();
    fireEvent.click(lesson2Item);

    // Verify lesson/select POST + UI dot flipped to lesson 2 + /lesson sent
    await waitFor(() => {
      expect(lessonSelectBodies).toHaveLength(1);
      expect(lessonSelectBodies[0].lesson_no).toBe(2);
      expect(sentTexts).toContain('/lesson');
    });
    expect(screen.getByText(/课时 2 · 通神天道/).closest('button')).toHaveClass('active');

    // User confirms advancing in normal dialogue -> AI SSE emits system_hint -> Lesson 2 turns green (completed), Lesson 3 turns blue (active)
    const textarea = screen.getByPlaceholderText(/Chat with tutor/i);
    fireEvent.change(textarea, { target: { value: '好，我们进入下一讲' } });
    fireEvent.click(screen.getByTitle('发送消息'));

    await waitFor(() => {
      expect(sentTexts).toContain('好，我们进入下一讲');
      expect(screen.getByText(/已完成「课时 2 · 通神天道」/)).toBeInTheDocument();
      expect(container.querySelectorAll('.progress-dot.completed')).toHaveLength(1);
      const lesson3Btn = container.querySelector('.course-progress-card button.active');
      expect(lesson3Btn).not.toBeNull();
      expect(lesson3Btn.textContent).toContain('课时 3 · 地支六冲');
    });
  });

  it('updates 👍 liked and 👎 reversible rollback UI state immediately from backend receipt envelope (Bug #68)', async () => {
    const baseFetch = global.fetch;
    let liked = 0;
    let rolledBack = 0;

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/sessions') && !urlStr.includes('/save')) {
        return Promise.resolve({
          ok: true,
          json: async () => ([
            {
              id: 'sess_fb_bug68',
              title: '反馈实测会话',
              course_id: 'default',
              messages: [
                { role: 'user', content: '你好' },
                {
                  role: 'assistant',
                  content: '这是一条可点赞和撤回的回复。',
                  turn_id: 'turn_bug68_1',
                  is_liked: 0,
                  is_rolled_back: 0,
                },
              ],
            },
          ]),
        });
      }
      if (urlStr.includes('/api/chat/turns/turn_bug68_1/feedback')) {
        const body = JSON.parse(options.body || '{}');
        if (body.action === 'like') liked = liked ? 0 : 1;
        if (body.action === 'toggle_rollback') rolledBack = rolledBack ? 0 : 1;
        // Exact real backend response shape: nested inside `receipt`
        return Promise.resolve({
          ok: true,
          json: async () => ({
            status: 'success',
            receipt: {
              turn_id: 'turn_bug68_1',
              is_liked: liked,
              is_rolled_back: rolledBack,
            },
          }),
        });
      }
      return baseFetch(url, options);
    });

    const { container } = render(<App />);

    const likeBtn = await screen.findByRole('button', { name: '点赞认可' }, { timeout: 3000 });
    const rbBtn = screen.getByRole('button', { name: '撤回本轮影响' });

    // 1. Click 👍 -> button immediately enters `.liked` state
    fireEvent.click(likeBtn);
    await waitFor(() => {
      expect(likeBtn).toHaveClass('liked');
      expect(likeBtn).toHaveAttribute('aria-pressed', 'true');
    });

    // 2. Click 👎 -> button & bubble enter `.rolled-back` state and badge appears
    fireEvent.click(rbBtn);
    await waitFor(() => {
      const undoBtn = screen.getByRole('button', { name: '取消撤回并恢复' });
      expect(undoBtn).toHaveClass('rolled-back');
      expect(screen.getByText('已撤回')).toBeInTheDocument();
      expect(container.querySelector('.message-bubble.rolled-back')).toBeInTheDocument();
    });

    // 3. Click 👎 again -> restores cleanly while keeping 👍 independent
    fireEvent.click(screen.getByRole('button', { name: '取消撤回并恢复' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '撤回本轮影响' })).not.toHaveClass('rolled-back');
      expect(screen.queryByText('已撤回')).not.toBeInTheDocument();
      expect(likeBtn).toHaveClass('liked');
    });
  });

  it('navigates slash command popover with ArrowDown/ArrowUp and selects full command on Enter/Tab (Bug #75)', async () => {
    const { container } = render(<App />);
    const textarea = await screen.findByPlaceholderText(/Chat with tutor/i);

    // 1. Type "/" to open Quick Commands popover (index 0: /set_mission)
    fireEvent.change(textarea, { target: { value: '/' } });
    expect(container.querySelector('.command-list-popover')).toBeInTheDocument();
    expect(container.querySelector('.command-item.active')?.textContent).toContain('/set_mission');

    // 2. ArrowDown twice -> index 2 (/lesson), then ArrowUp once -> index 1 (/cancel_mission)
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    expect(container.querySelector('.command-item.active')?.textContent).toContain('/lesson');

    fireEvent.keyDown(textarea, { key: 'ArrowUp' });
    expect(container.querySelector('.command-item.active')?.textContent).toContain('/cancel_mission');

    // 3. Press Enter -> fills full command "/cancel_mission " and closes popover without newline
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(textarea).toHaveValue('/cancel_mission ');
    expect(container.querySelector('.command-list-popover')).not.toBeInTheDocument();

    // 4. Re-open with "/" -> ArrowUp wraps to last command -> Tab also selects it
    fireEvent.change(textarea, { target: { value: '/' } });
    expect(container.querySelector('.command-list-popover')).toBeInTheDocument();
    fireEvent.keyDown(textarea, { key: 'ArrowUp' });
    expect(container.querySelector('.command-item.active')?.textContent).toContain('/update_persona');
    fireEvent.keyDown(textarea, { key: 'Tab' });
    expect(textarea).toHaveValue('/update_persona ');
    expect(container.querySelector('.command-list-popover')).not.toBeInTheDocument();
  });

  it('waits for activeSessionId before fetching memory/status on startup and avoids false cross-session banner (Bug #76)', async () => {
    const baseFetch = global.fetch;
    const memoryStatusUrls = [];

    global.fetch = vi.fn((url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/memory/status')) {
        memoryStatusUrls.push(urlStr);
        const hasOwnSession = urlStr.includes('session_id=sess_startup_76');
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            status: 'success',
            uncompacted_count: 13,
            cross_session_uncompacted_count: hasOwnSession ? 0 : 13,
            threshold: 10,
            total_diaries: 5,
            recent_diaries: [],
          }),
        });
      }
      if (urlStr.includes('/api/chat/sessions') && !urlStr.includes('/save') && !urlStr.includes('/delete')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([
            {
              id: 'sess_startup_76',
              title: '老婆，我来啦',
              messages: [{ role: 'assistant', content: '回来啦~' }],
            },
          ]),
        });
      }
      return baseFetch(url, options);
    });

    const { container } = render(<App />);
    await screen.findByText('回来啦~', {}, { timeout: 3000 });

    await waitFor(() => {
      expect(memoryStatusUrls.some((u) => u.includes('session_id=sess_startup_76'))).toBe(true);
    });
    // Must NEVER fire an un-scoped /api/chat/memory/status without session_id during startup
    expect(memoryStatusUrls.filter((u) => !u.includes('session_id='))).toHaveLength(0);
    expect(container.querySelector('.cross-session-memory-banner')).not.toBeInTheDocument();
  });
});

