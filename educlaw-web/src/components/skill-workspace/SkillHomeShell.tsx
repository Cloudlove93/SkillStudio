import { Fragment, useMemo, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  Clock3,
  History,
  PlayCircle,
  Settings2,
} from 'lucide-react';

export type SkillHomeView =
  | 'overview'
  | 'versions'
  | 'history'
  | 'debug'
  | 'settings';

type Props = {
  skillName: string;
  skillDescription?: string;
  updatedAt?: string;
  currentVersionNumber: number | null;
  activeView: SkillHomeView;
  onNavigate: (view: SkillHomeView) => void;
  onBackToRepository: () => void;
  children: ReactNode;
};

const navigationItems = [
  { view: 'overview' as const, label: 'Skill 内容', icon: BookOpenText },
  { view: 'versions' as const, label: '版本管理', icon: History },
  { view: 'history' as const, label: '创作记录', icon: Clock3 },
  { view: 'debug' as const, label: '使用与调试', icon: PlayCircle },
  { view: 'settings' as const, label: '管理设置', icon: Settings2 },
];

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatUpdatedAt(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dateFormatter.format(date);
}

export function SkillHomeShell({
  skillName,
  skillDescription,
  updatedAt,
  currentVersionNumber,
  activeView,
  onNavigate,
  onBackToRepository,
  children,
}: Props) {
  const formattedUpdatedAt = useMemo(() => formatUpdatedAt(updatedAt), [updatedAt]);

  return (
    <div className="skill-home-shell">
      <section
        className={`skill-home-main skill-primary-scroll-surface is-${activeView}`}
      >
        <div className="skill-home-page">
          <header className="skill-home-header">
            <button
              type="button"
              className="skill-home-back"
              onClick={onBackToRepository}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>返回 Skill 仓库</span>
            </button>
            <div className="skill-home-heading">
              <p className="skill-home-breadcrumb">
                <span>我的 Skill</span>
                <span aria-hidden="true">/</span>
                <strong title={skillName}>{skillName}</strong>
              </p>
              <div className="skill-home-title-row">
                <h1 title={skillName}>{skillName}</h1>
                <span className="skill-home-version-badge">
                  {currentVersionNumber == null
                    ? '暂无当前版本'
                    : `当前使用 v${currentVersionNumber}`}
                </span>
              </div>
              {skillDescription ? (
                <p className="skill-home-description">{skillDescription}</p>
              ) : null}
              {formattedUpdatedAt ? (
                <time dateTime={updatedAt}>最近更新于 {formattedUpdatedAt}</time>
              ) : null}
            </div>
          </header>

          <nav className="skill-home-tabs" aria-label="Skill 功能" role="tablist">
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const active = item.view === activeView;
              return (
                <Fragment key={item.view}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-current={active ? 'page' : undefined}
                    className={`skill-home-tab${active ? ' is-active' : ''}`}
                    onClick={() => onNavigate(item.view)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                </Fragment>
              );
            })}
          </nav>

          <div
            className="skill-home-tab-panel"
            role="tabpanel"
            key={activeView}
          >
            {children}
          </div>
        </div>
      </section>
    </div>
  );
}
