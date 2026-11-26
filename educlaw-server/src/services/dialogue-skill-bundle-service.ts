import type {
  PackageSkill,
  SkillBundle,
  SkillBundleFile,
} from '@educlaw/shared';
import { generateJson } from './llm-service.js';
import { getLogger } from '../lib/request-context.js';
import {
  buildDialogueBundleFilePrompt,
  buildDialogueBundlePlanPrompt,
} from '../prompts/dialogue-skill-bundle.js';
import {
  assertSkillBundlePath,
  missingSkillBundleLinks,
  normalizeSkillBundle,
  SKILL_BUNDLE_MAX_BYTES,
  SKILL_BUNDLE_MAX_FILE_BYTES,
} from './skill-bundle.js';

type PlanFile = { path: string; purpose: string; dependsOn: string[] };
const MAX_FILES = 10;
const BUNDLE_TIMEOUT_MS = 180_000;
const CALL_TIMEOUT_MS = 60_000;

function parsePlan(value: unknown): PlanFile[] {
  const files =
    value && typeof value === 'object'
      ? (value as { files?: unknown }).files
      : undefined;
  if (!Array.isArray(files) || files.length > MAX_FILES)
    throw new Error('INVALID_BUNDLE_PLAN');
  const seen = new Set<string>();
  const plan = files.map((value: unknown): PlanFile => {
    if (!value || typeof value !== 'object')
      throw new Error('INVALID_BUNDLE_PLAN');
    const file = value as Record<string, unknown>;
    assertSkillBundlePath(file.path);
    if (seen.has(file.path.toLowerCase()))
      throw new Error('INVALID_BUNDLE_PLAN');
    seen.add(file.path.toLowerCase());
    if (
      typeof file.purpose !== 'string' ||
      !file.purpose.trim() ||
      file.purpose.length > 300
    )
      throw new Error('INVALID_BUNDLE_PLAN');
    const dependsOn = file.dependsOn === undefined ? [] : file.dependsOn;
    if (
      !Array.isArray(dependsOn) ||
      dependsOn.length > MAX_FILES ||
      dependsOn.some((path) => typeof path !== 'string')
    )
      throw new Error('INVALID_BUNDLE_PLAN');
    return {
      path: file.path,
      purpose: file.purpose.trim(),
      dependsOn: dependsOn as string[],
    };
  });
  const paths = new Set(plan.map((file) => file.path));
  for (const file of plan) {
    if (file.dependsOn.some((path) => path === file.path || !paths.has(path)))
      throw new Error('INVALID_BUNDLE_PLAN');
    if (
      file.path.startsWith('scripts/') &&
      !plan.some(
        (item) =>
          item.path.startsWith('tests/') && item.dependsOn.includes(file.path),
      )
    )
      throw new Error('SCRIPT_TESTS_REQUIRED');
  }
  const visited = new Set<string>();
  const visit = (file: PlanFile, stack = new Set<string>()) => {
    if (stack.has(file.path)) throw new Error('CYCLIC_BUNDLE_PLAN');
    if (visited.has(file.path)) return;
    const next = new Set(stack).add(file.path);
    for (const path of file.dependsOn)
      visit(plan.find((item) => item.path === path)!, next);
    visited.add(file.path);
  };
  plan.forEach((file) => visit(file));
  return plan;
}

function section(skillMd: string, heading: string): string {
  const lines = skillMd.split('\n');
  const start = lines.findIndex((line) =>
    new RegExp(`^##?\\s+${heading}\\s*$`, 'i').test(line.trim()),
  );
  if (start < 0) return '';
  const end = lines.findIndex(
    (line, index) => index > start && /^##?\s/.test(line),
  );
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join('\n')
    .trim()
    // Sections move one directory deeper in fallback files. Keep labels rather
    // than copying relative links whose targets may not exist in this bundle.
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
}

/** Fallbacks extract actual saved rules; they never invent missing attachment contents. */
function fallbackFiles(skill: PackageSkill): SkillBundleFile[] {
  const files: SkillBundleFile[] = [];
  const rules = section(skill.skillMd, 'Instructions');
  const workflow = section(skill.skillMd, 'Workflow');
  const output = section(skill.skillMd, 'Output Format');
  const examples = section(skill.skillMd, 'Examples');
  const issues = section(skill.skillMd, 'Common Issues');
  if (rules || workflow)
    files.push({
      path: 'references/execution-guide.md',
      purpose: '执行时对照已保存的规则与流程',
      content: `# ${skill.name}：执行核对\n\n本文件从当前 SKILL.md 提取。若后续规则有变化，以同版本 SKILL.md 为准。\n\n## 执行规则\n\n${rules}\n\n## 操作顺序\n\n${workflow}\n\n## 异常处理\n\n${issues}\n`,
    });
  if (output)
    files.push({
      path: 'assets/output-template.md',
      purpose: '复用本 Skill 已定义的输出字段与要求',
      content: `# ${skill.name}：输出要求\n\n按下列已定义的字段和格式组织结果；只填写实际输入支持的内容，缺失信息如实说明。\n\n${output}\n`,
    });
  if (examples)
    files.push({
      path: 'examples/usage.md',
      purpose: '查看本 Skill 已定义的使用场景',
      content: `# ${skill.name}：使用示例\n\n以下示例来自当前 SKILL.md，仅用于说明使用方式，不表示真实发生或已经试跑通过。\n\n${examples}\n`,
    });
  if (workflow || issues)
    files.push({
      path: 'tests/manual-acceptance.md',
      purpose: '人工对照本 Skill 的流程、输出与异常要求验收',
      content: `# ${skill.name}：人工验收\n\n状态：待执行。请准备符合 SKILL.md 适用范围的真实或模拟输入，运行后逐项记录通过/不通过及输出证据。\n\n## 正常流程核对\n\n${workflow}\n\n## 输出核对\n\n${output}\n\n## 异常与越界核对\n\n${issues}\n\n每一项都记录输入、实际输出、对应规则和结论；不能把格式通过等同于教学效果已验证。\n`,
    });
  // Keep fallback generation safe even for unusually large historical content.
  return files.map((file) => ({
    ...file,
    content:
      file.content.length > SKILL_BUNDLE_MAX_FILE_BYTES / 4
        ? `${file.content.slice(0, SKILL_BUNDLE_MAX_FILE_BYTES / 4)}\n\n（本文件节选；完整规则见 SKILL.md。）\n`
        : file.content,
  }));
}

/** Fair per-document allocation; never silently claim to include an original binary. */
function sourceContext(documents: Array<{ name: string; content: string }>) {
  const perDocument = Math.floor(20_000 / Math.max(1, documents.length));
  return documents.map((document, index) => ({
    source: index + 1,
    name: document.name,
    text: document.content.slice(0, perDocument),
    truncated: document.content.length > perDocument,
    note: '仅为已保存的提取文本，不能视为完整原件；截断处和未提供部分不得推测。',
  }));
}

function stripOuterFence(value: string): string {
  const match = value.trim().match(/^```[^\n]*\n([\s\S]*?)\n```$/);
  return (match ? match[1]! : value).replace(/\r\n/g, '\n').trim() + '\n';
}

function validateContent(file: SkillBundleFile, paths: Set<string>) {
  normalizeSkillBundle({ formatVersion: 1, files: [file] });
  if (
    /\.(?:md|txt)$/.test(file.path) &&
    file.content.replace(/^#+[^\n]*/gm, '').trim().length < 40
  )
    throw new Error('EMPTY_BUNDLE_CONTENT');
  if (
    /^(?:TODO|TBD|待生成|暂无内容|此处填写内容)[。.\s]*$/i.test(
      file.content.trim(),
    )
  )
    throw new Error('EMPTY_BUNDLE_CONTENT');
  if (file.path.endsWith('.json')) JSON.parse(file.content);
  if (
    /\b(?:sk-[a-zA-Z0-9_-]{20,}|AKIA[A-Z0-9]{16}|AIza[a-zA-Z0-9_-]{30,})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bBearer\s+[a-zA-Z0-9._-]{20,}/.test(
      file.content,
    )
  )
    throw new Error('SENSITIVE_BUNDLE_CONTENT');
  if (
    file.path.startsWith('scripts/') &&
    /\b(?:eval|exec|execSync|spawnSync)\s*\(|\b(?:requests|subprocess)\b|shutil\.rmtree|\brm\s+-[a-z]*r|Remove-Item|Invoke-Expression/i.test(
      file.content,
    )
  ) {
    throw new Error('UNSAFE_GENERATED_SCRIPT');
  }
  if (missingSkillBundleLinks(file, paths).length)
    throw new Error('MISSING_BUNDLE_LINK');
}

export async function buildDialogueSkillBundle(input: {
  skill: PackageSkill;
  instruction: string;
  conversation?: Array<{ role: 'user' | 'assistant'; content: string }>;
  documents?: Array<{ name: string; content: string }>;
  model?: string;
  onPreview?: (preview: {
    type: string;
    name: string;
    content: string;
  }) => void;
}): Promise<SkillBundle> {
  const logger = getLogger({ component: 'dialogue-skill-bundle' });
  const deadline = Date.now() + BUNDLE_TIMEOUT_MS;
  const warnings: string[] = [];
  const fallback = fallbackFiles(input.skill);
  const context = JSON.stringify({
    skillName: input.skill.name,
    skillMd: input.skill.skillMd,
    confirmedRequirements: input.instruction,
    // Evidence only; final confirmed requirements and SKILL.md remain authoritative.
    conversationExcerpt: (input.conversation ?? [])
      .slice(-20)
      .map((message) => ({
        role: message.role,
        content: message.content.slice(0, 1000),
      })),
    sources: sourceContext(input.documents ?? []),
  });
  const requestOptions = () => ({
    model: input.model,
    temperature: 0.2,
    hidePromptContentInLogs: true,
    signal: AbortSignal.timeout(
      Math.max(1, Math.min(CALL_TIMEOUT_MS, deadline - Date.now())),
    ),
  });
  let plan: PlanFile[];
  try {
    plan = parsePlan(
      await generateJson<unknown>(
        {
          ...requestOptions(),
          systemPrompt: buildDialogueBundlePlanPrompt(),
          userPrompt: context,
          maxTokens: 2500,
        },
        0,
        false,
      ),
    );
  } catch {
    plan = fallback.map((file) => ({
      path: file.path,
      purpose: file.purpose,
      dependsOn: [],
    }));
    warnings.push(
      '附属文件规划未完成，已按当前 Skill 的规则、输出和示例整理基础文件。',
    );
    logger.warn({
      event: 'skill.bundle.plan.fallback',
      fileCount: plan.length,
    });
  }
  const paths = new Set(['SKILL.md', ...plan.map((file) => file.path)]);
  const results: SkillBundleFile[] = [];
  const planText = JSON.stringify(plan);
  // Generate dependencies first, passing their real content to keep interfaces consistent.
  const pending = new Set(plan.map((file) => file.path));
  while (pending.size) {
    const batchPlan = plan
      .filter(
        (file) =>
          pending.has(file.path) &&
          file.dependsOn.every((path) => !pending.has(path)),
      )
      .slice(0, 2);
    if (!batchPlan.length) break; // parsePlan already rejects cycles; defensive only.
    const batch = await Promise.all(
      batchPlan.map(async (file): Promise<SkillBundleFile | null> => {
        const dependencies = results.filter((item) =>
          file.dependsOn.includes(item.path),
        );
        if (
          dependencies.length !== file.dependsOn.length ||
          Date.now() >= deadline
        )
          return null;
        for (
          let attempt = 0;
          attempt < 2 && Date.now() < deadline;
          attempt += 1
        ) {
          try {
            const result = await generateJson<{ content: string }>(
              {
                ...requestOptions(),
                systemPrompt: buildDialogueBundleFilePrompt(),
                userPrompt: `${context}\n\n文件计划：${planText}\n\n已生成依赖的实际内容：${JSON.stringify(dependencies)}\n\n本次文件：${JSON.stringify(file)}${attempt ? '\n上次输出格式、内容或引用未通过检查，请返回完整、有效且自包含的文件。' : ''}`,
                maxTokens: 3500,
              },
              0,
              false,
            );
            if (typeof result?.content !== 'string')
              throw new Error('INVALID_BUNDLE_CONTENT');
            const generated = {
              path: file.path,
              purpose: file.purpose,
              content: stripOuterFence(result.content),
            };
            validateContent(generated, paths);
            return generated;
          } catch {
            // Bounded repair; never log user documents or raw model output.
          }
        }
        return null;
      }),
    );
    for (let index = 0; index < batch.length; index += 1) {
      const planned = batchPlan[index]!;
      pending.delete(planned.path);
      const file =
        batch[index] ?? fallback.find((item) => item.path === planned.path);
      if (
        file &&
        results.reduce(
          (sum, item) => sum + Buffer.byteLength(item.content, 'utf8'),
          0,
        ) +
          Buffer.byteLength(file.content, 'utf8') <=
          SKILL_BUNDLE_MAX_BYTES
      ) {
        results.push(file);
      } else if (file) {
        warnings.push(`${planned.path} 超出附属文件总大小限制，未放入压缩包。`);
      }
      if (!batch[index])
        warnings.push(
          `${planned.path} 未能完整生成${file ? '，已保留从当前 Skill 整理的基础内容' : '，未放入压缩包'}。`,
        );
    }
  }
  // If a dependency failed, remove dependants as well. Check until a fixed point.
  let valid = results;
  for (;;) {
    const available = new Set(['SKILL.md', ...valid.map((file) => file.path)]);
    const next = valid.filter((file) => {
      const dependsOn =
        plan.find((item) => item.path === file.path)?.dependsOn ?? [];
      const missing =
        dependsOn.some((path) => !available.has(path)) ||
        missingSkillBundleLinks(file, available).length > 0;
      const missingTests =
        file.path.startsWith('scripts/') &&
        !valid.some(
          (item) =>
            item.path.startsWith('tests/') &&
            plan
              .find((entry) => entry.path === item.path)
              ?.dependsOn.includes(file.path),
        );
      if (missing || missingTests)
        warnings.push(`${file.path} 的依赖或测试文件不完整，未放入压缩包。`);
      return !missing && !missingTests;
    });
    if (next.length === valid.length) break;
    valid = next;
  }
  if (plan.length && !valid.length) {
    valid = fallback;
    warnings.push('已保留从当前 Skill 整理的基础参考、输出和验收资料。');
  }
  const bundle = normalizeSkillBundle({
    formatVersion: 1,
    files: valid,
    warnings: [...new Set(warnings)],
  });
  for (const file of bundle.files)
    input.onPreview?.({
      type: 'supporting',
      name: file.path,
      content: file.content.slice(0, 1200),
    });
  logger.info({
    event: 'skill.bundle.done',
    fileCount: bundle.files.length,
    warningCount: bundle.warnings?.length ?? 0,
  });
  return bundle;
}
