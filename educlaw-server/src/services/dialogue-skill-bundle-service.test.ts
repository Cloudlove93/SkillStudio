import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PackageSkill } from '@educlaw/shared';

const generateJson = vi.hoisted(() => vi.fn());
vi.mock('./llm-service.js', () => ({ generateJson }));
import { buildDialogueSkillBundle } from './dialogue-skill-bundle-service.js';
import {
  missingSkillBundleLinks,
  normalizeSkillBundle,
} from './skill-bundle.js';

const skill: PackageSkill = {
  id: 'feedback',
  dirName: 'feedback',
  name: '课堂反馈',
  description: '用于根据课堂证据提供反馈',
  skillMd: [
    '---',
    'name: feedback',
    'description: 用于根据课堂证据提供反馈',
    '---',
    '# 课堂反馈',
    '## When to use',
    '教师提供课堂观察，需要基于证据提出反馈时。',
    '## When not to use',
    '不用于对学生人格或心理状态作结论性判断。',
    '## Instructions',
    '保留教师提供的观察，不推测学生心理。',
    '## Workflow',
    '1. 收集课堂观察。\n2. 核对证据并给出下一步建议。',
    '## Output Format',
    '观察记录、证据、下一步建议和教师确认节点。',
    '## Examples',
    '用户给出课堂观察后，区分事实和推测，建议由教师确认。',
    '## Common Issues',
    '缺少证据时说明缺口；涉及学生重要判断时交给教师确认，不编造课堂表现。',
  ].join('\n'),
};

const content =
  '# 课堂观察记录\n\n记录学生在具体活动中的可观察行为，并与教师提供的课堂证据逐项核对。区分事实和推测；没有证据的结论不填写，保留给教师确认。\n';
type Request = { systemPrompt: string; userPrompt: string };
function plannedPath(request: Request) {
  return JSON.parse(
    request.userPrompt.split('本次文件：')[1]!.split('\n上次输出')[0]!,
  ) as { path: string };
}
function mockGeneration(
  plan: unknown,
  makeContent: (path: string) => string = () => content,
) {
  generateJson.mockImplementation(async (request: Request) => {
    if (request.systemPrompt.includes('先分析这个 Skill')) return plan;
    return { content: makeContent(plannedPath(request).path) };
  });
}

afterEach(() => {
  generateJson.mockReset();
  vi.restoreAllMocks();
});

describe('dialogue supporting files', () => {
  it('plans from confirmed requirements and all attachment excerpts, then builds usable files without changing Pi sections', async () => {
    const originalMarkdown = skill.skillMd;
    mockGeneration({
      files: [
        {
          path: 'references/observations.md',
          purpose: '从课堂观察材料提炼事实与判断的边界',
          dependsOn: [],
        },
        {
          path: 'assets/feedback-template.md',
          purpose: '教师填写观察、证据和下一步建议的模板',
          dependsOn: ['references/observations.md'],
        },
        {
          path: 'examples/classroom.md',
          purpose: '演示课堂反馈的输入、输出和缺少证据时的处理',
          dependsOn: [],
        },
        {
          path: 'tests/acceptance.md',
          purpose: '检查反馈是否遵循证据与教师确认规则',
          dependsOn: ['assets/feedback-template.md'],
        },
      ],
    });
    const preview = vi.fn();
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '只分析可观察行为，不评价学生人格。',
      documents: [
        { name: '观察.docx', content: '第一份材料的课堂观察。'.repeat(1000) },
        { name: '边界.md', content: '第二份材料：教师必须核对判断。' },
      ],
      onPreview: preview,
    });
    expect(bundle.files).toHaveLength(4);
    expect(bundle.warnings).toBeUndefined();
    expect(preview).toHaveBeenCalledTimes(4);
    const planRequest = generateJson.mock.calls[0]![0];
    expect(planRequest.userPrompt).toContain('第二份材料：教师必须核对判断');
    expect(planRequest.userPrompt).toContain('只分析可观察行为');
    expect(planRequest.userPrompt).toContain('"truncated":true');
    expect(
      generateJson.mock.calls.every(
        ([input]) =>
          input.hidePromptContentInLogs === true &&
          input.signal instanceof AbortSignal,
      ),
    ).toBe(true);
    const templateRequest = generateJson.mock.calls.find(([request]) =>
      request.userPrompt.includes(
        '本次文件：{"path":"assets/feedback-template.md"',
      ),
    )![0];
    expect(templateRequest.userPrompt).toContain(
      '已生成依赖的实际内容：[{"path":"references/observations.md"',
    );
    expect(skill.skillMd).toBe(originalMarkdown);
    expect(skill.skillMd.match(/^## .+$/gm)).toEqual([
      '## When to use', '## When not to use', '## Instructions',
      '## Workflow', '## Output Format', '## Examples', '## Common Issues',
    ]);
    expect(
      missingSkillBundleLinks(
        {
          path: 'docs/index.md',
          purpose: 'index',
          content: '[主文件](../SKILL.md)',
        },
        new Set(['SKILL.md']),
      ),
    ).toEqual([]);
  });

  it('can leave unnecessary directories empty for a trivial Skill', async () => {
    mockGeneration({ files: [] });
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '简单的课堂反馈。',
    });
    expect(bundle).toEqual({ formatVersion: 1, files: [] });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(skill.skillMd).not.toContain('## Supporting Files');
  });

  it('stops additional model requests after the bundle deadline and retains usable fallback files', async () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValue(180_001);
    mockGeneration({ files: [{ path: 'assets/custom-template.md', purpose: '课堂观察模板', dependsOn: [] }] });
    const bundle = await buildDialogueSkillBundle({ skill, instruction: '课堂反馈' });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(bundle.files.length).toBeGreaterThan(0);
    expect(bundle.files.some((file) => file.path === 'assets/custom-template.md')).toBe(false);
    expect(bundle.warnings?.length).toBeGreaterThan(0);
  });

  it('falls back to saved Skill rules on planning/provider failure instead of failing creation', async () => {
    generateJson.mockRejectedValue(new Error('provider unavailable'));
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: 'secret user dialogue must not be copied',
    });
    expect(bundle.files.map((file) => file.path)).toEqual([
      'assets/output-template.md',
      'examples/usage.md',
      'references/execution-guide.md',
      'tests/manual-acceptance.md',
    ]);
    expect(bundle.warnings?.length).toBeGreaterThan(0);
    expect(JSON.stringify(bundle)).not.toContain('provider unavailable');
    expect(JSON.stringify(bundle)).not.toContain('secret user dialogue');
    expect(bundle.files.every((file) => file.content.length > 40)).toBe(true);
  });

  it('rejects unsafe plans and does not generate files outside the Skill directory', async () => {
    mockGeneration({ files: [{ path: '../escape.py', purpose: 'escape' }] });
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '课堂反馈',
    });
    expect(bundle.files.some((file) => file.path.includes('..'))).toBe(false);
    expect(bundle.warnings?.[0]).toContain('规划未完成');
  });

  it('retries an invalid file once and drops dependants when it still fails', async () => {
    mockGeneration(
      {
        files: [
          { path: 'references/missing.md', purpose: '必要规则', dependsOn: [] },
          {
            path: 'assets/dependant.md',
            purpose: '依赖必要规则的模板',
            dependsOn: ['references/missing.md'],
          },
          {
            path: 'examples/independent.md',
            purpose: '独立使用示例',
            dependsOn: [],
          },
        ],
      },
      (path) => (path === 'references/missing.md' ? '# TODO' : content),
    );
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '课堂反馈',
    });
    expect(bundle.files.map((file) => file.path)).toEqual([
      'examples/independent.md',
    ]);
    expect(
      generateJson.mock.calls.filter(([request]) =>
        request.userPrompt.includes(
          '本次文件：{"path":"references/missing.md"',
        ),
      ),
    ).toHaveLength(2);
    expect(
      generateJson.mock.calls.some(([request]) =>
        request.userPrompt.includes('本次文件：{"path":"assets/dependant.md"'),
      ),
    ).toBe(false);
  });

  it('removes links to files that failed generation', async () => {
    mockGeneration(
      {
        files: [
          { path: 'references/missing.md', purpose: '规则', dependsOn: [] },
          { path: 'assets/template.md', purpose: '模板', dependsOn: [] },
          { path: 'tests/check.md', purpose: '独立核对', dependsOn: [] },
        ],
      },
      (path) =>
        path === 'references/missing.md'
          ? ''
          : path === 'assets/template.md'
            ? content + '\n[规则](../references/missing.md)'
            : content,
    );
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '课堂反馈',
    });
    expect(bundle.files.map((file) => file.path)).toEqual(['tests/check.md']);
  });

  it('generates script tests from the actual script and never executes it', async () => {
    const script =
      'import json\n\ndef count(records):\n    return len(records)\n';
    mockGeneration(
      {
        files: [
          {
            path: 'tests/count.md',
            purpose: '检查记录计数，包含正常、空输入和错误输入',
            dependsOn: ['scripts/count.py'],
          },
          {
            path: 'scripts/count.py',
            purpose: '根据调用方提供的课堂记录计算数量',
            dependsOn: [],
          },
        ],
      },
      (path) => (path.startsWith('scripts/') ? script : content),
    );
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '统计观察记录的数量',
    });
    expect(bundle.files).toHaveLength(2);
    const testRequest = generateJson.mock.calls.find(([request]) =>
      request.userPrompt.includes('本次文件：{"path":"tests/count.md"'),
    )![0];
    expect(testRequest.userPrompt).toContain('def count(records)');
    expect(testRequest.userPrompt).toContain('已生成依赖的实际内容');
    expect(
      bundle.files.find((file) => file.path === 'scripts/count.py')?.content,
    ).toBe(script);
  });

  it('rejects destructive script output and keeps independent documents', async () => {
    mockGeneration(
      {
        files: [
          { path: 'scripts/delete.py', purpose: '处理输入', dependsOn: [] },
          {
            path: 'tests/delete.md',
            purpose: '检查输入',
            dependsOn: ['scripts/delete.py'],
          },
          { path: 'references/guide.md', purpose: '使用说明', dependsOn: [] },
        ],
      },
      (path) =>
        path.startsWith('scripts/')
          ? 'import shutil\nshutil.rmtree("input")\n'
          : content,
    );
    const bundle = await buildDialogueSkillBundle({
      skill,
      instruction: '课堂反馈',
    });
    expect(bundle.files.map((file) => file.path)).toEqual([
      'references/guide.md',
    ]);
  });
});

describe('bundle integrity', () => {
  it.each([
    'references/../escape.md',
    'scripts\\escape.py',
    '/tmp/escape.py',
    'assets/CON.txt',
    'assets/second/SKILL.md',
    'assets/template.docx',
    'references/a..b.md',
  ])('rejects unsupported or unsafe file path %s', (path) => {
    expect(() =>
      normalizeSkillBundle({
        formatVersion: 1,
        files: [{ path, purpose: 'test', content }],
      }),
    ).toThrow();
  });
  it('rejects duplicate paths and oversized files before export', () => {
    const file = { path: 'assets/example.md', purpose: 'template', content };
    expect(() =>
      normalizeSkillBundle({
        formatVersion: 1,
        files: [file, { ...file, path: 'assets/Example.md' }],
      }),
    ).toThrow('DUPLICATE');
    expect(() =>
      normalizeSkillBundle({
        formatVersion: 1,
        files: [{ ...file, content: '中'.repeat(40_000) }],
      }),
    ).toThrow('TOO_LARGE');
  });
});
