import { useState, type ReactNode } from 'react';
import type { ArenaThread, GuidedCreationSession } from '@educlaw/shared';
import {
  Bot,
  BookOpen,
  FilePlus2,
  GitBranch,
  Home,
  Scale,
  LogOut,
  MessageCircle,
  MessagesSquare,
  MessageSquareText,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Settings,
  Sparkles,
} from 'lucide-react';
import { PRODUCT_NAME } from '../../lib/brand';
import { PersonalKeyDialog } from '../settings/PersonalKeyDialog';
import { ThemeToggle } from '../theme-toggle';
import { SkillConversationList } from './SkillConversationList';
import { SkillContextMenu } from './SkillContextMenu';
import type { RepositorySkill } from './SkillRepositoryWorkspace';
import { getSessionName, type SkillMenuAction } from './SkillWorkspaceSidebar';

export type InnoSkillNavSection =
  | 'home'
  | 'agents'
  | 'my-skills'
  | 'workflow-library'
  | 'create';

export type AgentConversationSidebarItem = {
  agentId: string;
  agentName: string;
  thread: ArenaThread;
};

type Props = {
  sessions: GuidedCreationSession[];
  selectedSessionId: string | null;
  activeSection: InnoSkillNavSection | null;
  collapsed: boolean;
  userName: string;
  isAdmin: boolean;
  skills: RepositorySkill[];
  allRepositorySkills?: RepositorySkill[];
  activeSkillKey?: string | null;
  activeSkillName?: string | null;
  activeDebugSkillKey?: string | null;
  expandedDebugSkillKey?: string | null;
  expandedDebugSkillName?: string | null;
  expandedDebugConversations?: ArenaThread[];
  expandedDebugConversationLoading?: boolean;
  expandedDebugConversationRunningIds?: ReadonlySet<string>;
  expandedDebugCompletedConversationIds?: ReadonlySet<string>;
  conversations?: ArenaThread[];
  selectedConversationId?: string | null;
  conversationLoading?: boolean;
  conversationRunningIds?: ReadonlySet<string>;
  completedConversationIds?: ReadonlySet<string>;
  onToggle: () => void;
  onNavigate: (section: Exclude<InnoSkillNavSection, 'create'>) => void;
  onSelectDraft: (session: GuidedCreationSession) => void;
  onSelectGenerated: (session: GuidedCreationSession) => void;
  onRenameDraft: (
    session: GuidedCreationSession,
    displayName: string,
  ) => Promise<void>;
  onDeleteDraft: (session: GuidedCreationSession) => Promise<void>;
  onSelectSkill: (skill: RepositorySkill) => void | Promise<void>;
  onSkillAction: (skill: RepositorySkill, action: SkillMenuAction) => void;
  onConversationSelect?: (id: string) => void;
  onNewConversation?: () => void;
  onConversationRename?: (
    thread: ArenaThread,
    title: string,
  ) => Promise<void> | void;
  onConversationDelete?: (thread: ArenaThread) => Promise<void> | void;
  agentConversations?: AgentConversationSidebarItem[];
  selectedAgentConversationKey?: string | null;
  onSelectAgentConversation?: (item: AgentConversationSidebarItem) => void;
  onAdmin: () => void;
  onLogout: () => void;
};

const statusLabel: Record<string, string> = {
  collecting: '待完善',
  ready_for_confirmation: '待确认',
  finalizing: '生成中',
  failed: '需重试',
};

function draftMeta(session: GuidedCreationSession) {
  if (session.creation_source === 'structured' && session.structured_fields) {
    const completed = Object.values(session.structured_fields).filter(
      (value) => value.trim().length > 0,
    ).length;
    return `结构填写 · 已填写 ${completed}/7 项`;
  }
  return statusLabel[session.status] || '草稿';
}

export function InnoSkillSidebar(props: Props) {
  const [keySettingsOpen, setKeySettingsOpen] = useState(false);
  const [draftDialog, setDraftDialog] = useState<{
    mode: 'rename' | 'delete';
    session: GuidedCreationSession;
  } | null>(null);
  const [draftName, setDraftName] = useState('');
  const [busy, setBusy] = useState(false);
  const [skillMenu, setSkillMenu] = useState<{
    skill: RepositorySkill;
    anchor: HTMLButtonElement;
  } | null>(null);
  const drafts = props.sessions.filter(
    (item) => item.status !== 'completed' && item.status !== 'cancelled',
  );
  const generated = props.sessions
    .filter((item) => item.status === 'completed')
    .sort((left, right) => {
      const updatedAt = (session: GuidedCreationSession) => {
        if (session.package_id && session.skill_id) {
          const skill = props.allRepositorySkills?.find(
            (item) =>
              item.packageId === session.package_id &&
              item.skillId === session.skill_id,
          );
          if (skill?.updatedAt) return skill.updatedAt;
        }
        return session.updated_at;
      };
      return (
        new Date(updatedAt(right)).getTime() -
        new Date(updatedAt(left)).getTime()
      );
    });
  const generatedName = (session: GuidedCreationSession) =>
    (session.package_id && session.skill_id
      ? props.allRepositorySkills?.find(
          (skill) =>
            skill.packageId === session.package_id &&
            skill.skillId === session.skill_id,
        )?.name
      : null) || getSessionName(session);
  const selectedGeneratedSessionId = generated.some(
    (session) => session.id === props.selectedSessionId,
  )
    ? props.selectedSessionId
    : null;
  const activeDebugSkillKey = selectedGeneratedSessionId
    ? null
    : props.activeDebugSkillKey;
  const expandedDebugSkillKey =
    props.expandedDebugSkillKey !== undefined
      ? props.expandedDebugSkillKey
      : props.activeSkillKey;
  const panelSkillName =
    props.expandedDebugSkillName !== undefined
      ? props.expandedDebugSkillName
      : props.activeSkillName;
  const panelUsesExpandedData =
    props.expandedDebugSkillKey !== undefined &&
    props.expandedDebugSkillKey !== props.activeSkillKey;
  const panelConversations = panelUsesExpandedData
    ? props.expandedDebugConversations
    : props.conversations;
  const panelConversationLoading = panelUsesExpandedData
    ? props.expandedDebugConversationLoading
    : props.conversationLoading;
  const panelRunningIds = panelUsesExpandedData
    ? props.expandedDebugConversationRunningIds
    : props.conversationRunningIds;
  const panelCompletedIds = panelUsesExpandedData
    ? props.expandedDebugCompletedConversationIds
    : props.completedConversationIds;
  const showConversations = Boolean(
    panelSkillName &&
    expandedDebugSkillKey &&
    props.onConversationSelect &&
    props.onNewConversation &&
    props.onConversationRename &&
    props.onConversationDelete,
  );

  return (
    <aside
      className={`skill-sidebar isk-sidebar ${props.collapsed ? 'is-collapsed' : ''}`}
    >
      <div className="skill-sidebar-brand">
        <div className="skill-brand-title">
          <img src="/innoskill-logo.svg" alt="" />
          <strong>{PRODUCT_NAME}</strong>
        </div>
        <button
          type="button"
          className="skill-icon-button"
          onClick={props.onToggle}
          aria-label={props.collapsed ? '展开左侧栏' : '收起左侧栏'}
        >
          {props.collapsed ? (
            <PanelLeftOpen size={17} />
          ) : (
            <PanelLeftClose size={17} />
          )}
        </button>
      </div>

      <nav className="isk-sidebar-nav" aria-label="InnoSkill 主导航">
        <NavButton
          active={props.activeSection === 'home'}
          icon={<Home />}
          label="新建 Skill"
          onClick={() => props.onNavigate('home')}
        />
        <NavButton
          active={props.activeSection === 'agents'}
          icon={<Bot />}
          label="我的 Agent"
          onClick={() => props.onNavigate('agents')}
        />
        <NavButton
          active={props.activeSection === 'my-skills'}
          icon={<BookOpen />}
          label="技能库"
          onClick={() => props.onNavigate('my-skills')}
        />
        <NavButton
          active={props.activeSection === 'workflow-library'}
          icon={<GitBranch />}
          label="工作流库"
          onClick={() => props.onNavigate('workflow-library')}
        />

        {generated.length ? (
          <>
            <span className="isk-sidebar-section-label">
              <Sparkles size={16} aria-hidden="true" />
              <span>最近生成 Skill</span>
            </span>
            <div className="isk-sidebar-history-list is-generated-history">
              {generated.map((item) => (
                <div
                  className={`isk-sidebar-skill ${selectedGeneratedSessionId === item.id ? 'is-active' : ''}`}
                  key={item.id}
                >
                  <button
                    type="button"
                    className="isk-sidebar-skill-main"
                    onClick={() => props.onSelectGenerated(item)}
                  >
                    <FilePlus2 aria-hidden="true" />
                    <span>{generatedName(item)}</span>
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {drafts.length ? (
          <>
            <span className="isk-sidebar-section-label is-compact">
              未完成草稿
            </span>
            {drafts.slice(0, 4).map((draft) => (
              <div
                className={`isk-sidebar-draft ${props.selectedSessionId === draft.id ? 'is-active' : ''}`}
                key={draft.id}
              >
                <button
                  type="button"
                  className="skill-session-item"
                  onClick={() => props.onSelectDraft(draft)}
                >
                  <span>{getSessionName(draft)}</span>
                  <em className={`is-${draft.status}`}>{draftMeta(draft)}</em>
                </button>
                <details>
                  <summary aria-label={`${getSessionName(draft)} 更多操作`}>
                    <MoreHorizontal />
                  </summary>
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(getSessionName(draft));
                        setDraftDialog({ mode: 'rename', session: draft });
                      }}
                    >
                      重命名
                    </button>
                    <button
                      type="button"
                      className="is-danger"
                      onClick={() =>
                        setDraftDialog({ mode: 'delete', session: draft })
                      }
                    >
                      删除
                    </button>
                  </div>
                </details>
              </div>
            ))}
          </>
        ) : null}

        {props.skills.length || showConversations ? (
          <>
            <span className="isk-sidebar-section-label is-compact">
              <MessagesSquare size={16} aria-hidden="true" />
              <span>最近调试 Skill</span>
            </span>
            <div
              className={`isk-sidebar-history-list is-debug-history ${showConversations ? 'has-current-skill' : ''}`}
            >
              {props.skills.map((skill) => (
                <div key={skill.key}>
                  <div
                    className={`isk-sidebar-skill ${expandedDebugSkillKey === skill.key ? 'is-expanded' : ''} ${activeDebugSkillKey === skill.key ? 'is-active' : ''}`}
                  >
                    <button
                      type="button"
                      className="isk-sidebar-skill-main"
                      onClick={() => void props.onSelectSkill(skill)}
                    >
                      <MessageSquareText aria-hidden="true" />
                      <span>{skill.name}</span>
                    </button>
                    <button
                      type="button"
                      className="isk-sidebar-skill-more"
                      aria-label={`${skill.name} 更多操作`}
                      aria-expanded={skillMenu?.skill.key === skill.key}
                      onClick={(event) => {
                        event.stopPropagation();
                        const anchor = event.currentTarget;
                        setSkillMenu((current) =>
                          current?.skill.key === skill.key
                            ? null
                            : { skill, anchor },
                        );
                      }}
                    >
                      <MoreHorizontal />
                    </button>
                  </div>
                  {showConversations && expandedDebugSkillKey === skill.key ? (
                    <CurrentSkillPanel
                      activeSkillName={panelSkillName}
                      conversations={panelConversations}
                      selectedConversationId={props.selectedConversationId}
                      conversationLoading={panelConversationLoading}
                      conversationRunningIds={panelRunningIds}
                      completedConversationIds={panelCompletedIds}
                      onConversationSelect={props.onConversationSelect!}
                      onNewConversation={props.onNewConversation!}
                      onConversationRename={props.onConversationRename!}
                      onConversationDelete={props.onConversationDelete!}
                    />
                  ) : null}
                </div>
              ))}
              {showConversations &&
              !props.skills.some(
                (skill) => skill.key === expandedDebugSkillKey,
              ) ? (
                <CurrentSkillPanel
                  activeSkillName={panelSkillName}
                  conversations={panelConversations}
                  selectedConversationId={props.selectedConversationId}
                  conversationLoading={panelConversationLoading}
                  conversationRunningIds={panelRunningIds}
                  completedConversationIds={panelCompletedIds}
                  onConversationSelect={props.onConversationSelect!}
                  onNewConversation={props.onNewConversation!}
                  onConversationRename={props.onConversationRename!}
                  onConversationDelete={props.onConversationDelete!}
                />
              ) : null}
            </div>
          </>
        ) : null}

        {props.agentConversations?.length ? (
          <>
            <span className="isk-sidebar-section-label is-compact">
              <Bot size={16} aria-hidden="true" />
              <span>Agent 对话</span>
            </span>
            <div className="isk-sidebar-history-list is-agent-history">
              {props.agentConversations.map((item) => {
                const key = `${item.agentId}:${item.thread.id}`;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`skill-session-item isk-agent-conversation${props.selectedAgentConversationKey === key ? ' is-active' : ''}`}
                    onClick={() => props.onSelectAgentConversation?.(item)}
                  >
                    <span>{item.thread.title || '新对话'}</span>
                    <em>{item.agentName}</em>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        {props.isAdmin ? (
          <>
            <span className="isk-sidebar-section-label">管理</span>
            <NavButton
              icon={<Settings />}
              label="管理后台"
              onClick={props.onAdmin}
            />
          </>
        ) : null}
      </nav>

      {skillMenu ? (
        <SkillContextMenu
          anchor={skillMenu.anchor}
          ariaLabel={`${skillMenu.skill.name} 更多操作`}
          items={[
            { id: 'arena', label: '版本对比', icon: Scale },
            { id: 'rename', label: '重命名', icon: PencilLine },
            {
              id: 'remove',
              label: '从工作区移除',
              icon: LogOut,
              destructive: true,
              separatorBefore: true,
            },
          ]}
          onClose={() => setSkillMenu(null)}
          onSelect={(action) => {
            const selected = skillMenu.skill;
            setSkillMenu(null);
            props.onSkillAction(selected, action as SkillMenuAction);
          }}
        />
      ) : null}

      <div className="skill-sidebar-footer">
        <details className="skill-user-menu">
          <summary className="skill-user-row">
            <div className="skill-user-avatar">
              {props.userName.slice(0, 1).toUpperCase()}
            </div>
            <span className="skill-user-name">{props.userName}</span>
            <MoreHorizontal size={15} />
          </summary>
          <div className="skill-user-popover">
            <div>
              <span>外观</span>
              <ThemeToggle />
            </div>
            <button type="button" onClick={(event) => {
              event.currentTarget.closest("details")?.removeAttribute("open");
              setKeySettingsOpen(true);
            }}>
              <Settings size={14} />个人设置
            </button>
            <button type="button" onClick={props.onLogout}>
              <LogOut size={14} />
              退出登录
            </button>
          </div>
        </details>
      </div>

      {keySettingsOpen && <PersonalKeyDialog onClose={() => setKeySettingsOpen(false)} />}
      {draftDialog ? (
        <div
          className="skill-session-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy)
              setDraftDialog(null);
          }}
        >
          <form
            className="skill-session-dialog"
            role="dialog"
            aria-modal="true"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              try {
                if (draftDialog.mode === 'rename')
                  await props.onRenameDraft(
                    draftDialog.session,
                    draftName.trim(),
                  );
                else await props.onDeleteDraft(draftDialog.session);
                setDraftDialog(null);
              } finally {
                setBusy(false);
              }
            }}
          >
            <header className="skill-dialog-header">
              <h2>
                {draftDialog.mode === 'rename'
                  ? '重命名草稿'
                  : '删除这份草稿？'}
              </h2>
            </header>
            <div className="skill-dialog-body">
              {draftDialog.mode === 'rename' ? (
                <input
                  autoFocus
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                />
              ) : (
                <p>草稿及对应共创记录将被删除。</p>
              )}
            </div>
            <footer>
              <button type="button" onClick={() => setDraftDialog(null)}>
                取消
              </button>
              <button
                type="submit"
                className={
                  draftDialog.mode === 'delete'
                    ? 'is-destructive'
                    : 'is-primary'
                }
                disabled={
                  busy || (draftDialog.mode === 'rename' && !draftName.trim())
                }
              >
                {draftDialog.mode === 'rename' ? '保存' : '确认删除'}
              </button>
            </footer>
          </form>
        </div>
      ) : null}
    </aside>
  );
}

function NavButton({
  active = false,
  icon,
  label,
  badge,
  onClick,
}: {
  active?: boolean;
  icon: ReactNode;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`isk-nav-button ${active ? 'is-active' : ''}`}
      onClick={onClick}
    >
      <span>{icon}</span>
      <b>{label}</b>
      {badge ? <em>{badge} 待办</em> : null}
    </button>
  );
}

function CurrentSkillPanel({
  activeSkillName,
  conversations,
  selectedConversationId,
  conversationLoading,
  conversationRunningIds,
  completedConversationIds,
  onConversationSelect,
  onNewConversation,
  onConversationRename,
  onConversationDelete,
}: {
  activeSkillName?: string | null;
  conversations?: ArenaThread[];
  selectedConversationId?: string | null;
  conversationLoading?: boolean;
  conversationRunningIds?: ReadonlySet<string>;
  completedConversationIds?: ReadonlySet<string>;
  onConversationSelect: (id: string) => void;
  onNewConversation: () => void;
  onConversationRename: (
    thread: ArenaThread,
    title: string,
  ) => Promise<void> | void;
  onConversationDelete: (thread: ArenaThread) => Promise<void> | void;
}) {
  return (
    <div className="isk-sidebar-current-skill">
      <span>当前 Skill</span>
      <strong>
        <MessageCircle size={14} aria-hidden="true" />
        {activeSkillName}
      </strong>
      <SkillConversationList
        conversations={conversations ?? []}
        selectedConversationId={selectedConversationId ?? null}
        runningConversationIds={conversationRunningIds}
        completedConversationIds={completedConversationIds}
        loading={conversationLoading ?? false}
        onConversationSelect={onConversationSelect}
        onNewConversation={onNewConversation}
        onRename={onConversationRename}
        onDelete={onConversationDelete}
      />
    </div>
  );
}
