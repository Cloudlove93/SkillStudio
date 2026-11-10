// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GuidedCreationSessionDetail } from '@educlaw/shared';
import { SkillGenerationHistoryPanel } from './SkillGenerationHistoryPanel';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const base: GuidedCreationSessionDetail = {
  id: 'history-1',
  display_name: '函数分层作业',
  deleted_at: null,
  status: 'completed',
  model: null,
  creation_source: 'structured',
  documents: [],
  structured_fields: {
    name: '函数分层作业',
    audience: '初二教师',
    scenario: '课后作业设计',
    task: '生成分层练习',
    input: '教材与学情',
    output: '三层作业',
    boundaries: '不自动评分',
  },
  draft: {},
  field_states: {} as GuidedCreationSessionDetail['field_states'],
  flow_version: 3,
  confirmed_stages: [],
  next_stage: null,
  completed_steps: [],
  current_step: null,
  confirmation: null,
  revision_no: 3,
  package_id: '7',
  skill_id: '11',
  skill_version_id: '12',
  error: null,
  created_at: '2026-11-10T00:00:00Z',
  updated_at: '2026-11-10T00:00:00Z',
  completed_at: '2026-11-10T00:00:00Z',
  messages: [
    {
      id: 'm1',
      session_id: 'history-1',
      message_no: 1,
      client_message_id: null,
      role: 'user',
      content: '结构视图初始内容',
      metadata: {},
      created_at: '2026-11-10T00:00:00Z',
    },
    {
      id: 'm2',
      session_id: 'history-1',
      message_no: 2,
      client_message_id: null,
      role: 'assistant',
      content: '请确认这个教学方案。',
      metadata: {},
      created_at: '2026-11-10T00:00:00Z',
    },
  ],
};

describe('SkillGenerationHistoryPanel', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('shows structured fields above the remaining conversation', async () => {
    await act(async () =>
      root.render(<SkillGenerationHistoryPanel session={base} />),
    );
    expect(container.textContent).toContain('已填写的结构视图');
    expect(container.textContent).toContain('初二教师');
    expect(container.textContent).toContain('请确认这个教学方案。');
    expect(container.textContent).not.toContain('结构视图初始内容');
  });

  it('shows document requirements and expandable document content', async () => {
    const session: GuidedCreationSessionDetail = {
      ...base,
      creation_source: 'document',
      structured_fields: undefined,
      generation_instruction: '面向初中教师，输出可执行步骤',
      documents: [{ name: '教学设计.md', content: '# 分层教学' }],
      messages: [],
    };
    await act(async () =>
      root.render(<SkillGenerationHistoryPanel session={session} />),
    );
    expect(container.textContent).toContain('面向初中教师，输出可执行步骤');
    const details = container.querySelector('details') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    await act(async () =>
      details
        .querySelector('summary')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    );
    expect(container.textContent).toContain('# 分层教学');
  });
});
