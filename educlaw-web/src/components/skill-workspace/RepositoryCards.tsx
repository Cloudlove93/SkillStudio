import type { GuidedCreationSession } from '@educlaw/shared';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Clock3,
} from 'lucide-react';
import { getSessionName } from './SkillWorkspaceSidebar';
import type { RepositorySkill } from './SkillRepositoryWorkspace';

const repositoryDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

export function RepositorySkillCard({
  skill,
  managing,
  selected,
  onOpen,
  onToggleSelection,
}: {
  skill: RepositorySkill;
  managing: boolean;
  selected: boolean;
  onOpen: () => void;
  onToggleSelection: () => void;
}) {
  const cardAction = managing ? onToggleSelection : onOpen;

  return (
    <article
      role="listitem"
      data-latest-version={skill.latestVersionNumber ?? ''}
      className={`skill-repository-card${selected ? ' is-selected' : ''}`}
    >
      <button
        type="button"
        className="skill-repository-card-main"
        aria-label={managing ? `选择${skill.name}` : `进入${skill.name}主页`}
        aria-pressed={managing ? selected : undefined}
        onClick={cardAction}
      >
        <span className="skill-repository-card-heading">
          <span className="skill-repository-card-icon" aria-hidden="true">
            <BookOpen size={18} />
          </span>
          {skill.latestVersionNumber === null ? (
            <span className="skill-repository-card-version">暂无正常版本</span>
          ) : null}
        </span>
        <strong>{skill.name}</strong>
        {skill.description ? (
          <span className="skill-repository-card-description">
            {skill.description}
          </span>
        ) : null}
        <span className="skill-repository-card-footer">
          <time dateTime={skill.updatedAt}>
            更新于 {repositoryDateFormatter.format(new Date(skill.updatedAt))}
          </time>
          <span className="skill-repository-card-open">
            {managing ? (selected ? '已选择' : '选择') : '进入主页'}
            {managing ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <ArrowUpRight size={15} aria-hidden="true" />
            )}
          </span>
        </span>
      </button>

      {managing ? (
        <label
          className="skill-repository-card-checkbox"
          onClick={(event) => event.stopPropagation()}
        >
          <input
            type="checkbox"
            name="selected-skill"
            value={skill.skillId}
            checked={selected}
            onChange={onToggleSelection}
            aria-label={`选择 ${skill.name}`}
          />
        </label>
      ) : null}
    </article>
  );
}

export function RepositoryDraftCard({
  session,
  onOpen,
}: {
  session: GuidedCreationSession;
  onOpen: () => void;
}) {
  const name = getSessionName(session);

  return (
    <article role="listitem" className="skill-repository-card is-draft">
      <button
        type="button"
        className="skill-repository-card-main"
        aria-label={`继续编辑${name}`}
        onClick={onOpen}
      >
        <span className="skill-repository-card-heading">
          <span className="skill-repository-card-icon" aria-hidden="true">
            <Clock3 size={18} />
          </span>
          <span className="skill-repository-card-status">未完成草稿</span>
        </span>
        <strong>{name}</strong>
        <span className="skill-repository-card-description">
          继续完善需求，完成后即可生成并保存到 Skill 仓库。
        </span>
        <span className="skill-repository-card-footer">
          <time dateTime={session.updated_at}>
            更新于{' '}
            {repositoryDateFormatter.format(new Date(session.updated_at))}
          </time>
          <span className="skill-repository-card-open">
            继续完善
            <ArrowUpRight size={15} aria-hidden="true" />
          </span>
        </span>
      </button>
    </article>
  );
}
