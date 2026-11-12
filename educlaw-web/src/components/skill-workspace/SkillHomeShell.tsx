import { Fragment, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  PlayCircle,
  Settings2,
} from 'lucide-react';

export type SkillHomeView = 'overview' | 'versions' | 'debug' | 'settings';

type Props = {
  skillName: string;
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

export function SkillHomeShell({
  skillName,
  currentVersionNumber,
  activeView,
  onNavigate,
  onBackToRepository,
  children,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`skill-home-shell${collapsed ? ' is-nav-collapsed' : ''}`}>
      <aside className="skill-home-nav" aria-label="Skill 专属导航">
        <div className="skill-home-nav-head">
          <button
            type="button"
            className="skill-home-back"
            onClick={onBackToRepository}
            title="返回 Skill 仓库"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>返回 Skill 仓库</span>
          </button>
          <button
            type="button"
            className="skill-home-nav-toggle"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? '展开 Skill 导航' : '收起 Skill 导航'}
            title={collapsed ? '展开 Skill 导航' : '收起 Skill 导航'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <div className="skill-home-identity">
          <strong title={skillName}>{skillName}</strong>
          <span>
            {currentVersionNumber == null
              ? '暂无当前版本'
              : `当前使用 v${currentVersionNumber}`}
          </span>
        </div>

        <nav className="skill-home-nav-list">
          {navigationItems.map((item) => {
            const Icon = item.icon;
            const unavailable = item.view === 'history';
            const active = item.view === activeView;
            return (
              <Fragment key={item.view}>
                {item.view === 'settings' ? (
                  <div className="skill-home-nav-separator" aria-hidden="true" />
                ) : null}
                <button
                  type="button"
                  className={`${active ? 'is-active' : ''}${unavailable ? ' is-unavailable' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  disabled={unavailable}
                  aria-label={collapsed ? item.label : undefined}
                  title={
                    unavailable
                      ? '创作记录即将接入'
                      : collapsed
                        ? item.label
                        : undefined
                  }
                  onClick={() => {
                    if (!unavailable) onNavigate(item.view);
                  }}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{item.label}</span>
                  {unavailable ? <small>待接入</small> : null}
                </button>
              </Fragment>
            );
          })}
        </nav>
      </aside>
      <section
        className={`skill-home-main skill-primary-scroll-surface is-${activeView}`}
      >
        {children}
      </section>
    </div>
  );
}
