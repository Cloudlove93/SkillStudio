import { useState, type ReactNode } from 'react';
import type { ArenaThread, GuidedCreationSession } from '@educlaw/shared';
import {
  BookOpen,
  Download,
  History,
  Home,
  Info,
  Layers3,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Settings,
} from 'lucide-react';
import { PRODUCT_NAME } from '../../lib/brand';
import { ThemeToggle } from '../theme-toggle';
import { SkillConversationList } from './SkillConversationList';
import { SkillContextMenu } from './SkillContextMenu';
import type { RepositorySkill } from './SkillRepositoryWorkspace';
import { getSessionName, type SkillMenuAction } from './SkillWorkspaceSidebar';

export type InnoSkillNavSection = 'home' | 'my-skills' | 'create';

type Props = {
  sessions: GuidedCreationSession[];
  selectedSessionId: string | null;
  activeSection: InnoSkillNavSection;
  collapsed: boolean;
  userName: string;
  isAdmin: boolean;
  skills: RepositorySkill[];
  activeSkillKey?: string | null;
  activeSkillName?: string | null;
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
  onSelectSkill: (skill: RepositorySkill) => void;
  onSkillAction: (skill: RepositorySkill, action: SkillMenuAction) => void;
  onConversationSelect?: (id: string) => void;
  onNewConversation?: () => void;
  onConversationRename?: (
    thread: ArenaThread,
    title: string,
  ) => Promise<void> | void;
  onConversationDelete?: (thread: ArenaThread) => Promise<void> | void;
  onAdmin: () => void;
  onLogout: () => void;
};

const statusLabel: Record<string, string> = {
  collecting: '待完善',
  ready_for_confirmation: '待确认',
  finalizing: '生成中',
  failed: '需重试',
};

export function InnoSkillSidebar(props: Props) {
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
  const generated = props.sessions.filter(
    (item) => item.status === 'completed',
  );
  const showConversations = Boolean(
    props.activeSkillName &&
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
          active={props.activeSection === 'my-skills'}
          icon={<BookOpen />}
          label="我的 Skill"
          onClick={() => props.onNavigate('my-skills')}
        />

        <span className="isk-sidebar-section-label">最近生成 Skill</span>
        {generated.slice(0, 5).map((item) => (
          <div
            className={`isk-sidebar-skill ${props.selectedSessionId === item.id ? 'is-active' : ''}`}
            key={item.id}
          >
            <button
              type="button"
              className="isk-sidebar-skill-main"
              onClick={() => props.onSelectGenerated(item)}
            >
              <Layers3 />
              <span>{getSessionName(item)}</span>
            </button>
          </div>
        ))}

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
                  <em className={`is-${draft.status}`}>
                    {statusLabel[draft.status] || '草稿'}
                  </em>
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

        {props.skills.length ? (
          <>
            <span className="isk-sidebar-section-label is-compact">
              最近调试 Skill
            </span>
            {props.skills.slice(0, 5).map((skill) => (
              <div
                className={`isk-sidebar-skill ${props.activeSkillKey === skill.key ? 'is-active' : ''}`}
                key={skill.key}
              >
                <button
                  type="button"
                  className="isk-sidebar-skill-main"
                  onClick={() => props.onSelectSkill(skill)}
                >
                  <Layers3 />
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
            ))}
          </>
        ) : null}

        {showConversations ? (
          <div className="isk-sidebar-current-skill">
            <span>当前 Skill</span>
            <strong>
              <Layers3 size={14} />
              {props.activeSkillName}
            </strong>
            <SkillConversationList
              conversations={props.conversations ?? []}
              selectedConversationId={props.selectedConversationId ?? null}
              runningConversationIds={props.conversationRunningIds}
              completedConversationIds={props.completedConversationIds}
              loading={props.conversationLoading ?? false}
              onConversationSelect={props.onConversationSelect!}
              onNewConversation={props.onNewConversation!}
              onRename={props.onConversationRename!}
              onDelete={props.onConversationDelete!}
            />
          </div>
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
            { id: 'overview', label: '查看详情', icon: Info },
            { id: 'versions', label: '版本管理', icon: History },
            { id: 'export', label: '导出 Skill', icon: Download },
            { id: 'rename', label: '重命名', icon: PencilLine },
            { id: 'remove', label: '从工作区移除', icon: LogOut },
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
            <button type="button" onClick={props.onLogout}>
              <LogOut size={14} />
              退出登录
            </button>
          </div>
        </details>
      </div>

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
            <h2>
              {draftDialog.mode === 'rename' ? '重命名草稿' : '删除这份草稿？'}
            </h2>
            {draftDialog.mode === 'rename' ? (
              <input
                autoFocus
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
              />
            ) : (
              <p>草稿及对应共创记录将被删除。</p>
            )}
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
