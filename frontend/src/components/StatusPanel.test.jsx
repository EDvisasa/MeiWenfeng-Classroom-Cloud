import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import StatusPanel from './StatusPanel';

describe('StatusPanel Behavior Tests (ISSUE-56 Phase 1)', () => {

  const defaultProps = {
    currentThought: 'Thinking deeply...',
    affection: 80,
    personaType: 'simplified',
    handlePersonaTypeChange: vi.fn(),
    atmosphereMode: 'daily',
    handleAtmosphereModeChange: vi.fn(),
    models: [],
    activeModel: 'DeepSeek',
    handleModelChange: vi.fn(),
    activeSubModel: '',
    mission: { current_mission: 'Learn TDD In Depth', is_drafting: false },
    autoSummarize: true,
    onToggleAutoSummarize: vi.fn(),
    memoryStatus: {
      uncompacted_count: 2,
      threshold: 10,
      total_diaries: 5,
      recent_diaries: [
        { id: 101, timestamp: '2026-11-12 18:00:00', summary: '这是第一篇关于TDD的浓缩日记。', level: 1 },
        { id: 100, timestamp: '2026-11-11 12:00:00', summary: '这是第二篇关于架构设计的浓缩日记。', level: 1 }
      ]
    },
    onSummarizeMemory: vi.fn(),
    isSummarizingMemory: false,
    onOpenDatabaseViewer: vi.fn()
  };

  it('行为1：区块双核心渲染验证 (Renders two core sections: Persona & Memory Cognition)', () => {
    render(<StatusPanel {...defaultProps} />);
    
    // 断言导师状态区块标题与记忆中枢标题存在
    expect(screen.getByText('导师与授课状态')).toBeInTheDocument();
    expect(screen.getByText('记忆与学情沉淀')).toBeInTheDocument();
    
    // 断言内心想法与态度渲染
    expect(screen.getByText('此刻内心')).toBeInTheDocument();
    expect(screen.getByText('Thinking deeply...')).toBeInTheDocument();
    expect(screen.getByText('情深意切 (全然交付)')).toBeInTheDocument();
  });

  it('行为2：课题卡片拟定期（草稿锁定）与正常期状态切换 (Mission card drafting lock & active state)', () => {
    // 正常期
    const { rerender } = render(<StatusPanel {...defaultProps} />);
    expect(screen.getByText('课题执行中')).toBeInTheDocument();
    expect(screen.getByText('Learn TDD In Depth')).toBeInTheDocument();

    // 拟定期（草稿锁定）
    const draftProps = {
      ...defaultProps,
      mission: { current_mission: '制定新阶段计划', is_drafting: true }
    };
    rerender(<StatusPanel {...draftProps} />);
    expect(screen.getByText('目标拟定中 · 锁定')).toBeInTheDocument();
    expect(screen.getByText(/当前正在拟定学习计划/)).toBeInTheDocument();
  });

  it('行为3：自动/手动整理胶囊切换与回调 (Auto/Manual summarization toggle)', () => {
    const onToggleAutoSummarize = vi.fn();
    const { rerender } = render(
      <StatusPanel {...defaultProps} autoSummarize={true} onToggleAutoSummarize={onToggleAutoSummarize} />
    );

    const autoBtn = screen.getByText('自动整理');
    expect(autoBtn).toBeInTheDocument();
    expect(screen.getByText(/自动模式：满 10 轮对话自动触发后台浓缩/)).toBeInTheDocument();

    fireEvent.click(autoBtn);
    expect(onToggleAutoSummarize).toHaveBeenCalledTimes(1);

    // 切为手动模式
    rerender(
      <StatusPanel {...defaultProps} autoSummarize={false} onToggleAutoSummarize={onToggleAutoSummarize} />
    );
    expect(screen.getByText('手动整理')).toBeInTheDocument();
    expect(screen.getByText(/手动模式：已暂停自动触发，对话静默累加中/)).toBeInTheDocument();
  });

  it('行为4：未归档进度条与一键立即归档按钮状态 (Progress bar & manual archive action)', () => {
    const onSummarizeMemory = vi.fn();
    const { rerender } = render(
      <StatusPanel {...defaultProps} onSummarizeMemory={onSummarizeMemory} />
    );

    // 进度计数
    expect(screen.getByText('2 / 10 轮')).toBeInTheDocument();

    // 立即归档按钮可点击
    const archiveBtn = screen.getByText('立即归档');
    expect(archiveBtn).not.toBeDisabled();
    fireEvent.click(archiveBtn);
    expect(onSummarizeMemory).toHaveBeenCalledTimes(1);

    // 归档进行中 (Loading) 状态
    rerender(
      <StatusPanel {...defaultProps} isSummarizingMemory={true} />
    );
    const loadingBtn = screen.getByText('正在整理中...');
    expect(loadingBtn).toBeDisabled();

    // 未归档为 0 时禁用
    rerender(
      <StatusPanel
        {...defaultProps}
        memoryStatus={{ ...defaultProps.memoryStatus, uncompacted_count: 0 }}
      />
    );
    expect(screen.getByText('立即归档')).toBeDisabled();
  });

  it('行为5：近期浓缩日记时间轴渲染与折叠交互 (Recent diaries timeline & expand toggle)', () => {
    render(<StatusPanel {...defaultProps} />);

    expect(screen.getByText('近期浓缩日记')).toBeInTheDocument();
    expect(screen.getByText('共 5 篇')).toBeInTheDocument();
    expect(screen.getAllByText('L1 纪要')).toHaveLength(2);
    expect(screen.getByText(/这是第一篇关于TDD的浓缩日记/)).toBeInTheDocument();
    expect(screen.getByText(/这是第二篇关于架构设计的浓缩日记/)).toBeInTheDocument();
  });

  it('行为6：暂无日记时的优雅空状态 (Empty diaries state)', () => {
    render(
      <StatusPanel
        {...defaultProps}
        memoryStatus={{ uncompacted_count: 0, threshold: 10, total_diaries: 0, recent_diaries: [] }}
      />
    );

    expect(screen.getByText(/暂无已归档日记/)).toBeInTheDocument();
    expect(screen.getByText(/累计 10 轮对话后自动生成/)).toBeInTheDocument();
  });

  it('行为7：底部查看底层数据库快捷入口 (Database viewer link)', () => {
    const onOpenDatabaseViewer = vi.fn();
    render(<StatusPanel {...defaultProps} onOpenDatabaseViewer={onOpenDatabaseViewer} />);

    const dbLink = screen.getByText('查看完整 memory_logs 数据表');
    expect(dbLink).toBeInTheDocument();
    fireEvent.click(dbLink);
    expect(onOpenDatabaseViewer).toHaveBeenCalledWith('memory_logs');
  });

  it('行为8：顶部胶囊按钮强制单行不折行 (Header pills never wrap)', () => {
    render(<StatusPanel {...defaultProps} />);

    const pills = ['媚吻锋', '精简', '生活'].map((label) => screen.getByText(label));
    pills.forEach((pill) => {
      const btn = pill.closest('button');
      expect(btn).not.toBeNull();
      expect(btn.style.whiteSpace).toBe('nowrap');
      expect(btn.style.flexShrink).toBe('0');
    });
  });

  it('行为9：零 Emoji 原则全面审计 (Zero Emoji across component)', () => {
    const { container } = render(<StatusPanel {...defaultProps} />);
    const emojiRegex = /\p{Extended_Pictographic}/u;
    expect(container.textContent).not.toMatch(emojiRegex);
  });

  it('行为10：Markdown 格式的 Mission 文本智能解码与结构化展开 (Decodes raw markdown mission into clean Goal and expandable meta details)', () => {
    const rawMarkdownMission = `# Mission Objective\n\n**Goal**: 捋顺OpenAI关于Navier-Stokes方程有限时间爆破论文的核心逻辑\n\n**Time Budget**: 每日1小时\n\n**Constraints**: 零预算、不看视频教程、以放松探索为主\n\n**Verified Skill Level**: 大学高数/线代基础，微积分尚可，但散度与矩阵运动学概念已生锈`;

    render(
      <StatusPanel
        {...defaultProps}
        mission={{ current_mission: rawMarkdownMission, is_drafting: false }}
      />
    );

    // 断言不直接暴露原始 Markdown 标签 '# Mission Objective' 或 '**Goal**:'
    expect(screen.queryByText(/# Mission Objective/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\*\*Goal\*\*/)).not.toBeInTheDocument();

    // 断言解码后的目标文本清晰显示
    expect(screen.getByText('捋顺OpenAI关于Navier-Stokes方程有限时间爆破论文的核心逻辑')).toBeInTheDocument();
    // 断言时间预算 Chip 胶囊正常展示
    expect(screen.getByText('每日1小时')).toBeInTheDocument();

    // 规划详情直接常驻展示（无冗余收起按钮）
    expect(screen.getByText('零预算、不看视频教程、以放松探索为主')).toBeInTheDocument();
    expect(screen.getByText(/大学高数\/线代基础/)).toBeInTheDocument();
    expect(screen.queryByText('收起规划详情')).not.toBeInTheDocument();
  });

  it('行为11 [Bug #55]：右侧栏隐藏全局日常记录文件，仅展开专属课程列表并支持切换，上课锁定态与草稿态禁止展开切换', () => {
    const onSelectCourse = vi.fn();
    const courses = [
      { id: 'default', name: '全局日常记录文件（通用）', is_default: true },
      { id: 'navier_stokes', name: 'Navier-Stokes方程', is_default: false },
      { id: 'ditiansui_bazi', name: '系统研读《滴天髓》原典并结合名家批注解析入门', is_default: false },
    ];

    const { rerender, container } = render(
      <StatusPanel
        {...defaultProps}
        courses={courses}
        selectedCourseId="ditiansui_bazi"
        activeCourseId="default"
        isInLesson={false}
        onSelectCourse={onSelectCourse}
      />
    );

    // 默认收起列表，不展示“全局日常记录文件（通用）”
    expect(screen.queryByRole('listbox', { name: '选择学习课题' })).not.toBeInTheDocument();
    expect(screen.queryByText('全局日常记录文件（通用）')).not.toBeInTheDocument();
    const cardTrigger = screen.getByRole('button', { name: '点击展开或收起学习课题列表' });
    expect(cardTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('系统研读《滴天髓》原典并结合名家批注解析入门')).toBeInTheDocument();

    // 点击卡片展开同风格课程列表：只显示专属课程，不包含 default，并支持切换
    fireEvent.click(cardTrigger);
    expect(cardTrigger).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox', { name: '选择学习课题' });
    expect(listbox).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '全局日常记录文件（通用）' })).not.toBeInTheDocument();

    const navierOpt = screen.getByRole('option', { name: 'Navier-Stokes方程' });
    expect(screen.getByRole('option', { name: '系统研读《滴天髓》原典并结合名家批注解析入门' })).toBeInTheDocument();
    fireEvent.click(navierOpt);
    expect(onSelectCourse).toHaveBeenCalledWith('navier_stokes');
    expect(screen.queryByRole('listbox', { name: '选择学习课题' })).not.toBeInTheDocument();

    // 仅存在 default 日常卡片且无专属课题时，卡片不出现切换列表
    rerender(
      <StatusPanel
        {...defaultProps}
        courses={[{ id: 'default', name: '全局日常记录文件（通用）', is_default: true }]}
        selectedCourseId="default"
        activeCourseId="default"
        isInLesson={false}
        onSelectCourse={onSelectCourse}
      />
    );
    expect(screen.queryByRole('button', { name: '点击展开或收起学习课题列表' })).not.toBeInTheDocument();
    expect(screen.queryByText('全局日常记录文件（通用）')).not.toBeInTheDocument();

    // 验证零 Emoji
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);

    // 进入上课锁定态 -> 展示锁定徽章，不再允许展开切换
    rerender(
      <StatusPanel
        {...defaultProps}
        courses={courses}
        selectedCourseId="ditiansui_bazi"
        activeCourseId="ditiansui_bazi"
        isInLesson={true}
        onSelectCourse={onSelectCourse}
      />
    );
    expect(screen.getByText('上课锁定中')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '点击展开或收起学习课题列表' })).not.toBeInTheDocument();

    // 目标拟定草稿态 -> 同样禁止展开切换
    rerender(
      <StatusPanel
        {...defaultProps}
        courses={courses}
        selectedCourseId="ditiansui_bazi"
        activeCourseId="default"
        isInLesson={false}
        mission={{ current_mission: '拟定新目标', is_drafting: true }}
        onSelectCourse={onSelectCourse}
      />
    );
    expect(screen.getByText('目标拟定中 · 锁定')).toBeInTheDocument();
    expect(screen.getByText(/当前正在拟定学习计划/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '点击展开或收起学习课题列表' })).not.toBeInTheDocument();
  });

  it('行为12：渲染灰/蓝/绿三态课程大纲时间线、超4条自动折叠与空状态 /plan 引导（零 Emoji）', () => {
    const onRunSlashCommand = vi.fn();
    const fiveLessons = [
      { id: 1, lesson_no: 1, phase: '第一阶段', topic: '阴阳五行基础', status: 'completed' },
      { id: 2, lesson_no: 2, phase: '第一阶段', topic: '十天干生克', status: 'completed' },
      { id: 3, lesson_no: 3, phase: '第二阶段', topic: '月令提纲强弱', status: 'active' },
      { id: 4, lesson_no: 4, phase: '第二阶段', topic: '格局用神取舍', status: 'pending' },
      { id: 5, lesson_no: 5, phase: '第三阶段', topic: '岁运冲合实战', status: 'pending' },
    ];

    const { container, rerender } = render(
      <StatusPanel
        {...defaultProps}
        courses={[
          { id: 'default', name: '全局日常记录文件（通用）', is_default: true },
          { id: 'ditiansui_bazi', name: '系统研读《滴天髓》', is_default: false },
        ]}
        selectedCourseId="ditiansui_bazi"
        isInLesson={true}
        activeCourseId="ditiansui_bazi"
        courseProgress={fiveLessons}
        onRunSlashCommand={onRunSlashCommand}
      />
    );

    // 进度汇总与三态圆点
    expect(screen.getByText('2/5 已完成')).toBeInTheDocument();
    expect(container.querySelectorAll('.progress-dot.completed')).toHaveLength(1); // 第2课落在窗口内
    expect(container.querySelectorAll('.progress-dot.active')).toHaveLength(1);
    expect(container.querySelectorAll('.progress-dot.pending')).toHaveLength(2);
    expect(screen.getByText(/课时 3 · 月令提纲强弱/)).toBeInTheDocument();
    expect(screen.queryByText(/课时 1 · 阴阳五行基础/)).not.toBeInTheDocument();

    // 展开全部 5 条
    fireEvent.click(screen.getByText('展开全部 5 节课时'));
    expect(screen.getByText(/课时 1 · 阴阳五行基础/)).toBeInTheDocument();
    expect(container.querySelectorAll('.progress-dot.completed')).toHaveLength(2);

    // 点击 /plan 调整图标按钮
    fireEvent.click(screen.getByRole('button', { name: '/plan 调整' }));
    expect(onRunSlashCommand).toHaveBeenCalledWith('/plan');

    // 零 Emoji 验证
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);

    // 空大纲态显示一键 /plan 引导
    rerender(
      <StatusPanel
        {...defaultProps}
        selectedCourseId="ditiansui_bazi"
        isInLesson={true}
        activeCourseId="ditiansui_bazi"
        courseProgress={[]}
        onRunSlashCommand={onRunSlashCommand}
      />
    );
    const emptyPlanBtn = screen.getByText('一键用 /plan 拆解大纲');
    expect(emptyPlanBtn).toBeInTheDocument();
    fireEvent.click(emptyPlanBtn);
    expect(onRunSlashCommand).toHaveBeenCalledTimes(2);
  });

  it('行为13：支持点击大纲课时直接切换上课，无冗余下一讲按钮且保持零 Emoji', () => {
    const onRunSlashCommand = vi.fn();
    const onSelectLesson = vi.fn();
    const lessons = [
      { id: 101, lesson_no: 1, phase: '第一阶段', topic: '版本源流导览', status: 'active' },
      { id: 102, lesson_no: 2, phase: '第一阶段', topic: '天干通神论', status: 'pending' },
      { id: 103, lesson_no: 3, phase: '第二阶段', topic: '地支精微论', status: 'completed' },
    ];

    const { container } = render(
      <StatusPanel
        {...defaultProps}
        selectedCourseId="ditiansui_bazi"
        isInLesson={true}
        activeCourseId="ditiansui_bazi"
        courseProgress={lessons}
        onSelectLesson={onSelectLesson}
        onRunSlashCommand={onRunSlashCommand}
      />
    );

    // Header keeps only /plan 调整 without a redundant 下一讲 button
    expect(screen.queryByRole('button', { name: '下一讲' })).not.toBeInTheDocument();

    // Clicking a pending/completed lesson calls onSelectLesson with that row
    fireEvent.click(screen.getByText(/课时 2 · 天干通神论/));
    expect(onSelectLesson).toHaveBeenCalledTimes(1);
    expect(onSelectLesson).toHaveBeenCalledWith(lessons[1]);

    // Clicking the already active lesson while in class does not trigger duplicate switch
    fireEvent.click(screen.getByText(/课时 1 · 版本源流导览/));
    expect(onSelectLesson).toHaveBeenCalledTimes(1);

    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('行为14 [ISSUE-73]：无作业时不占位；有待办作业时展示零 Emoji 作业卡片、滞留预警并支持点击打开与取消', () => {
    const onOpenAssignment = vi.fn();
    const onCancelAssignment = vi.fn();

    // 1. No assignments -> card omitted completely
    const { container, rerender } = render(
      <StatusPanel
        {...defaultProps}
        assignments={[]}
        assignmentBacklogBlocked={false}
        onOpenAssignment={onOpenAssignment}
        onCancelAssignment={onCancelAssignment}
      />
    );
    expect(container.querySelector('.course-assignments-card')).not.toBeInTheDocument();

    // 2. With 3 pending assignments (backlog blocked) -> renders card, warning, click & cancel
    const hwList = [
      { id: 11, lesson_no: 1, title: '分页器实现', status: 'revision_needed', entry_file: 'Sandbox/lesson_01/paginator.py' },
      { id: 12, lesson_no: 2, title: '命理案例推演', status: 'assigned', entry_file: 'Sandbox/lesson_02/case.md' },
      { id: 13, lesson_no: 2, title: '概念对比表', status: 'submitted', entry_file: 'Sandbox/lesson_02/table.md' },
    ];
    rerender(
      <StatusPanel
        {...defaultProps}
        assignments={hwList}
        assignmentBacklogBlocked={true}
        onOpenAssignment={onOpenAssignment}
        onCancelAssignment={onCancelAssignment}
      />
    );

    const hwCard = container.querySelector('.course-assignments-card');
    expect(hwCard).toBeInTheDocument();
    expect(hwCard.textContent).toContain('分页器实现');
    expect(hwCard.textContent).toContain('待修改');
    expect(hwCard.textContent).toContain('滞留过多');
    expect(/\p{Extended_Pictographic}/u.test(hwCard.textContent)).toBe(false);

    fireEvent.click(screen.getByText(/分页器实现/));
    expect(onOpenAssignment).toHaveBeenCalledWith(hwList[0]);

    const cancelBtns = screen.getAllByRole('button', { name: '取消' });
    fireEvent.click(cancelBtns[1]);
    expect(onCancelAssignment).toHaveBeenCalledWith(hwList[1]);
  });

  it('行为15 [ISSUE-101]：记忆中枢展开单条日记后支持重压缩新旧对照预览、采纳替换与原地手工编辑', async () => {
    const onMemoryUpdated = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/memory/42/recompact/preview')) {
        return {
          ok: true,
          json: async () => ({
            status: 'success',
            id: 42,
            level: 1,
            original_summary: '【详细纪要】：旧版摘要内容。',
            candidate_summary: '【详细纪要】：新版精炼摘要内容。',
            source_count: 5,
            lineage_mode: 'exact',
          }),
        };
      }
      if (urlStr.includes('/api/chat/memory/42') && opts?.method === 'PUT') {
        return {
          ok: true,
          json: async () => ({ status: 'success', id: 42, summary: JSON.parse(opts.body).summary }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    try {
      render(
        <StatusPanel
          {...defaultProps}
          viewMode="memory"
          onMemoryUpdated={onMemoryUpdated}
          memoryStatus={{
            uncompacted_count: 3,
            threshold: 10,
            total_diaries: 1,
            recent_diaries: [
              { id: 42, level: 1, timestamp: '2026-12-25 21:00:00', summary: '【详细纪要】：旧版摘要内容。' },
            ],
          }}
        />
      );

      expect(screen.queryByRole('button', { name: '重新压缩此条日记' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByText(/旧版摘要内容/));
      const recompactBtn = screen.getByRole('button', { name: '重新压缩此条日记' });
      expect(recompactBtn).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '编辑此条日记' })).toBeInTheDocument();

      fireEvent.click(recompactBtn);
      const input = screen.getByPlaceholderText(/可选：补充整理侧重点/);
      fireEvent.change(input, { target: { value: '保留核心知识点' } });
      fireEvent.click(screen.getByRole('button', { name: '生成' }));

      expect(await screen.findByText(/新版精炼摘要内容/)).toBeInTheDocument();
      expect(screen.getByText('溯源 5 条')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: '原版' }));
      expect(screen.getByText(/旧版摘要内容/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('tab', { name: '新生成' }));
      expect(screen.getByText(/新版精炼摘要内容/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '采纳替换' }));
      await vi.waitFor(() => {
        expect(onMemoryUpdated).toHaveBeenCalledTimes(1);
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

});
