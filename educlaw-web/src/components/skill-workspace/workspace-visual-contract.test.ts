import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

describe('Skill workspace visual contract', () => {
  it('uses a local operating-system Chinese UI font stack without loading font assets', () => {
    const pkg = JSON.parse(read('../../../package.json')) as {
      dependencies: Record<string, string>;
    };
    const main = read('../../main.tsx');

    expect(pkg.dependencies['@fontsource-variable/noto-sans-sc']).toBeUndefined();
    expect(main).not.toContain('@fontsource-variable/noto-sans-sc');
  });

  it('defines workspace typography and semantic color tokens', () => {
    const tokens = read('./styles/workspace-tokens.css');

    expect(tokens).toMatch(
      /--workspace-font-ui:\s*'PingFang SC', 'Microsoft YaHei UI', 'Hiragino Sans GB', sans-serif/,
    );
    expect(tokens).toContain('--workspace-primary: #4658c9');
    expect(tokens).toContain('--workspace-evidence: #28766f');
    expect(tokens).toContain('--workspace-text-xs: 12px');
    expect(tokens).not.toMatch(/--workspace-text-[^:]+:\s*(?:[0-9]|1[01])px/);
  });

  it('keeps the portaled Skill content dialog opaque in both themes', () => {
    const tokens = read('./styles/workspace-tokens.css');
    const detail = read('./styles/skill-detail.css');

    expect(tokens).toMatch(
      /\.skill-workspace-root,\s*\.skill-content-dialog,\s*\.skill-session-dialog-backdrop,\s*\.skill-delete-dialog-backdrop\s*\{/,
    );
    expect(tokens).toMatch(
      /\.dark \.skill-workspace-root,\s*\.dark \.skill-content-dialog,\s*\.dark \.skill-session-dialog-backdrop,\s*\.dark \.skill-delete-dialog-backdrop\s*\{/,
    );
    expect(detail).toMatch(
      /\.skill-content-shell\s*\{[^}]*background:\s*var\(--workspace-surface, #ffffff\)/s,
    );
  });

  it('keeps the legacy stylesheet as an import-only compatibility entry', () => {
    const css = read('./skill-workspace.css');
    const expectedImports = [
      'workspace-tokens.css',
      'workspace-shell.css',
      'workspace-controls.css',
      'workspace-inspector.css',
      'creation-workflows.css',
      'multimodal-workbench.css',
      'repository.css',
      'skill-detail.css',
    ];

    for (const stylesheet of expectedImports) {
      expect(css).toContain(stylesheet);
    }
    expect(css).not.toContain('.skill-workspace-root {');
    expect(css).not.toContain('.workspace-inspector {');
  });

  it('keeps readable text, explicit focus, and motion-safe transitions', () => {
    const styles = [
      read('./styles/workspace-controls.css'),
      read('./styles/workspace-inspector.css'),
      read('./styles/multimodal-workbench.css'),
    ].join('\n');

    expect(styles).not.toMatch(/font-size:\s*(?:[0-9]|1[01])px/);
    expect(styles).toContain(':focus-visible');
    expect(styles).not.toContain('transition: all');
    expect(styles).toContain('prefers-reduced-motion: reduce');
  });

  it('removes superseded drawer and popover shells', () => {
    const styles = [
      read('./styles/workspace-inspector.css'),
      read('./styles/multimodal-workbench.css'),
      read('./styles/skill-detail.css'),
    ].join('\n');

    expect(styles).not.toContain('.skill-mm-drawer-');
    expect(styles).not.toContain('.skill-context-popover');
    expect(styles).not.toContain('.skill-content-resize-');
  });

  it('keeps the inspector opaque and the compact sidebar readable on narrow screens', () => {
    const inspector = read('./styles/workspace-inspector.css');
    const shell = read('./styles/workspace-shell.css');

    expect(inspector).toMatch(
      /\.workspace-inspector\.is-open\s*\{[^}]*flex-basis:\s*var\(--workspace-inspector-width\);[^}]*width:\s*var\(--workspace-inspector-width\)/s,
    );
    expect(inspector).toMatch(
      /\.workspace-inspector-panel\s*\{[^}]*background:\s*var\(--workspace-surface\)/s,
    );
    expect(inspector).toMatch(
      /@media \(max-width: 767px\)[\s\S]*\.skill-workspace-root\.is-context-open \.workspace-inspector\s*\{[^}]*width:\s*0/s,
    );
    expect(inspector).toMatch(
      /@media \(max-width: 767px\)[\s\S]*\.workspace-inspector\.is-fullscreen\s*\{[^}]*flex:\s*0 0 0;[^}]*width:\s*0/s,
    );
    expect(inspector).toMatch(
      /@media \(max-width: 767px\)[\s\S]*\.skill-content-column:has\(\.workspace-inspector\.is-fullscreen\)\s+\.skill-main-column\s*\{[^}]*display:\s*flex/s,
    );
    expect(shell).toContain('@media (max-width: 1100px)');
    expect(shell).toMatch(
      /@media \(max-width: 1100px\)[\s\S]*\.skill-new-button > span[\s\S]*\.skill-sidebar-empty\s*\{\s*display:\s*none/s,
    );
  });

  it('keeps thinking controls compact, bounded, token-based, and motion-safe', () => {
    const detail = read('./styles/skill-detail.css');

    expect(detail).toMatch(
      /\.skill-test-composer \.skill-thinking-toggle\s*\{[^}]*height:\s*30px;[^}]*min-height:\s*30px;[^}]*border:\s*1px solid transparent/s,
    );
    expect(detail).toMatch(
      /\.skill-reasoning-content\s*\{[^}]*max-height:\s*12rem;[^}]*overflow:\s*auto/s,
    );
    expect(detail).toContain('.skill-thinking-toggle:focus-visible');
    expect(detail).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.skill-reasoning-spinner/s,
    );
    expect(detail).not.toMatch(
      /\.skill-(?:thinking|reasoning)[^{]*\{[^}]*(?:linear-gradient|radial-gradient)/s,
    );
  });

  it('keeps chat actions compact and the send arrow visible in every state', () => {
    const detail = read('./styles/skill-detail.css');
    const creation = read('./styles/creation-workflows.css');
    const inspector = read('./styles/workspace-inspector.css');
    const agent = read('../agent-workspace/agent-workspace.css');

    // 发送箭头：空输入时也要看得见（浅主色底 + 主色箭头），有内容时主色底白色箭头。
    expect(detail).toMatch(
      /\.skill-test-composer button:disabled\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--primary\) 14%, var\(--card\)\);[^}]*color:\s*color-mix\(in srgb, var\(--primary\) 80%, transparent\);[^}]*opacity:\s*1/s,
    );
    expect(creation).toMatch(
      /\.skill-send-button:disabled\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--primary\) 14%, var\(--card\)\);[^}]*color:\s*color-mix\(in srgb, var\(--primary\) 80%, transparent\)/s,
    );
    // 创作输入框：附件在左，整理总结与发送箭头靠右。
    expect(creation).toMatch(
      /\.skill-composer-actions > \.skill-material-icon-button\s*\{[^}]*margin-right:\s*auto/s,
    );
    // 对话里的「编辑」很小、悬停/聚焦才出现；触屏常显。
    expect(detail).toMatch(
      /\.skill-message-edit-button\s*\{[^}]*min-height:\s*22px;[^}]*font-size:\s*11\.5px;[^}]*opacity:\s*0/s,
    );
    expect(detail).toMatch(
      /\.skill-user-message-row:hover \.skill-message-edit-button,[\s\S]*opacity:\s*1/s,
    );
    expect(detail).toMatch(
      /@media \(hover: none\)\s*\{[^}]*\.skill-message-edit-button\s*\{[^}]*opacity:\s*1/s,
    );
    // 「重新生成 / 改进这条回答」是安静的小文字按钮。
    expect(inspector).toMatch(
      /\.skill-answer-tools button,[\s\S]*?min-height:\s*26px;[^}]*padding:\s*3px 8px;[^}]*font-size:\s*12px/s,
    );
    // Agent 管理页的通用按钮样式不能泄漏到 Agent 对话（否则编辑/重新生成会变成大白按钮）。
    expect(agent).toContain(
      '.agent-workspace-panel:not(.is-chat-only) button {',
    );
    expect(agent).not.toMatch(/\.agent-workspace-panel button\s*\{/);
    // 顶栏：返回是安静的文字按钮，新建对话是浅主色小按钮。
    expect(agent).toMatch(
      /\.agent-chat-topbar \.agent-back-link\s*\{[^}]*color:\s*var\(--workspace-muted\);[^}]*font-size:\s*13px/s,
    );
    expect(agent).toMatch(
      /\.agent-chat-topbar \.agent-actions button\s*\{[^}]*height:\s*34px;[^}]*background:\s*color-mix\(in srgb, var\(--workspace-primary\) 10%, var\(--workspace-surface\)\);[^}]*color:\s*var\(--workspace-primary\)/s,
    );
  });

  it('keeps creation and Agent conversations as chat-first pages with sessions in the left sidebar', () => {
    const home = read('./styles/skill-home.css');
    const agent = read('../agent-workspace/agent-workspace.css');
    const portal = read('./styles/innoskill-portal.css');
    const page = read('../../pages/SkillFirstWorkspace.tsx');
    const panel = read('../agent-workspace/AgentWorkspacePanel.tsx');

    // 创作对话：不显示右侧摘要/进度面板；确认、生成、已保存都作为对话内卡片
    expect(home).toMatch(
      /\.skill-workspace-root\.is-creation-chat \.workspace-inspector\s*\{[^}]*display:\s*none/s,
    );
    expect(page).toContain("isCreationChat ? 'is-creation-chat' : ''");
    expect(page).not.toMatch(/const start = \(\n[\s\S]*?openInspector\(/);

    // Agent 对话：只显示对话页；侧栏列出 Agent 会话
    expect(agent).toMatch(
      /\.agent-workspace-page \.agent-workspace-panel\.is-chat-only\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(agent).toMatch(/\.agent-chat-topbar\s*\{[^}]*display:\s*flex/s);
    expect(agent).toMatch(
      /\.skill-main-stage\.is-agents:has\(\.agent-workspace-panel\.is-chat-only\)\s*\{[^}]*overflow:\s*hidden/s,
    );
    expect(portal).toContain('.isk-sidebar-history-list.is-agent-history');
    expect(panel).toContain('agent-workspace-panel is-chat-only');
    expect(panel).toContain('agent-chat-topbar');
    expect(page).toContain('onSelectAgentConversation');
    expect(page).toContain("view === 'debug'");
    expect(page).toContain('void openSkillDebugChat()');
    expect(page).not.toContain('navigateWorkspaceView(\'debug\'');
  });

  it('keeps the fixed sidebar shell, embeds Agent/Workflow as pages, and animates view changes motion-safely', () => {
    const shell = read('./styles/workspace-shell.css');
    const agent = read('../agent-workspace/agent-workspace.css');
    const page = read('../../pages/SkillFirstWorkspace.tsx');
    const app = read('../../App.tsx');

    // 主区切换：上移淡入；标签切换只淡入；尊重减少动效偏好
    expect(shell).toContain('@keyframes skill-view-in');
    expect(shell).toMatch(
      /\.skill-main-stage\s*\{[^}]*animation:\s*skill-view-in/s,
    );
    expect(shell).toMatch(
      /\.skill-home-tab-panel\s*\{[^}]*animation:\s*skill-fade-in/s,
    );
    expect(shell).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.skill-main-stage[\s\S]*animation:\s*none/s,
    );

    // 固定左栏：聚焦页不再改单列；Agent/工作流在主区内滚动
    expect(shell).not.toContain('.skill-workspace-root.is-focus-page {');
    expect(shell).toMatch(
      /\.skill-main-stage\.is-agents,\s*\.skill-main-stage\.is-workflow\s*\{[^}]*overflow-y:\s*auto/s,
    );

    // Agent 页面：不再叠第二根侧栏，列表改为顶部横向卡片行
    expect(agent).toContain('.agent-workspace-page .agent-workspace-panel');
    expect(agent).toMatch(
      /\.agent-workspace-page \.agent-workspace-panel\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(agent).toMatch(
      /\.agent-workspace-page \.agent-list\s*\{[^}]*flex-direction:\s*row/s,
    );
    expect(agent).not.toContain('.agent-workspace-embedded');
    expect(agent).toMatch(
      /\.agent-workspace-page \.agent-sidebar\s*\{[^}]*border-right:\s*0/s,
    );

    // 页面内切换：左栏始终渲染，Agent / 工作流 / 技能页都留在 /skills 工作台
    expect(page).not.toContain('isSkillFocusPage ? null :');
    expect(page).toContain('<AgentWorkspacePanel');
    expect(page).toContain('<WorkflowLibrary');
    expect(page).toContain('<WorkflowDemo');
    expect(page).not.toContain("navigate('/agents')");
    expect(page).not.toContain("navigate('/workflow')");
    expect(page).toContain("dispatchWorkspace({ type: 'navigate', view: 'agents' })");

    // 旧地址兼容：/agents 与 /workflow 重定向到带左栏的工作台
    expect(app).toContain('function WorkspaceSectionRedirect');
    expect(app).toContain('<WorkspaceSectionRedirect view="agents" />');
    expect(app).toContain('<WorkspaceSectionRedirect view="workflow" />');
  });
});
