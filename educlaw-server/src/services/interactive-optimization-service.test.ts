import { afterEach, describe, expect, it, vi } from "vitest";

const getPackageMock = vi.fn();
const applyOptimizedSnapshotMock = vi.fn();
const listVersionsMock = vi.fn();
const getThreadDetailMock = vi.fn();
const generateChatMock = vi.fn();
const queryMock = vi.fn();

async function loadService() {
  vi.resetModules();
  vi.doMock("./package-service.js", () => ({
    getPackage: getPackageMock,
    validatePackageSkillMd: () => [],
    getPackageWithVersionId: async (...args:unknown[]) => ({package:await getPackageMock(...args),versionId:10}),
    applyOptimizedSnapshot: applyOptimizedSnapshotMock,
    listVersions: listVersionsMock,
    assertRubricConfigured: (rubricMd: string | undefined | null, feature: string) => {
      if (!String(rubricMd || "").trim()) {
        throw new Error(`当前智能体还没有配置 rubric。请先在 Rubric 标签中补充评分规则后再使用${feature}。`);
      }
    },
  }));
  vi.doMock("./db.js", () => ({
    newId: () => "test-id",
    query: queryMock,
  }));
  vi.doMock("./arena-service.js", () => ({
    getThreadDetail: getThreadDetailMock,
  }));
  vi.doMock("./llm-service.js", () => ({
    generateChat: generateChatMock,
    generateJson: vi.fn(),
  }));
  return import("./interactive-optimization-service.js");
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock("./package-service.js");
  vi.doUnmock("./db.js");
  vi.doUnmock("./arena-service.js");
  vi.doUnmock("./llm-service.js");
  getPackageMock.mockReset();
  applyOptimizedSnapshotMock.mockReset();
  listVersionsMock.mockReset();
  getThreadDetailMock.mockReset();
  generateChatMock.mockReset();
  queryMock.mockReset();
});

describe("interactive-optimization-service", () => {
  it("optimizes supporting files across turns and rejects a stale base before saving", async () => {
    const skill = { id: 's', dirName: 'feedback', name: '反馈', description: '课堂反馈', skillMd: '---\nname: feedback\ndescription: 课堂反馈\n---\n# 课堂反馈\n\n## Instructions\n按事实反馈。', bundle: { formatVersion: 1 as const, files: [{ path: 'assets/table.md', purpose: '模板', content: '原始模板' }, { path: 'references/source.md', purpose: '依据', content: '原始依据' }] } };
    const pkg = { snapshot: { name: '反馈', description: '', versionLabel: 'v1', agentMd: '# Agent', rubricMd: '', skills: [skill] } };
    getPackageMock.mockResolvedValue(pkg);
    generateChatMock.mockResolvedValueOnce(JSON.stringify({ reply: '已增加证据栏。', fileChanges: [{ path: 'assets/table.md', operation: 'update', reason: '增加证据', content: '观察｜证据' }] }));
    const { chatOptimize, applyInteractiveChanges } = await loadService();
    const first = await chatOptimize('user', '1', { messages: [{ role: 'user', content: '模板增加证据栏' }], adoptedChanges: [], targetSkillDirName: 'feedback' });
    expect(first.newAdoptions[0]?.modified).toBe(skill.skillMd);
    expect(first.newAdoptions[0]?.files?.[0]?.path).toBe('assets/table.md');
    generateChatMock.mockResolvedValueOnce(JSON.stringify({ reply: '已补充建议栏。', fileChanges: [{ path: 'assets/table.md', operation: 'update', reason: '补充建议', content: '观察｜证据｜建议' }] }));
    const second = await chatOptimize('user', '1', { messages: [{ role: 'user', content: '再加建议栏' }], adoptedChanges: first.newAdoptions, targetSkillDirName: 'feedback' });
    listVersionsMock.mockResolvedValue([{ id: 11, versionNumber: 2 }]);
    await applyInteractiveChanges('user', '1', [...first.newAdoptions, ...second.newAdoptions], undefined, undefined, undefined, 'feedback');
    expect(applyOptimizedSnapshotMock.mock.calls[0]![2].skills[0].bundle.files.find((file: {path:string}) => file.path === 'assets/table.md').content).toBe('观察｜证据｜建议');
    expect(skill.bundle.files[0]?.content).toBe('原始模板');
    getPackageMock.mockResolvedValue({ ...pkg, snapshot: { ...pkg.snapshot, skills: [{ ...skill, skillMd: skill.skillMd + '\n另一处修改' }] } });
    await expect(applyInteractiveChanges('user', '1', first.newAdoptions, undefined, undefined, undefined, 'feedback')).rejects.toThrow('旧草稿不会覆盖');
    expect(applyOptimizedSnapshotMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a whitespace-only file change before creating a version", async () => {
    const skill = { id: 's', dirName: 'feedback', name: '反馈', description: '课堂反馈', skillMd: '---\nname: feedback\ndescription: 课堂反馈\n---\n# 课堂反馈\n\n- 规则' };
    getPackageMock.mockResolvedValue({ snapshot: { name: '反馈', description: '', versionLabel: 'v1', agentMd: '# Agent', rubricMd: '', skills: [skill] } });
    const { skillContentHash } = await import('./skill-file-optimization.js');
    const { applyInteractiveChanges } = await loadService();
    await expect(
      applyInteractiveChanges('user', '1', [{
        id: 'c',
        target: 'skill',
        targetId: 'feedback',
        targetName: '反馈',
        original: skill.skillMd,
        modified: skill.skillMd,
        reason: '只多了一个换行',
        baseContentHash: skillContentHash(skill),
        fileChanges: [{ path: 'SKILL.md', operation: 'update', reason: '换行', content: skill.skillMd + '\n' }],
      }], undefined, undefined, undefined, 'feedback'),
    ).rejects.toThrow('没有产生实际差异');
    expect(applyOptimizedSnapshotMock).not.toHaveBeenCalled();
  });

  it("replays saved sessions without creating duplicate versions and rejects divergent retries", async () => {
    const change = { id: 'c', target: 'skill' as const, targetId: 'feedback', original: '# Skill', modified: '# Skill\n更新', reason: '更新' };
    getPackageMock.mockResolvedValue({ snapshot: { skills: [] } });
    queryMock.mockResolvedValue({ rows: [{ id: 7, user_id: 'user', package_id: 1, thread_id: 2, target_skill_dir_name: 'feedback', status: 'saved', messages_json: [], issues_json: [], adopted_json: [change], summary: '', version_id: 11, version_number: 2, created_at: '', updated_at: '' }] });
    const { applyInteractiveChanges } = await loadService();
    await expect(applyInteractiveChanges('user', '1', [], undefined, undefined, '7', 'feedback', true)).resolves.toEqual({ versionId: 11, versionNumber: 2 });
    expect(applyOptimizedSnapshotMock).not.toHaveBeenCalled();
    await expect(applyInteractiveChanges('user', '1', [{ ...change, modified: '# Other' }], undefined, undefined, '7', 'feedback')).rejects.toThrow('已经保存');
  });

  it("rejects diagnosis before model work when rubric is missing", async () => {
    getPackageMock.mockResolvedValue({
      name: "No Rubric Agent",
      snapshot: {
        name: "No Rubric Agent",
        description: "Needs manual rubric",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [],
      },
    });
    getThreadDetailMock.mockResolvedValue({
      thread: { packageId: "package-1" },
      messages: [],
    });

    const { diagnosePackage } = await loadService();

    await expect(diagnosePackage("user-1", "package-1", "thread-1")).rejects.toThrow("还没有配置 rubric");
    expect(generateChatMock).not.toHaveBeenCalled();
  });

  it("rejects chat optimization before model work when rubric is missing", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "No Rubric Agent",
        description: "Needs manual rubric",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [],
      },
    });

    const { chatOptimize } = await loadService();

    await expect(
      chatOptimize("user-1", "package-1", {
        messages: [{ role: "user", content: "帮我优化" }],
        adoptedChanges: [],
      }),
    ).rejects.toThrow("还没有配置 rubric");
    expect(generateChatMock).not.toHaveBeenCalled();
  });

  it("allows skill-only chat without a rubric and ignores non-skill changes", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "Skill package",
        description: "",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [
          {
            id: "skill-1",
            dirName: "lesson-plan",
            name: "Lesson plan",
            description: "Build a lesson plan",
            skillMd: "---\nname: lesson-plan\ndescription: Build a lesson plan\n---\n\n# Skill\nOld lesson workflow",
          },
        ],
      },
    });
    generateChatMock.mockResolvedValue([
      "Updated the selected Skill.",
      '<MODIFIED target="skill" targetId="lesson-plan">',
      "```markdown",
      "# Skill",
      "New lesson workflow",
      "```",
      "</MODIFIED>",
      '<MODIFIED target="agent" targetId="">',
      "```markdown",
      "# Agent changed",
      "```",
      "</MODIFIED>",
    ].join("\n"));

    const { chatOptimize } = await loadService();
    const result = await chatOptimize("user-1", "package-1", {
      messages: [{ role: "user", content: "Improve the workflow" }],
      adoptedChanges: [],
      targetSkillDirName: "lesson-plan",
    });

    expect(result.newAdoptions).toHaveLength(1);
    expect(result.newAdoptions[0]).toMatchObject({
      target: "skill",
      targetId: "lesson-plan",
      files: [{ path: 'SKILL.md', operation: 'update', before: expect.stringContaining('Old lesson workflow'), after: expect.stringContaining('New lesson workflow') }],
    });
    expect(result.reply).toBe("Updated the selected Skill.");
    expect(generateChatMock.mock.calls[0]?.[0]?.[0]?.content).toContain("lesson-plan");
  });

  it("allows skill-only diagnosis without a rubric and keeps only the selected Skill", async () => {
    getPackageMock.mockResolvedValue({
      name: "Skill package",
      snapshot: {
        name: "Skill package",
        description: "",
        versionLabel: "v1",
        agentMd: "",
        rubricMd: "",
        skills: [{
          id: "skill-1",
          dirName: "lesson-plan",
          name: "Lesson plan",
          description: "Build a lesson plan",
          skillMd: "# Skill\nOld lesson workflow",
        }],
      },
    });
    getThreadDetailMock.mockResolvedValue({
      thread: { packageId: "1" },
      messages: [{ side: "shared", role: "user", content: "Create a lesson" }],
    });
    generateChatMock.mockResolvedValue(JSON.stringify({
      issues: [
        { id: "1", target: "skill", targetId: "lesson-plan", title: "Workflow", reason: "Too vague", suggestion: "Add steps" },
        { id: "2", target: "agent", title: "Agent", reason: "Ignore", suggestion: "Ignore" },
      ],
    }));
    queryMock.mockResolvedValue({ rows: [{ id: 7 }], rowCount: 1 });

    const { diagnosePackage } = await loadService();
    const result = await diagnosePackage("user-1", "1", "2", undefined, "lesson-plan");

    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ target: "skill", targetId: "lesson-plan" });
    expect(result.session?.id).toBe(7);
  });

  it("rejects out-of-scope changes when saving a skill-only optimization", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "Skill package",
        description: "",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [{ id: "skill-1", dirName: "lesson-plan", name: "Lesson", description: "", skillMd: "# Skill" }],
      },
    });

    const { applyInteractiveChanges } = await loadService();
    await expect(applyInteractiveChanges(
      "user-1",
      "1",
      [{
        id: "bad-change",
        target: "agent",
        original: "# Agent",
        modified: "# Changed agent",
        reason: "out of scope",
      }],
      undefined,
      undefined,
      undefined,
      "lesson-plan",
    )).rejects.toThrow("只能修改 lesson-plan");
    expect(applyOptimizedSnapshotMock).not.toHaveBeenCalled();
  });

  it("keeps untouched package metadata when saving adopted changes", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "这是一段较完整的 package description，保存时不应被压短。",
        versionLabel: "v3",
        agentMd: "---\nname: original-agent\n---\n\n# Agent\n原始内容",
        rubricMd: "# Rubric\n原始评分标准",
        skills: [
          {
            id: "skill-1",
            dirName: "skill-one",
            name: "技能一",
            description: "原始技能描述",
            skillMd: "---\nname: skill-one\ndescription: 原始技能描述\n---\n\n# Skill\n原始技能正文",
          },
        ],
      },
    });
    listVersionsMock.mockResolvedValue([
      { id: "version-9", versionNumber: 9 },
    ]);

    const { applyInteractiveChanges } = await loadService();

    const result = await applyInteractiveChanges("user-1", "package-1", [
      {
        id: "adopt-1",
        target: "skill",
        targetId: "skill-one",
        original: "---\nname: skill-one\ndescription: 原始技能描述\n---\n\n# Skill\n原始技能正文",
        modified: "---\nname: skill-one\ndescription: 仅补充触发条件\n---\n\n# Skill\n更新后的技能正文",
        reason: "补充技能说明",
      },
    ]);

    expect(result).toEqual({ versionId: "version-9", versionNumber: 9 });
    expect(applyOptimizedSnapshotMock).toHaveBeenCalledTimes(1);

    const snapshot = applyOptimizedSnapshotMock.mock.calls[0]![2];
    expect(snapshot.description).toBe("这是一段较完整的 package description，保存时不应被压短。");
    expect(snapshot.name).toBe("原始智能体");
    // skill 中文名不应被 frontmatter 的 name(目录名格式)覆盖
    expect(snapshot.skills[0].name).toBe("技能一");
    expect(snapshot.skills[0].description).toBe("仅补充触发条件");
    expect(snapshot.skills[0].skillMd).toContain("更新后的技能正文");
  });

  it("auto-adopts <MODIFIED> blocks even when LLM omits [ADOPT] markers", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "原始 package description",
        versionLabel: "v1",
        agentMd: "---\nname: original-agent\n---\n\n# Agent\n原始内容",
        rubricMd: "# Rubric\n原始评分标准",
        skills: [
          {
            id: "skill-1",
            dirName: "immediate-control",
            name: "immediate-control",
            description: "原始技能描述",
            skillMd: "---\nname: immediate-control\ndescription: 原始技能描述\n---\n\n# Skill\n原始技能正文",
          },
        ],
      },
    });
    generateChatMock.mockResolvedValue(
      [
        "我已经调整了 immediate-control,把反应时长从 15 秒缩短到 3-5 秒。",
        "",
        "<MODIFIED target=\"skill\" targetId=\"immediate-control\">",
        "```markdown",
        "---",
        "name: immediate-control",
        "description: 原始技能描述",
        "---",
        "",
        "# Skill",
        "更新后的技能正文,反应时长 3-5 秒",
        "```",
        "</MODIFIED>",
        "",
        "[NEXT]",
      ].join("\n"),
    );

    const { chatOptimize } = await loadService();

    const result = await chatOptimize("user-1", "package-1", {
      messages: [{ role: "user", content: "缩短反应时长" }],
      adoptedChanges: [],
    });

    expect(result.newAdoptions).toHaveLength(1);
    const adoption = result.newAdoptions[0]!;
    expect(adoption.target).toBe("skill");
    expect(adoption.targetId).toBe("immediate-control");
    expect(adoption.modified).toContain("更新后的技能正文");
    expect(adoption.modified).not.toContain("原始技能正文");
    expect(adoption.original).toContain("原始技能正文");
    expect(result.isDone).toBe(false);
    // cleanReply 不应包含 <MODIFIED> 块或 [NEXT] 标记(都被 parseMarkers 过滤)
    expect(result.reply).not.toContain("<MODIFIED");
    expect(result.reply).not.toContain("更新后的技能正文");
    expect(result.reply).not.toContain("[NEXT]");
    expect(result.reply).toContain("缩短到 3-5 秒");
  });

  it("returns a controlled visible reply when a valid adoption is structure-only", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "原始 package description",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [{
          id: "skill-1",
          dirName: "immediate-control",
          name: "即时控场",
          description: "原始技能描述",
          skillMd: "---\nname: immediate-control\ndescription: 原始技能描述\n---\n\n# Skill\n原始内容",
        }],
      },
    });
    generateChatMock.mockResolvedValue([
      '<MODIFIED target="skill" targetId="immediate-control">',
      "```markdown",
      "---",
      "name: immediate-control",
      "description: 原始技能描述",
      "---",
      "",
      "# Skill",
      "更新后的内容",
      "```",
      "</MODIFIED>",
      "[ADOPT:skill:immediate-control:补充处理步骤]",
    ].join("\n"));

    applyOptimizedSnapshotMock.mockResolvedValue({
      versionId: "version-2",
      versionNumber: 2,
    });
    listVersionsMock.mockResolvedValue([
      { id: "version-2", versionNumber: 2 },
    ]);
    const { applyInteractiveChanges, chatOptimize } = await loadService();
    const result = await chatOptimize("user-1", "package-1", {
      messages: [{ role: "user", content: "采纳" }],
      adoptedChanges: [],
      targetSkillDirName: "immediate-control",
    });

    expect(result.newAdoptions).toHaveLength(1);
    expect(result.newAdoptions[0]?.modified).toContain("更新后的内容");
    expect(result.reply).toContain("修改草稿已生成");
    expect(result.reply.trim()).not.toBe("");

    await applyInteractiveChanges(
      "user-1",
      "package-1",
      result.newAdoptions,
      undefined,
      "交互式优化",
      undefined,
      "immediate-control",
    );
    const savedSnapshot = applyOptimizedSnapshotMock.mock.calls[0]?.[2];
    expect(savedSnapshot.skills[0].skillMd).toBe(
      result.newAdoptions[0]?.modified,
    );
  });

  it("does not duplicate a structure-only adoption already in the draft", async () => {
    const original = "---\nname: immediate-control\ndescription: 原始技能描述\n---\n\n# Skill\n原始内容";
    const modified = "---\nname: immediate-control\ndescription: 原始技能描述\n---\n\n# Skill\n更新后的内容";
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "原始 package description",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [{
          id: "skill-1",
          dirName: "immediate-control",
          name: "即时控场",
          description: "原始技能描述",
          skillMd: original,
        }],
      },
    });
    generateChatMock.mockResolvedValue([
      '<MODIFIED target="skill" targetId="immediate-control">',
      modified,
      "</MODIFIED>",
      "[ADOPT:skill:immediate-control:补充处理步骤]",
    ].join("\n"));

    const { chatOptimize } = await loadService();
    const result = await chatOptimize("user-1", "package-1", {
      messages: [{ role: "user", content: "采纳" }],
      adoptedChanges: [{
        id: "existing-change",
        target: "skill",
        targetId: "immediate-control",
        targetName: "即时控场",
        original,
        modified,
        reason: "补充处理步骤",
      }],
      targetSkillDirName: "immediate-control",
    });

    expect(result.newAdoptions).toEqual([]);
    expect(result.reply).toContain("已经在待保存草稿中");
  });

  it("skips [ADOPT] markers without matching <MODIFIED> blocks", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "原始 package description",
        versionLabel: "v1",
        agentMd: "---\nname: original-agent\n---\n\n# Agent\n原始内容",
        rubricMd: "# Rubric\n原始评分标准",
        skills: [],
      },
    });
    // LLM 只输出 [ADOPT] 标记但没有 <MODIFIED> 块
    generateChatMock.mockResolvedValue("[ADOPT:agent::优化了角色定义]\n\n[NEXT]");

    const { chatOptimize } = await loadService();

    await expect(chatOptimize("user-1", "package-1", {
      messages: [{ role: "user", content: "优化 agent" }],
      adoptedChanges: [],
    })).rejects.toThrow("没有生成可用的回复或有效修改草稿");
  });

  it("rejects an empty model response instead of persisting a blank assistant message", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "原始 package description",
        versionLabel: "v1",
        agentMd: "# Agent",
        rubricMd: "",
        skills: [{
          id: "skill-1",
          dirName: "immediate-control",
          name: "即时控场",
          description: "原始技能描述",
          skillMd: "# Skill\n原始内容",
        }],
      },
    });
    generateChatMock.mockResolvedValue("");

    const { chatOptimize } = await loadService();
    await expect(chatOptimize("user-1", "package-1", {
      messages: [{ role: "user", content: "采纳" }],
      adoptedChanges: [],
      targetSkillDirName: "immediate-control",
    })).rejects.toThrow("没有生成可用的回复或有效修改草稿");
  });

  it("preserves existing skill frontmatter when adopted change only provides body content", async () => {
    getPackageMock.mockResolvedValue({
      snapshot: {
        name: "原始智能体",
        description: "原始 package description",
        versionLabel: "v2",
        agentMd: "---\nname: original-agent\n---\n\n# Agent\n原始内容",
        rubricMd: "# Rubric\n原始评分标准",
        skills: [
          {
            id: "skill-1",
            dirName: "skill-one",
            name: "skill-one",
            description: "原始技能描述",
            skillMd: "---\nname: skill-one\ndescription: 原始技能描述\n---\n\n# Skill\n原始技能正文",
          },
        ],
      },
    });
    listVersionsMock.mockResolvedValue([{ id: "version-10", versionNumber: 10 }]);

    const { applyInteractiveChanges } = await loadService();

    await applyInteractiveChanges("user-1", "package-1", [
      {
        id: "adopt-2",
        target: "skill",
        targetId: "skill-one",
        original: "---\nname: skill-one\ndescription: 原始技能描述\n---\n\n# Skill\n原始技能正文",
        modified: "# Skill\n更新后的正文\n\n## Workflow\n- 新增步骤",
        reason: "补充 workflow",
      },
    ]);

    const snapshot = applyOptimizedSnapshotMock.mock.calls[0]![2];
    expect(snapshot.skills[0].name).toBe("skill-one");
    expect(snapshot.skills[0].description).toBe("原始技能描述");
    expect(snapshot.skills[0].skillMd).toContain("name: skill-one");
    expect(snapshot.skills[0].skillMd).toContain("description: 原始技能描述");
    expect(snapshot.skills[0].skillMd).toContain("更新后的正文");
  });
});
