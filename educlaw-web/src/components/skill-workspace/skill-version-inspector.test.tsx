// @vitest-environment jsdom

import type { SkillVersionDetail } from '@educlaw/shared';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillInspectorContent } from './SkillInspectorContent';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const versions: SkillVersionDetail[] = [
  {
    id: 'v5-id',
    skillId: 'skill-1',
    packageId: 'package-1',
    versionNumber: 5,
    createdInPackageVersionId: 'package-version-5',
    status: 'active',
    source: 'interactive',
    skill: {
      id: 'skill-1',
      name: '课堂反馈助手',
      dirName: 'classroom-feedback',
      description: '整理课堂反馈并形成后续行动建议。',
      skillMd: '# v5',
    },
    contentHash: 'hash-v5',
    note: '当前课堂版本',
    basedOnVersionId: 'v3-id',
    createdAt: '2026-11-08T08:00:00.000Z',
    discardedAt: null,
    discardedBy: null,
    discardReason: null,
    restoredAt: null,
    restoredBy: null,
  },
  {
    id: 'v3-id',
    skillId: 'skill-1',
    packageId: 'package-1',
    versionNumber: 3,
    createdInPackageVersionId: 'package-version-3',
    status: 'active',
    source: 'manual',
    skill: {
      id: 'skill-1',
      name: '课堂反馈助手',
      dirName: 'classroom-feedback',
      description: '整理课堂反馈并形成后续行动建议。',
      skillMd: '# v3',
    },
    contentHash: 'hash-v3',
    note: '历史校订版',
    basedOnVersionId: null,
    createdAt: '2026-11-03T08:00:00.000Z',
    discardedAt: null,
    discardedBy: null,
    discardReason: null,
    restoredAt: null,
    restoredBy: null,
  },
];

describe('Skill version inspector', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function render(inspectedVersionId: string | null) {
    await act(async () => {
      root.render(
        <SkillInspectorContent
          descriptor={{ owner: 'skill', view: 'summary', title: 'Skill 信息' }}
          session={null}
          activeView="versions"
          versions={versions}
          currentVersionId="v5-id"
          inspectedVersionId={inspectedVersionId}
          skill={{
            name: '课堂反馈助手',
            description: '整理课堂反馈并形成后续行动建议。',
            updatedAt: '2026-11-09T09:30:00.000Z',
          }}
          onOpenVersionManager={vi.fn()}
          token="token"
          answerOptimization={null}
          onAnswerOptimizationSaved={vi.fn()}
          onAnswerOptimizationRerun={vi.fn()}
        />,
      );
    });
  }

  it('shows real Skill metadata and the active version by default', async () => {
    await render(null);

    expect(container.textContent).toContain('课堂反馈助手');
    expect(container.textContent).toContain('整理课堂反馈并形成后续行动建议。');
    expect(container.textContent).toContain('当前使用版本');
    expect(container.textContent).toContain('v5');
    expect(container.textContent).toContain('2 个版本');
    expect(container.textContent).toContain('默认查看版本');
    expect(container.textContent).toContain('当前使用');
  });

  it('distinguishes a previewed historical version from the active version', async () => {
    await render('v3-id');

    expect(container.textContent).toContain('当前使用版本');
    expect(container.textContent).toContain('当前预览版本');
    expect(container.textContent).toContain('v3');
    expect(container.textContent).toContain('历史版本');
    expect(container.textContent).toContain('手动编辑');
    expect(container.textContent).toContain('历史校订版');
  });
});
