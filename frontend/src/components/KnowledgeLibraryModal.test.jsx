import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import KnowledgeLibraryModal from './KnowledgeLibraryModal';

// Mock Prism SyntaxHighlighter to avoid canvas/DOM issues in JSDOM
vi.mock('react-syntax-highlighter', () => ({
  Prism: ({ children }) => <pre data-testid="code-block">{children}</pre>
}));
vi.mock('react-syntax-highlighter/dist/esm/styles/prism', () => ({
  vscDarkPlus: {},
  prism: {},
}));

describe('KnowledgeLibraryModal Component (TDD - Zero Emoji & Course Isolation)', () => {
  const mockCourses = [
    { id: 'default', name: '全局日常记录文件（通用）', is_default: true },
    { id: 'navier-stokes', name: 'Navier-Stokes 方程爆破课题', is_default: false }
  ];

  const mockDefaultTree = [
    {
      category: 'Lessons',
      files: [
        { name: '0001-React基础', path: 'Lessons/0001-React基础.md' },
        { name: '0002-Hooks进阶', path: 'Lessons/0002-Hooks进阶.md' }
      ]
    },
    {
      category: 'Sandbox',
      files: [
        { name: 'exercise_01', path: 'Sandbox/exercise_01.md' }
      ]
    },
    {
      category: 'References',
      files: []
    }
  ];

  const mockNavierTree = [
    {
      category: 'Lessons',
      files: [
        { name: '0001-Navier-Stokes推导', path: 'Lessons/0001-Navier-Stokes推导.md' }
      ]
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/materials/courses/create')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            status: 'success',
            course: { id: 'quantum', name: '量子计算课题' }
          })
        });
      }
      if (urlStr.includes('/api/chat/materials/courses')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ courses: mockCourses })
        });
      }
      if (urlStr.includes('/api/chat/materials/tree')) {
        if (urlStr.includes('course_id=navier-stokes')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ knowledge_tree: mockNavierTree, course_id: 'navier-stokes' })
          });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ knowledge_tree: mockDefaultTree, course_id: 'default' })
        });
      }
      if (urlStr.includes('/api/chat/materials/content')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            content: '# React 基础微课\n\n这是 React 基础内容。包含数学公式 $E = mc^2$ 以及代码：\n\n```js\nconsole.log("hello");\n```\n',
            path: 'Lessons/0001-React基础.md'
          })
        });
      }
      if (urlStr.includes('/api/chat/materials/save')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            status: 'success',
            message: 'Material saved and RAG sync initiated'
          })
        });
      }
      return Promise.reject(new Error(`Unhandled URL: ${urlStr}`));
    });
  });

  it('1. Does not render when isOpen is false', () => {
    const { container } = render(
      <KnowledgeLibraryModal isOpen={false} onClose={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('2. Renders studio header, course selector, and close button when isOpen is true', async () => {
    const handleClose = vi.fn();
    const { container } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={handleClose} />
    );

    expect(screen.getByText('知识与微课档案库')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: '切换课程课题' })).toBeInTheDocument();
    });

    // Verify Zero Emoji in rendered content
    const hasEmoji = /\p{Extended_Pictographic}/u.test(container.textContent);
    expect(hasEmoji).toBe(false);

    // Click close button
    const closeBtn = screen.getByRole('button', { name: '关闭' });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('3. Fetches and displays courses and knowledge tree files', async () => {
    render(<KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
      expect(screen.getByText('0002-Hooks进阶')).toBeInTheDocument();
      expect(screen.getByText('exercise_01')).toBeInTheDocument();
    });

    // Check category group labels
    expect(screen.getByText('(理论课时)')).toBeInTheDocument();
    expect(screen.getByText('(互动沙盒)')).toBeInTheDocument();
  });

  it('4. Real-time file filtering via search input', async () => {
    render(<KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('搜索课程微课与文档...');
    fireEvent.change(searchInput, { target: { value: 'Hooks' } });

    expect(screen.getByText('0002-Hooks进阶')).toBeInTheDocument();
    expect(screen.queryByText('0001-React基础')).not.toBeInTheDocument();
  });

  it('5. Switches course project and fetches isolated course directory tree', async () => {
    render(<KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    const courseSelect = screen.getByRole('combobox', { name: '切换课程课题' });
    fireEvent.click(courseSelect);
    fireEvent.click(screen.getByRole('option', { name: /Navier-Stokes/i }));

    await waitFor(() => {
      expect(screen.getByText('0001-Navier-Stokes推导')).toBeInTheDocument();
    });

    expect(screen.queryByText('0001-React基础')).not.toBeInTheDocument();
  });

  it('6. Selects file, displays preview, and toggles to edit mode for saving with RAG sync', async () => {
    const handleSaved = vi.fn();
    render(
      <KnowledgeLibraryModal
        isOpen={true}
        onClose={vi.fn()}
        onFileSaved={handleSaved}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    // Click file item
    fireEvent.click(screen.getByText('0001-React基础'));

    // Wait for content preview
    await waitFor(() => {
      expect(screen.getByText('React 基础微课')).toBeInTheDocument();
    });

    // Switch to edit mode
    const editBtn = screen.getByRole('button', { name: /编辑/ });
    fireEvent.click(editBtn);

    const textarea = screen.getByPlaceholderText(/在此键入 Markdown 文档内容/);
    expect(textarea).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: '# Updated Content\nNew line' } });

    // Save button
    const saveBtn = screen.getByRole('button', { name: /保存并同步 RAG/ });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText(/保存成功，RAG 向量索引后台同步已触发/)).toBeInTheDocument();
    });

    expect(handleSaved).toHaveBeenCalledWith('Lessons/0001-React基础.md', '# Updated Content\nNew line', 'default');
  });

  it('7. Enforces drafting safety lock when isDrafting is true', async () => {
    const { container } = render(
      <KnowledgeLibraryModal
        isOpen={true}
        onClose={vi.fn()}
        isDrafting={true}
      />
    );

    // Lock badge in header
    expect(screen.getByText('目标拟定期 · 只读锁定')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('0001-React基础'));

    await waitFor(() => {
      expect(screen.getByText(/当前课程正处于目标拟定期，档案库处于只读防漂移锁定状态/)).toBeInTheDocument();
    });

    // Edit button is disabled
    const editBtn = screen.getByRole('button', { name: /编辑/ });
    expect(editBtn).toBeDisabled();

    // Verify Zero Emoji remains strictly enforced even with lock
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('8. Mobile responsive drill-down: switches between tree and workbench with back button', async () => {
    const { container } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    const modalBody = container.querySelector('.kl-modal-body');
    expect(modalBody).toHaveClass('mobile-view-tree');

    // Click file item -> transitions to workbench
    fireEvent.click(screen.getByText('0001-React基础'));

    await waitFor(() => {
      expect(modalBody).toHaveClass('mobile-view-workbench');
    });

    // Check back button exists
    const backBtn = screen.getByRole('button', { name: '返回目录大纲' });
    expect(backBtn).toBeInTheDocument();

    // Click back button -> transitions back to tree
    fireEvent.click(backBtn);
    expect(modalBody).toHaveClass('mobile-view-tree');
  });

  it('9. Desktop floating border handle: toggles sidebar collapse and expand', async () => {
    const { container } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    const sidebar = container.querySelector('.kl-sidebar');
    const handleBtn = screen.getByRole('button', { name: '收起课程目录' });
    expect(sidebar).not.toHaveClass('collapsed');
    expect(handleBtn).not.toHaveClass('collapsed');

    // Click collapse
    fireEvent.click(handleBtn);
    expect(sidebar).toHaveClass('collapsed');
    expect(handleBtn).toHaveClass('collapsed');
    expect(handleBtn).toHaveAttribute('aria-label', '展开课程目录');

    // Click expand
    fireEvent.click(handleBtn);
    expect(sidebar).not.toHaveClass('collapsed');
    expect(handleBtn).not.toHaveClass('collapsed');
  });

  it('10. Syncs to initialCourseId when reopened and strips redundant suffix for 1-to-1 course names', async () => {
    const handleCourseCreated = vi.fn();
    const { rerender } = render(
      <KnowledgeLibraryModal
        isOpen={false}
        onClose={vi.fn()}
        initialCourseId="default"
        onCourseCreated={handleCourseCreated}
      />
    );

    rerender(
      <KnowledgeLibraryModal
        isOpen={true}
        onClose={vi.fn()}
        initialCourseId="navier-stokes"
        onCourseCreated={handleCourseCreated}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('0001-Navier-Stokes推导')).toBeInTheDocument();
    });

    const courseSelect = screen.getByRole('combobox', { name: '切换课程课题' });
    expect(courseSelect).toHaveTextContent(/Navier-Stokes/i);
    fireEvent.click(courseSelect);
    expect(screen.getByRole('option', { name: '全局日常记录文件（通用）' })).toBeInTheDocument();
    fireEvent.click(courseSelect);

    // Create a new course inside modal triggers onCourseCreated sync callback
    fireEvent.click(screen.getByRole('button', { name: /新建课题/ }));
    fireEvent.change(screen.getByPlaceholderText(/navier-stokes 或 quantum-computing/i), { target: { value: 'quantum' } });
    fireEvent.change(screen.getByPlaceholderText(/Navier-Stokes 有限时间爆破课题/i), { target: { value: '量子计算课题' } });
    fireEvent.click(screen.getByRole('button', { name: '创建课程空间' }));

    await waitFor(() => {
      expect(handleCourseCreated).toHaveBeenCalledWith({ id: 'quantum', name: '量子计算课题' });
    });
  });

  it('11. Renders Settings/glossary.json without appending .md in breadcrumb and highlights JSON preview', async () => {
    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/materials/tree')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            course_id: 'default',
            knowledge_tree: [
              ...mockDefaultTree,
              {
                category: 'Settings',
                files: [
                  { name: 'glossary.json', path: 'Settings/glossary.json' },
                  { name: 'user_mission', path: 'Settings/user_mission.md' }
                ]
              }
            ]
          })
        });
      }
      if (urlStr.includes('/api/chat/materials/content') && urlStr.includes('glossary.json')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            content: '{\n  "三元": { "definition": "天元地元人元", "scope": "global" }\n}'
          })
        });
      }
      return baseFetch(url, options);
    });

    const { container } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('glossary.json')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('glossary.json'));

    await waitFor(() => {
      const bcFile = container.querySelector('.kl-bc-file');
      expect(bcFile).toHaveTextContent('glossary.json');
      expect(bcFile.textContent).not.toContain('.json.md');
    });

    expect(screen.getByTestId('code-block')).toHaveTextContent('"三元"');
    fireEvent.click(screen.getByRole('button', { name: /编辑/ }));
    expect(screen.getByRole('button', { name: /保存并同步配置/ })).toBeInTheDocument();
  });

  it('12. Opens LDR spaced-repetition panel, lists records, and supports one-click dismiss & restore with zero emoji', async () => {
    let ldrState = [
      {
        id: 7,
        course_id: 'default',
        lesson_no: 2,
        topic: '十神体系',
        misconception: '把正官和七杀阴阳搞反',
        correction: '异性相克为正官，同性相克为七杀',
        review_stage: 2,
        max_stage: 5,
        next_review_at: '2026-12-17 10:00:00',
        status: 'active'
      },
      {
        id: 8,
        course_id: 'default',
        lesson_no: 1,
        topic: '干支基础',
        misconception: '辰戌误当六合',
        correction: '辰戌为六冲',
        review_stage: 5,
        max_stage: 5,
        next_review_at: null,
        status: 'graduated'
      }
    ];

    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/course/ldrs/7/dismiss')) {
        ldrState = ldrState.map(r => r.id === 7 ? { ...r, status: 'dismissed', next_review_at: null } : r);
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'success', ldr: ldrState[0] })
        });
      }
      if (urlStr.includes('/api/chat/course/ldrs/7/restore')) {
        ldrState = ldrState.map(r => r.id === 7 ? { ...r, status: 'active', next_review_at: '2026-12-18 10:00:00' } : r);
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'success', ldr: ldrState[0] })
        });
      }
      if (urlStr.includes('/api/chat/course/ldrs')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ course_id: 'default', ldrs: ldrState })
        });
      }
      return baseFetch(url, options);
    });

    const { container } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /易错点复习追踪/ })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /易错点复习追踪/ }));

    await waitFor(() => {
      expect(screen.getByText('把正官和七杀阴阳搞反')).toBeInTheDocument();
      expect(screen.getByText('2/5')).toBeInTheDocument();
      expect(container.querySelector('.kl-ldr-status-pill.status-graduated')).toHaveTextContent('已毕业');
    });

    // Click dismiss
    fireEvent.click(screen.getByRole('button', { name: '取消误判' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '恢复复习' })).toBeInTheDocument();
    });

    // Click restore
    fireEvent.click(screen.getByRole('button', { name: '恢复复习' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '取消误判' })).toBeInTheDocument();
    });

    // Zero Emoji enforcement
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('13. Opens directly into homework file edit mode and submits via save-and-submit button (ISSUE-73)', async () => {
    const onSubmitAssignment = vi.fn();
    const onClose = vi.fn();
    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/materials/content') && urlStr.includes('paginator.py')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ content: '# initial starter\n' })
        });
      }
      if (urlStr.includes('/api/chat/materials/save')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'success' })
        });
      }
      if (urlStr.includes('/api/chat/course/assignments/42/submit')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            status: 'success',
            assignment: { id: 42, status: 'submitted', title: '分页器实现', entry_file: 'Sandbox/lesson_01/paginator.py' },
            submit_command: '/submit [assignment_id=42] Sandbox/lesson_01/paginator.py'
          })
        });
      }
      return baseFetch(url, options);
    });

    const { container } = render(
      <KnowledgeLibraryModal
        isOpen={true}
        onClose={onClose}
        initialCourseId="default"
        initialFilePath="Sandbox/lesson_01/paginator.py"
        initialMode="edit"
        activeAssignment={{
          id: 42,
          lesson_no: 1,
          title: '分页器实现',
          requirements: '支持边界裁剪',
          entry_file: 'Sandbox/lesson_01/paginator.py',
          status: 'assigned'
        }}
        onSubmitAssignment={onSubmitAssignment}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/分页器实现/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /保存并提交批改/ })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /保存并提交批改/ }));

    await waitFor(() => {
      expect(onSubmitAssignment).toHaveBeenCalledWith('/submit [assignment_id=42] Sandbox/lesson_01/paginator.py');
    });
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('14. Opens Curator (白提子) workbench, streams multi-turn thinking & tool cards, runs custom instruction, stops/views diff/rolls back with zero emoji (ISSUE-74 & Bug #69)', async () => {
    const encoder = new TextEncoder();
    let runsState = [];
    const streamPayloads = [];
    let stopCalled = false;
    const baseFetch = global.fetch;

    const makeSseResponse = (events) => {
      const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
      return Promise.resolve({
        ok: true,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(payload));
            controller.close();
          },
        }),
      });
    };

    global.fetch = vi.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/curator/run/stream')) {
        const body = JSON.parse(options?.body || '{}');
        streamPayloads.push(body);
        if (body.mode === 'organize') {
          const newRun = {
            id: 101,
            course_id: 'default',
            action: 'organize',
            summary: '已合并2份冗余教案并重刷向量',
            git_commit_before: 'aaaa1111',
            git_commit_after: 'bbbb2222',
            affected_files: ['References/unified.md'],
            rag_reindexed: 1,
            status: 'completed',
            created_at: '2026-12-10 02:30:00'
          };
          runsState = [newRun, ...runsState];
          return makeSseResponse([
            { type: 'run_start', run_token: 'cur_test_1', course_id: 'default', mode: 'organize' },
            { type: 'thinking', text: '先扫描当前课题文件，发现两份重复教案。' },
            { type: 'tool_start', step: 1, tool_name: 'list_course_files', arguments: {} },
            { type: 'tool_output', step: 1, tool_name: 'list_course_files', ok: true, summary: '扫描完成：共 4 个文件', output: 'References/a.md\nReferences/b.md' },
            { type: 'tool_end', step: 1, tool_name: 'list_course_files', ok: true },
            { type: 'tool_start', step: 2, tool_name: 'write_reference_file', arguments: { path: 'References/unified.md' } },
            { type: 'tool_output', step: 2, tool_name: 'write_reference_file', ok: true, summary: '新建教案 References/unified.md', output: 'Saved.' },
            { type: 'tool_end', step: 2, tool_name: 'write_reference_file', ok: true },
            { type: 'text', text: '已完成合并与去重，共生成 1 份精炼教案。' },
            { type: 'run_done', run: newRun, error: null },
          ]);
        }
        const customRun = {
          id: 102,
          course_id: 'default',
          action: 'custom',
          summary: '已调整为每天学习 30 分钟',
          git_commit_before: 'bbbb2222',
          git_commit_after: 'cccc3333',
          affected_files: ['Settings/user_mission.md'],
          rag_reindexed: 0,
          status: 'completed',
          created_at: '2026-12-10 02:31:00'
        };
        runsState = [customRun, ...runsState];
        return makeSseResponse([
          { type: 'run_start', run_token: 'cur_test_2', course_id: 'default', mode: 'custom' },
          { type: 'tool_start', step: 1, tool_name: 'update_course_settings', arguments: { time_budget: '每天 30 分钟' } },
          { type: 'tool_output', step: 1, tool_name: 'update_course_settings', ok: true, summary: '已更新 Settings/user_mission.md', output: 'Updated.' },
          { type: 'tool_end', step: 1, tool_name: 'update_course_settings', ok: true },
          { type: 'text', text: '已按要求更新每日时间预算。' },
          { type: 'run_done', run: customRun, error: null },
        ]);
      }
      if (urlStr.includes('/api/curator/stop')) {
        stopCalled = true;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'success', stopped: true }) });
      }
      if (urlStr.includes('/api/curator/runs/101/diff')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ run: runsState.find(r => r.id === 101), diff: '+ # 合并后的教案' })
        });
      }
      if (urlStr.includes('/api/curator/rollback')) {
        const rbRun = {
          id: 103,
          course_id: 'default',
          action: 'rollback',
          summary: '已线性回滚工作日志 #101',
          git_commit_before: 'cccc3333',
          git_commit_after: 'dddd4444',
          affected_files: ['References/unified.md'],
          rag_reindexed: 1,
          status: 'completed',
          created_at: '2026-12-10 02:32:00'
        };
        runsState = [rbRun, ...runsState];
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'success', run: rbRun })
        });
      }
      if (urlStr.includes('/api/curator/runs')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ course_id: 'default', runs: runsState })
        });
      }
      return baseFetch(url, options);
    });

    const { container } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /教务整理（白提子）/ })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /教务整理（白提子）/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /一键整理教案与术语/ })).toBeInTheDocument();
    });

    // 1. Trigger streaming organize -> consecutive tool calls fold into one collapsible batch group
    fireEvent.click(screen.getByRole('button', { name: /一键整理教案与术语/ }));
    await waitFor(() => {
      expect(container.querySelector('.kl-curator-tool-group')).toBeInTheDocument();
      expect(screen.getByText(/批量执行 2 项工具/)).toBeInTheDocument();
      expect(screen.getByText(/已完成合并与去重/)).toBeInTheDocument();
      expect(screen.getAllByText('已合并2份冗余教案并重刷向量').length).toBeGreaterThanOrEqual(1);
    });
    expect(container.querySelector('.kl-curator-trace-panel')).toBeInTheDocument();

    // Expand folded tool batch to inspect individual tool items
    fireEvent.click(container.querySelector('.kl-curator-tool-group-header'));
    expect(screen.getByText('扫描完成：共 4 个文件')).toBeInTheDocument();
    expect(screen.getByText('新建教案 References/unified.md')).toBeInTheDocument();

    // Expand thinking block to inspect streamed thought
    fireEvent.click(screen.getByText('思考过程'));
    expect(screen.getByText(/先扫描当前课题文件/)).toBeInTheDocument();

    // 2. Submit general natural-language instruction via stream (single tool stays ungrouped)
    fireEvent.change(screen.getByPlaceholderText(/告诉白提子你想整理的事项/), {
      target: { value: '每天改学 30 分钟' }
    });
    fireEvent.click(screen.getByRole('button', { name: '执行教务指令' }));
    await waitFor(() => {
      expect(container.querySelector('.kl-curator-tool-group')).not.toBeInTheDocument();
      expect(screen.getByText('已更新 Settings/user_mission.md')).toBeInTheDocument();
      expect(screen.getAllByText('已调整为每天学习 30 分钟').length).toBeGreaterThanOrEqual(1);
    });
    expect(streamPayloads).toHaveLength(2);
    expect(streamPayloads[1]).toMatchObject({ mode: 'custom', instruction: '每天改学 30 分钟' });

    // 3. View Diff on run #101
    const diffBtns = screen.getAllByRole('button', { name: '查看 Diff' });
    fireEvent.click(diffBtns[1]);
    await waitFor(() => {
      expect(screen.getByText(/\+ # 合并后的教案/)).toBeInTheDocument();
    });

    // 4. Rollback run #101
    const rbBtns = screen.getAllByRole('button', { name: '撤销回滚' });
    fireEvent.click(rbBtns[1]);
    await waitFor(() => {
      expect(screen.getAllByText('已线性回滚工作日志 #101').length).toBeGreaterThanOrEqual(1);
    });

    expect(stopCalled).toBe(false);
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('15. Shows pure-SVG hover delete on References/Sandbox/Lessons (hides on Settings/LDRs & drafting lock), supports inline confirm/cancel, deletes via API, and clears open preview', async () => {
    let dynamicTree = [
      { category: 'Lessons', files: [{ name: '01_intro', path: 'Lessons/01_intro.md' }] },
      { category: 'LDRs', files: [{ name: '001_mistake', path: 'LDRs/001_mistake.md' }] },
      { category: 'References', files: [{ name: '01_gpio_note', path: 'References/01_gpio_note.md' }] },
      { category: 'Sandbox', files: [{ name: 'lesson_01/draft.py', path: 'Sandbox/lesson_01/draft.py' }] },
      { category: 'Settings', files: [{ name: 'user_mission', path: 'Settings/user_mission.md' }] },
    ];
    const deleteCalls = [];
    const onFileSaved = vi.fn();

    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, options) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/chat/materials/tree')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ knowledge_tree: dynamicTree }),
        });
      }
      if (urlStr.includes('/api/chat/materials/content')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ content: '# GPIO Note Content' }),
        });
      }
      if (urlStr.includes('/api/chat/materials/delete')) {
        const body = JSON.parse(options?.body || '{}');
        deleteCalls.push(body);
        dynamicTree = dynamicTree.map((g) => ({
          ...g,
          files: g.files.filter((f) => f.path !== body.path),
        }));
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              status: 'success',
              path: body.path,
              course_id: body.course_id || 'default',
              removed_chunks: 2,
              git_commit: 'abc1234',
            }),
        });
      }
      return baseFetch(url, options);
    });

    const { container, rerender } = render(
      <KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} onFileSaved={onFileSaved} />
    );

    await waitFor(() => {
      expect(screen.getByText('01_gpio_note')).toBeInTheDocument();
      expect(screen.getByText('user_mission')).toBeInTheDocument();
      expect(screen.getByText('001_mistake')).toBeInTheDocument();
    });

    // Allowed categories have pure-SVG delete button; Settings/LDRs do not
    const refDelBtn = screen.getByRole('button', { name: '删除文档 01_gpio_note' });
    expect(refDelBtn.querySelector('svg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '删除文档 01_intro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '删除文档 lesson_01/draft.py' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '删除文档 user_mission' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '删除文档 001_mistake' })).not.toBeInTheDocument();

    // Clicking delete opens inline confirm/cancel without opening the file; cancel reverts cleanly
    fireEvent.click(refDelBtn);
    expect(screen.getByRole('button', { name: '确认' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '取消' })).toBeInTheDocument();
    expect(screen.queryByText('GPIO Note Content')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(deleteCalls).toHaveLength(0);
    expect(screen.queryByRole('button', { name: '确认' })).not.toBeInTheDocument();

    // Open References/01_gpio_note.md first, then delete and confirm
    fireEvent.click(screen.getByText('01_gpio_note'));
    await waitFor(() => {
      expect(screen.getByText('GPIO Note Content')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '删除文档 01_gpio_note' }));
    fireEvent.click(screen.getByRole('button', { name: '确认' }));

    await waitFor(() => {
      expect(deleteCalls).toEqual([{ path: 'References/01_gpio_note.md', course_id: 'default' }]);
    });
    await waitFor(() => {
      expect(screen.queryByText('01_gpio_note')).not.toBeInTheDocument();
      expect(screen.queryByText('GPIO Note Content')).not.toBeInTheDocument();
    });
    expect(onFileSaved).toHaveBeenCalled();

    // Drafting read-only lock hides all delete buttons
    rerender(<KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} isDrafting={true} />);
    await waitFor(() => {
      expect(container.querySelectorAll('.kl-file-delete-btn')).toHaveLength(0);
    });

    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('16. Switches Markdown document into interactive Markmap mindmap view (ISSUE-105)', async () => {
    const { container } = render(<KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('0001-React基础'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /导图/ })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /导图/ }));
    await waitFor(() => {
      expect(screen.getByRole('region', { name: '0001-React基础.md' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: '适应窗口' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导出 SVG' })).toBeInTheDocument();
    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });

  it('17. Refreshes file tree on manual refresh button click and on classroom:materials-updated event', async () => {
    render(<KnowledgeLibraryModal isOpen={true} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('0001-React基础')).toBeInTheDocument();
    });

    const initialTreeCalls = global.fetch.mock.calls.filter(([u]) => String(u).includes('/api/chat/materials/tree')).length;

    // Manual far-right refresh button
    fireEvent.click(screen.getByRole('button', { name: '刷新文件目录' }));
    await waitFor(() => {
      const afterManual = global.fetch.mock.calls.filter(([u]) => String(u).includes('/api/chat/materials/tree')).length;
      expect(afterManual).toBeGreaterThan(initialTreeCalls);
    });

    const beforeEvent = global.fetch.mock.calls.filter(([u]) => String(u).includes('/api/chat/materials/tree')).length;
    window.dispatchEvent(new CustomEvent('classroom:materials-updated'));
    await waitFor(() => {
      const afterEvent = global.fetch.mock.calls.filter(([u]) => String(u).includes('/api/chat/materials/tree')).length;
      expect(afterEvent).toBeGreaterThan(beforeEvent);
    });
  });
});
