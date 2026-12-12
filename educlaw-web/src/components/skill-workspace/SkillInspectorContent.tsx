import type {
  GuidedCreationSessionDetail,
  GuidedEducationDimension,
  SkillVersionDetail,
} from '@educlaw/shared';
import {
  GUIDED_EDUCATION_LABELS,
  recordedAdaptiveRequirements,
} from '@educlaw/shared';
import { lazy, Suspense } from 'react';
import { Check, ChevronRight, GitBranch, Sparkles } from 'lucide-react';
import type { AnswerOptimizationSelection } from './answer-optimization-selection';
import {
  deriveGuidedCreationProgress,
  type GuidedDimensionStatus,
} from './guided-creation-progress';
import type { SkillWorkspaceView } from './skill-workspace-state';
import type { InspectorDescriptor } from './workspace-inspector-state';
import { getSkillVersionSourceLabel } from './skill-version-source';

const SkillAnswerOptimizationPanel = lazy(() =>
  import('./SkillAnswerOptimizationPanel').then((module) => ({
    default: module.SkillAnswerOptimizationPanel,
  })),
);

const guidedDimensionStatusLabels: Record<GuidedDimensionStatus, string> = {
  confirmed: '已确认',
  pending: 'AI 已整理，待确认',
  conflicted: '需要澄清',
  missing: '等待补充',
};

type Props = {
  descriptor: InspectorDescriptor | null;
  session: GuidedCreationSessionDetail | null;
  activeView: SkillWorkspaceView;
  versions: SkillVersionDetail[];
  currentVersionId: string | null;
  inspectedVersionId?: string | null;
  skill?: {
    name: string;
    description: string;
    updatedAt: string | null;
  } | null;
  versionsLoading?: boolean;
  onOpenVersionManager: () => void;
  token: string;
  answerOptimization: AnswerOptimizationSelection | null;
  onAnswerOptimizationSaved: (versionNumber: number) => void;
  onAnswerOptimizationRerun: (
    versionNumber: number,
    selection: AnswerOptimizationSelection,
  ) => void;
};

const fallbackTopics = [
  { key: 'positioning', title: '定位与目标', fields: ['roles', 'goal'] },
  { key: 'scenario', title: '使用场景', fields: ['usage_scenario'] },
  {
    key: 'input_output',
    title: '输入与输出',
    fields: ['input_contract', 'output_contract'],
  },
  {
    key: 'capability_flow',
    title: '能力与流程',
    fields: ['core_capabilities', 'workflow'],
  },
  {
    key: 'knowledge_boundary',
    title: '依据与边界',
    fields: ['knowledge_evidence', 'boundaries_permissions'],
  },
  {
    key: 'recovery_completion',
    title: '异常与完成标准',
    fields: ['exception_recovery', 'completion_evidence'],
  },
] as const;

const inspectorDateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function SkillInspectorContent(props: Props) {
  if (props.activeView === 'versions') {
    return <SkillVersionInformation {...props} />;
  }
  if (props.descriptor?.view === 'versions') {
    return <VersionSummary {...props} />;
  }
  if (props.descriptor?.view === 'optimization' && props.answerOptimization) {
    return (
      <Suspense
        fallback={
          <div className="skill-workspace-loading" role="status">
            正在打开优化建议…
          </div>
        }
      >
        <SkillAnswerOptimizationPanel
          token={props.token}
          selection={props.answerOptimization}
          onSaved={props.onAnswerOptimizationSaved}
          onRerun={props.onAnswerOptimizationRerun}
        />
      </Suspense>
    );
  }
  return (
    <ContextSummary
      session={props.session}
      activeView={props.activeView}
      versions={props.versions}
      currentVersionId={props.currentVersionId}
    />
  );
}

function SkillVersionInformation({
  skill,
  versions,
  currentVersionId,
  inspectedVersionId,
  versionsLoading,
}: Props) {
  if (versionsLoading) {
    return <p className="skill-context-muted">正在读取 Skill 信息…</p>;
  }
  const current = versions.find((version) => version.id === currentVersionId);
  const inspected = versions.find(
    (version) => version.id === inspectedVersionId,
  );
  const viewed = inspected ?? current;
  const activeVersionCount = versions.filter(
    (version) => version.status !== 'discarded',
  ).length;
  const latestVersionDate = versions.reduce<string | null>(
    (latest, version) => {
      if (!latest) return version.createdAt;
      return new Date(version.createdAt) > new Date(latest)
        ? version.createdAt
        : latest;
    },
    null,
  );
  const updatedAt = skill?.updatedAt ?? latestVersionDate;

  return (
    <div className="skill-context-scroll skill-version-information">
      <section className="skill-version-information-intro">
        <span>基本信息</span>
        <h3>{skill?.name || current?.skill.name || '未命名 Skill'}</h3>
        <p>
          {skill?.description || current?.skill.description || '暂无功能简介'}
        </p>
      </section>
      <dl className="skill-version-information-list">
        <div>
          <dt>当前使用版本</dt>
          <dd>{current ? `v${current.versionNumber}` : '暂无'}</dd>
        </div>
        <div>
          <dt>有效版本</dt>
          <dd>{activeVersionCount} 个</dd>
        </div>
        <div>
          <dt>历史记录</dt>
          <dd>{versions.length} 个版本</dd>
        </div>
        <div>
          <dt>最近更新</dt>
          <dd>
            {updatedAt
              ? inspectorDateTimeFormatter.format(new Date(updatedAt))
              : '暂无信息'}
          </dd>
        </div>
      </dl>
      <section className="skill-version-information-viewed">
        <span>{inspected ? '当前预览版本' : '默认查看版本'}</span>
        {viewed ? (
          <>
            <div>
              <strong>v{viewed.versionNumber}</strong>
              <em className={`is-${viewed.status}`}>
                {viewed.id === currentVersionId
                  ? '当前使用'
                  : viewed.status === 'discarded'
                    ? '已废弃'
                    : '历史版本'}
              </em>
            </div>
            <p>
              {getSkillVersionSourceLabel(viewed.source)} ·{' '}
              {inspectorDateTimeFormatter.format(new Date(viewed.createdAt))}
            </p>
            {viewed.note ? <small>{viewed.note}</small> : null}
          </>
        ) : (
          <p>当前 Skill 暂无可查看的版本。</p>
        )}
      </section>
    </div>
  );
}

function ContextSummary({
  session,
  activeView,
  versions,
  currentVersionId,
}: Pick<Props, 'session' | 'activeView' | 'versions' | 'currentVersionId'>) {
  if (activeView === 'run' || activeView === 'test' || activeView === 'arena') {
    const current = versions.find((item) => item.id === currentVersionId);
    const activeVersionCount = versions.filter(
      (version) => version.status !== 'discarded',
    ).length;
    return (
      <div className="skill-context-scroll skill-context-mode-summary">
        <section>
          <span>使用版本</span>
          <strong>{current ? `v${current.versionNumber}` : '当前版本'}</strong>
        </section>
        <section>
          <span>版本来源</span>
          <strong>
            {current ? getSkillVersionSourceLabel(current.source) : '—'}
          </strong>
        </section>
        <section>
          <span>创建时间</span>
          <strong>
            {current
              ? inspectorDateTimeFormatter.format(new Date(current.createdAt))
              : '—'}
          </strong>
        </section>
        <section>
          <span>版本总数</span>
          <strong>{activeVersionCount} 个有效版本</strong>
        </section>
        <section>
          <span>工作方式</span>
          <strong>
            {activeView === 'arena'
              ? '双版本对比'
              : activeView === 'test'
                ? '固定版本测试'
                : '固定版本运行'}
          </strong>
        </section>
        <section>
          <span>记录</span>
          <strong>服务端自动保存</strong>
        </section>
      </div>
    );
  }

  if (activeView === 'optimize') {
    const current = versions.find((item) => item.id === currentVersionId);
    return (
      <div className="skill-context-scroll skill-optimization-summary">
        <div className="skill-optimization-version">
          <span>优化目标</span>
          <strong>
            {current ? `Skill v${current.versionNumber}` : '当前 Skill'}
          </strong>
        </div>
        <section>
          <Sparkles size={14} />
          <div>
            <strong>对话确认修改</strong>
            <p>系统会先给出建议，只有明确采纳的修改才进入待保存列表。</p>
          </div>
        </section>
        <section>
          <GitBranch size={14} />
          <div>
            <strong>生成新版本</strong>
            <p>保存时创建新版本，当前版本和历史记录不会被覆盖。</p>
          </div>
        </section>
        <p className="skill-context-muted">
          待保存数量和保存按钮会出现在中间对话区底部。
        </p>
      </div>
    );
  }

  return <RequirementSummary session={session} />;
}

function RequirementSummary({
  session,
}: {
  session: GuidedCreationSessionDetail | null;
}) {
  if (!session) {
    return (
      <div className="skill-context-placeholder">
        <div className="skill-context-orb" />
        <p>开始描述后，这里会自动整理 Skill 的关键信息。</p>
      </div>
    );
  }

  if (session.adaptive_session_id) {
    const recorded = recordedAdaptiveRequirements(session.education_draft);
    const dimensions = Object.entries(GUIDED_EDUCATION_LABELS) as [
      GuidedEducationDimension,
      string,
    ][];
    return (
      <div className="skill-context-scroll">
        {Object.keys(recorded).length === 0 && (
          <p className="skill-context-muted">还没有明确的需求。</p>
        )}
        <div className="skill-guided-summary-dimensions is-adaptive">
          {dimensions.map(([dimension, label]) => {
            const requirement = recorded[dimension];
            return (
              <article
                key={dimension}
                className={requirement ? undefined : 'is-missing'}
              >
                <strong>{label}</strong>
                {requirement && <p>{requirement.content}</p>}
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  if (session.flow_version >= 3 || Boolean(session.education_draft)) {
    return <GuidedRequirementSummary session={session} />;
  }

  const sections =
    session.confirmation?.sections ??
    fallbackTopics.map((topic) => ({
      key: topic.key,
      title: topic.title,
      content: topic.fields
        .map((field) => session.draft[field] || '')
        .filter(Boolean)
        .join('\n'),
    }));
  const completedCount = Object.values(session.field_states).filter(
    (state) => state !== 'missing' && state !== 'conflicted',
  ).length;
  const totalCount = 11;

  return (
    <div className="skill-context-scroll">
      <div className="skill-context-progress">
        <div>
          <span>需求完整度</span>
          <strong>
            {completedCount}/{totalCount}
          </strong>
        </div>
        <div className="skill-context-progress-track">
          <span
            style={{
              width: `${Math.round((completedCount / totalCount) * 100)}%`,
            }}
          />
        </div>
      </div>
      <div className="skill-context-sections">
        {sections.map((section) => {
          const hasContent = Boolean(section.content.trim());
          return (
            <details key={section.key} open={hasContent}>
              <summary>
                <span className={hasContent ? 'is-complete' : ''}>
                  {hasContent ? (
                    <Check size={12} />
                  ) : (
                    <span className="skill-summary-dot" />
                  )}
                </span>
                <strong>{section.title}</strong>
                <ChevronRight size={14} />
              </summary>
              <p>{section.content || '等待补充'}</p>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function GuidedRequirementSummary({
  session,
}: {
  session: GuidedCreationSessionDetail;
}) {
  const progress = deriveGuidedCreationProgress(session);
  const progressPercent = Math.round(
    (progress.completedStepCount / progress.totalStepCount) * 100,
  );

  return (
    <div className="skill-context-scroll skill-guided-summary">
      <div className="skill-context-progress is-guided">
        <div>
          <span>需求完整度</span>
          <strong>
            已完成 {progress.completedStepCount}/{progress.totalStepCount}
          </strong>
        </div>
        <div
          className="skill-context-progress-track"
          role="progressbar"
          aria-label="需求共创完成进度"
          aria-valuemin={0}
          aria-valuemax={progress.totalStepCount}
          aria-valuenow={progress.completedStepCount}
        >
          <span style={{ width: `${progressPercent}%` }} />
        </div>
        <p>
          {progress.currentStepLabel
            ? `当前环节：${progress.currentStepLabel}`
            : progress.completedStepCount === progress.totalStepCount
              ? '五个共创环节均已确认'
              : '等待进入下一个共创环节'}
        </p>
      </div>

      <div className="skill-guided-summary-groups">
        {progress.steps.map((step, index) => (
          <section
            key={step.key}
            className={`skill-guided-summary-group is-${step.status}`}
            aria-current={
              progress.currentStep === step.key ? 'step' : undefined
            }
          >
            <header>
              <span className="skill-guided-summary-step-icon">
                {step.status === 'completed' ? <Check size={13} /> : index + 1}
              </span>
              <div>
                <strong>{step.label}</strong>
                <small>
                  已确认 {step.confirmedDimensionCount}/{step.dimensions.length}
                </small>
              </div>
            </header>
            <div className="skill-guided-summary-dimensions">
              {step.dimensions.map((dimension) => (
                <article
                  key={dimension.key}
                  className={`is-${dimension.status}`}
                >
                  <div>
                    <strong>{dimension.label}</strong>
                    <span
                      className={`skill-guided-dimension-status is-${dimension.status}`}
                    >
                      {guidedDimensionStatusLabels[dimension.status]}
                    </span>
                  </div>
                  <p>{dimension.content || '尚未收集到相关内容'}</p>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function VersionSummary({
  versions,
  currentVersionId,
  versionsLoading,
  onOpenVersionManager,
}: Props) {
  return (
    <div className="skill-context-version-body">
      <div className="skill-context-scroll">
        {versionsLoading ? (
          <p className="skill-context-muted">正在读取版本…</p>
        ) : versions.length === 0 ? (
          <p className="skill-context-muted">当前 Skill 暂无可展示版本。</p>
        ) : (
          <div className="skill-context-version-list">
            {versions.slice(0, 8).map((version) => (
              <button
                key={version.id}
                type="button"
                onClick={onOpenVersionManager}
              >
                <span
                  className={
                    version.id === currentVersionId ? 'is-current' : ''
                  }
                >
                  v{version.versionNumber}
                </span>
                <div>
                  <strong>
                    {version.id === currentVersionId
                      ? '当前使用'
                      : version.note || '历史版本'}
                  </strong>
                  <small>
                    {inspectorDateTimeFormatter.format(
                      new Date(version.createdAt),
                    )}
                  </small>
                </div>
                <ChevronRight size={14} />
              </button>
            ))}
          </div>
        )}
      </div>
      <footer className="skill-context-footer">
        <button
          className="skill-primary-button"
          type="button"
          onClick={onOpenVersionManager}
        >
          打开完整版本管理
        </button>
      </footer>
    </div>
  );
}
