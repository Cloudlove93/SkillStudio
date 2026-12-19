import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type {
  ArenaRunSnapshot,
  ArenaThread,
  SkillVersionDetail,
} from '@educlaw/shared';
import type {
  SkillPinnedUpdate,
  SkillWorkspaceView,
} from './skill-workspace-state';
import type {
  AnswerOptimizationRerunRequest,
  AnswerOptimizationSelection,
} from './answer-optimization-selection';
import { ArrowLeft } from 'lucide-react';
import { liteApi } from '../../api/lite-api';
import { getConversationSurface } from './skill-conversation-list';
import { SkillHomeShell, type SkillHomeView } from './SkillHomeShell';
import { SkillContentWorkspace } from './SkillContentWorkspace';
import { SkillDebugWorkspace } from './SkillDebugWorkspace';
import { SkillManagementWorkspace } from './SkillManagementWorkspace';
import type { RepositorySkill } from './SkillRepositoryWorkspace';

const LegacyArenaHistory = lazy(() =>
  import('./LegacyArenaHistory').then((module) => ({
    default: module.LegacyArenaHistory,
  })),
);
const SkillArenaWorkspace = lazy(() =>
  import('./SkillArenaWorkspace').then((module) => ({
    default: module.SkillArenaWorkspace,
  })),
);
const SkillOptimizeWorkspace = lazy(() =>
  import('./SkillOptimizeWorkspace').then((module) => ({
    default: module.SkillOptimizeWorkspace,
  })),
);
const SkillRunWorkspace = lazy(() =>
  import('./SkillRunWorkspace').then((module) => ({
    default: module.SkillRunWorkspace,
  })),
);
const SkillVersionWorkspace = lazy(() =>
  import('./SkillVersionWorkspace').then((module) => ({
    default: module.SkillVersionWorkspace,
  })),
);

const needsLegacyHistory = (thread: ArenaThread) =>
  getConversationSurface(thread) === 'arena' ||
  (!thread.skillArenaConfig?.right && !!thread.skillArenaConfig?.left);

type DetailView = Extract<
  SkillWorkspaceView,
  | 'overview'
  | 'history'
  | 'debug'
  | 'run'
  | 'arena'
  | 'optimize'
  | 'versions'
  | 'settings'
>;

export type SkillDetailSelection = {
  packageId: string;
  skillId: string;
  name: string;
  description: string;
  updatedAt?: string;
  sections?: Array<{ key: string; title: string; content: string }>;
};

type Props = {
  token: string;
  skill: SkillDetailSelection;
  repositorySkill: RepositorySkill | null;
  view: DetailView;
  versions: SkillVersionDetail[];
  currentVersionId: string | null;
  currentPackageVersionId: string | null;
  versionsHasMore?: boolean;
  versionsLoadingMore?: boolean;
  onLoadMoreVersions?: () => Promise<void>;
  onOpenConversation: (threadId: string) => void;
  onStartConversation: (versionId: string) => void;
  runVersionRequest?: { requestId: number; versionId: string } | null;
  onRunVersionRequestHandled?: (requestId: number) => void;
  versionsLoading: boolean;
  onPublishUpdate: (update: SkillPinnedUpdate, autoOpen?: boolean) => void;
  onReloadVersions: () => Promise<void>;
  autoPreviewCurrentRequestId?: number | null;
  onAutoPreviewCurrentHandled?: (requestId: number) => void;
  onPreviewVersionChange?: (versionId: string | null) => void;
  onNavigate: (view: DetailView) => void;
  onBackToRepository: () => void;
  onAttachToAgent?: () => void;
  onRenameSkill: (
    skill: RepositorySkill,
    displayName: string,
  ) => Promise<void>;
  onDeleteSkill: (skill: RepositorySkill) => Promise<void>;
  onRunStateChange?: (
    running: boolean,
    threadId?: string | null,
    status?: ArenaRunSnapshot['status'],
  ) => void;
  onOptimizeAnswer: (selection: AnswerOptimizationSelection) => void;
  conversations: ArenaThread[];
  selectedConversationId: string | null;
  onConversationCreated: (thread: ArenaThread) => void;
  onConversationUpdated: (thread: ArenaThread) => void;
  answerRerunRequest?: AnswerOptimizationRerunRequest | null;
  onRerunHandled?: (requestId: string) => void;
};

export function SkillDetailWorkspace(props: Props) {
  const currentVersion = props.versions.find(
    (version) => version.id === props.currentVersionId,
  );
  const [selectedRunVersionId, setSelectedRunVersionId] = useState('');
  const runVersionRequest = props.runVersionRequest;
  const onRunVersionRequestHandled = props.onRunVersionRequestHandled;
  const onLoadMoreVersions = props.onLoadMoreVersions;
  const debugVersionLoadCount = useRef(-1);
  useEffect(() => {
    if (
      selectedRunVersionId &&
      !props.versions.some(
        (version) =>
          version.id === selectedRunVersionId && version.status === 'active',
      )
    ) {
      setSelectedRunVersionId('');
    }
  }, [props.currentVersionId, props.versions, selectedRunVersionId]);
  useEffect(() => {
    const request = runVersionRequest;
    if (!request) return;
    const requested = props.versions.find(
      (version) => version.id === request.versionId && version.status === 'active',
    );
    if (!requested) return;
    setSelectedRunVersionId(requested.id);
    onRunVersionRequestHandled?.(request.requestId);
  }, [runVersionRequest, props.versions, onRunVersionRequestHandled]);
  const requestedRunVersion = runVersionRequest
    ? props.versions.find(
        (version) =>
          version.id === runVersionRequest.versionId && version.status === 'active',
      )
    : undefined;
  const selectedRunVersion =
    requestedRunVersion ??
    props.versions.find(
      (version) =>
        version.id === selectedRunVersionId && version.status === 'active',
    ) ??
    (currentVersion?.status === 'active'
      ? currentVersion
      : props.versions.find((v) => v.status === 'active'));
  const selectedThread = props.conversations.find(
    (t) => String(t.id) === props.selectedConversationId,
  );
  const boundId = selectedThread?.skillArenaConfig?.right?.skillVersionId;
  const listedBoundVersion = props.versions.find((v) => v.id === boundId);
  const bindingKey = JSON.stringify([
    props.token,
    props.skill.packageId,
    props.skill.skillId,
    props.selectedConversationId,
  ]);
  const [binding, setBinding] = useState<{
    key: string;
    version?: SkillVersionDetail;
    thread?: ArenaThread;
    error?: string;
  } | null>(null);
  const [bindingRetry, setBindingRetry] = useState(0);
  useEffect(() => {
    if (
      !props.selectedConversationId ||
      listedBoundVersion ||
      (selectedThread && needsLegacyHistory(selectedThread))
    )
      return;
    let cancelled = false;
    setBinding(null);
    void (async () => {
      try {
        const thread =
          selectedThread ??
          (
            await liteApi.getArenaThreadDetail(
              props.token,
              props.skill.packageId,
              props.selectedConversationId!,
            )
          ).thread;
        if (needsLegacyHistory(thread)) {
          if (!cancelled) setBinding({ key: bindingKey, thread });
          return;
        }
        const id = thread.skillArenaConfig?.right?.skillVersionId;
        if (!id) throw new Error('无法确认本对话绑定的 Skill 版本');
        const version = await liteApi.getSkillVersionDetail(
          props.token,
          props.skill.packageId,
          id,
        );
        if (version.skillId !== props.skill.skillId)
          throw new Error('对话与当前 Skill 不匹配');
        if (!cancelled) setBinding({ key: bindingKey, version });
      } catch (error) {
        if (!cancelled)
          setBinding({
            key: bindingKey,
            error: error instanceof Error ? error.message : '对话版本加载失败',
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    bindingKey,
    bindingRetry,
    props.token,
    props.skill.packageId,
    props.skill.skillId,
    props.selectedConversationId,
    selectedThread,
    listedBoundVersion,
  ]);
  const boundVersion =
    listedBoundVersion ??
    (binding?.key === bindingKey ? binding.version : undefined);
  const resolvedThread =
    selectedThread ??
    (binding?.key === bindingKey ? binding.thread : undefined);
  const legacyComparison =
    !!resolvedThread && needsLegacyHistory(resolvedThread);
  const runVersion = props.selectedConversationId
    ? boundVersion
    : selectedRunVersion;
  const selectedRerun = useRef<string | null>(null);
  const homeView: SkillHomeView | null =
    ['overview', 'versions', 'history', 'debug', 'settings'].includes(props.view)
      ? (props.view as SkillHomeView)
      : null;
  useEffect(() => {
    if (
      props.view !== 'debug' ||
      props.versionsLoading ||
      props.versionsLoadingMore ||
      !props.versionsHasMore ||
      !onLoadMoreVersions ||
      debugVersionLoadCount.current === props.versions.length
    )
      return;
    debugVersionLoadCount.current = props.versions.length;
    void onLoadMoreVersions();
  }, [
    props.view,
    props.versions.length,
    props.versionsHasMore,
    props.versionsLoading,
    props.versionsLoadingMore,
    onLoadMoreVersions,
  ]);
  const openCurrentVersionDebug = () => {
    if (!currentVersion || currentVersion.status !== 'active') return;
    const latest = props.conversations.find(
      (thread) =>
        thread.skillArenaConfig?.right?.skillVersionId === currentVersion.id,
    );
    if (latest) props.onOpenConversation(String(latest.id));
    else props.onStartConversation(currentVersion.id);
  };
  useEffect(() => {
    const request = props.answerRerunRequest;
    if (
      !request ||
      request.selection.origin === 'arena' ||
      selectedRerun.current === request.requestId
    )
      return;
    const next = props.versions.find(
      (version) => version.versionNumber === request.versionNumber,
    );
    if (next && next.status === 'active') {
      selectedRerun.current = request.requestId;
      setSelectedRunVersionId(next.id);
    }
  }, [props.answerRerunRequest, props.versions, selectedRunVersionId]);

  return (
    <main className="skill-center skill-detail-workspace">
      <div
        className={`skill-detail-content${homeView ? ' is-skill-home' : ''}${props.view === 'run' ? ' is-standalone-run' : ''}`}
      >
        <Suspense
          fallback={
            <div className="skill-workspace-loading" role="status">
              正在打开功能…
            </div>
          }
        >
          {homeView ? (
            <SkillHomeShell
              skillName={props.skill.name}
              skillDescription={props.skill.description}
              updatedAt={props.skill.updatedAt}
              currentVersionNumber={currentVersion?.versionNumber ?? null}
              activeView={homeView}
              onNavigate={props.onNavigate}
              onBackToRepository={props.onBackToRepository}
            >
              {props.view === 'overview' ? (
                <SkillContentWorkspace
                  token={props.token}
                  packageId={props.skill.packageId}
                  skill={props.skill}
                  version={currentVersion ?? null}
                  currentPackageVersionId={props.currentPackageVersionId}
                  loading={props.versionsLoading}
                  embedded
                  onDebug={openCurrentVersionDebug}
                  onReload={props.onReloadVersions}
                  onVersionChanged={(message) =>
                    props.onPublishUpdate({
                      id: 'version-changed',
                      title: 'Skill 新版本已创建',
                      message,
                      actionLabel: '查看版本',
                    })
                  }
                />
              ) : null}
              {props.view === 'versions' ? (
                <SkillVersionWorkspace
                  token={props.token}
                  packageId={props.skill.packageId}
                  versions={props.versions}
                  currentVersionId={props.currentVersionId}
                  loading={props.versionsLoading}
                  currentPackageVersionId={props.currentPackageVersionId}
                  hasMore={props.versionsHasMore}
                  loadingMore={props.versionsLoadingMore}
                  onLoadMore={props.onLoadMoreVersions}
                  onReload={props.onReloadVersions}
                  onBackToRepository={props.onBackToRepository}
                  embedded
                  autoPreviewCurrentRequestId={props.autoPreviewCurrentRequestId}
                  onAutoPreviewCurrentHandled={props.onAutoPreviewCurrentHandled}
                  onPreviewVersionChange={props.onPreviewVersionChange}
                  onVersionChanged={(message) =>
                    props.onPublishUpdate({
                      id: 'version-changed',
                      title: '版本状态已更新',
                      message,
                      actionLabel: '查看版本',
                    })
                  }
                />
              ) : null}
              {props.view === 'debug' ? (
                <SkillDebugWorkspace
                  token={props.token}
                  packageId={props.skill.packageId}
                  versions={props.versions}
                  currentVersionId={props.currentVersionId}
                  conversations={props.conversations}
                  loading={props.versionsLoading}
                  hasMoreVersions={props.versionsHasMore}
                  loadingMoreVersions={props.versionsLoadingMore}
                  onLoadMoreVersions={props.onLoadMoreVersions}
                  onOpenConversation={props.onOpenConversation}
                  onNewConversation={props.onStartConversation}
                />
              ) : null}
              {props.view === 'settings' && props.repositorySkill ? (
                <SkillManagementWorkspace
                  token={props.token}
                  skill={props.repositorySkill}
                  onRename={props.onRenameSkill}
                  onDelete={props.onDeleteSkill}
                />
              ) : null}
              {props.view === 'settings' && !props.repositorySkill ? (
                <div className="skill-home-status is-empty" role="status">
                  当前 Skill 尚未同步到仓库，暂时无法管理。
                </div>
              ) : null}
            </SkillHomeShell>
          ) : null}
          {props.view === 'run' ? (
            <div className="skill-debug-run-page">
              <header className="skill-debug-run-toolbar">
                <button
                  type="button"
                  className="skill-text-button"
                  onClick={() => props.onNavigate('debug')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  返回调试会话
                </button>
                {props.onAttachToAgent ? (
                  <button type="button" onClick={props.onAttachToAgent}>
                    进入 Agent 工作区
                  </button>
                ) : (
                  <a
                    href={`/agents?skillId=${encodeURIComponent(props.skill.skillId)}&autochat=1`}
                  >
                    进入 Agent 工作区
                  </a>
                )}
                {props.selectedConversationId ? (
                  <span role="status">
                    {legacyComparison
                      ? '本对话保留创建时的固定版本'
                      : boundVersion
                        ? `本对话固定使用 v${boundVersion.versionNumber}${boundVersion.status === 'discarded' ? '（已废弃）' : ''}`
                        : '正在确认对话版本…'}
                  </span>
                ) : null}
                {binding?.key === bindingKey && binding.error ? (
                  <span role="alert">
                    {binding.error}
                    <button onClick={() => setBindingRetry((n) => n + 1)}>
                      重试
                    </button>
                  </span>
                ) : null}
                {!props.selectedConversationId ? (
                  <label className="skill-active-version skill-version-picker">
                    <span>调试版本</span>
                    <select
                      disabled={props.versionsLoading || !selectedRunVersion}
                      value={selectedRunVersion?.id ?? ''}
                      onChange={(event) => setSelectedRunVersionId(event.target.value)}
                    >
                      {props.versions
                        .filter((version) => version.status !== 'discarded')
                        .map((version) => (
                          <option value={version.id} key={version.id}>
                            v{version.versionNumber}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}
                {props.versionsHasMore ? (
                  <button
                    className="skill-text-button"
                    disabled={props.versionsLoadingMore}
                    onClick={() => void props.onLoadMoreVersions?.()}
                  >
                    {props.versionsLoadingMore ? '正在加载…' : '加载更多版本'}
                  </button>
                ) : null}
              </header>
              <div className="skill-debug-run-content">
                {legacyComparison && props.selectedConversationId ? (
                  <LegacyArenaHistory
                    token={props.token}
                    packageId={props.skill.packageId}
                    threadId={props.selectedConversationId}
                  />
                ) : (
                  <SkillRunWorkspace
                    token={props.token}
                    packageId={props.skill.packageId}
                    version={runVersion}
                    currentPackageVersionId={
                      props.currentPackageVersionId ?? undefined
                    }
                    onRunStateChange={props.onRunStateChange}
                    onOptimizeAnswer={props.onOptimizeAnswer}
                    selectedThreadId={props.selectedConversationId}
                    onThreadCreated={props.onConversationCreated}
                    onThreadUpdated={props.onConversationUpdated}
                    rerunRequest={props.answerRerunRequest}
                    onRerunHandled={props.onRerunHandled}
                  />
                )}
              </div>
            </div>
          ) : null}
          {props.view === 'arena' && legacyComparison && props.selectedConversationId ? (
            <LegacyArenaHistory
              token={props.token}
              packageId={props.skill.packageId}
              threadId={props.selectedConversationId}
            />
          ) : props.view === 'arena' ? (
            <div className="skill-arena-focus">
              <div className="skill-focus-topbar">
                <button
                  type="button"
                  className="skill-text-button"
                  onClick={() => props.onNavigate('overview')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  返回 Skill 主页
                </button>
                <button
                  type="button"
                  className="skill-text-button"
                  onClick={() => props.onNavigate('versions')}
                >
                  版本管理
                </button>
              </div>
              <div className="skill-arena-focus-body">
                <SkillArenaWorkspace
                  token={props.token}
                  packageId={props.skill.packageId}
                  versions={props.versions}
                  currentVersionId={props.currentVersionId}
                  currentPackageVersionId={props.currentPackageVersionId}
                  onOptimizeAnswer={props.onOptimizeAnswer}
                  onCompleted={() => undefined}
                  rerunRequest={props.answerRerunRequest}
                  onRerunHandled={props.onRerunHandled}
                />
              </div>
            </div>
          ) : null}
          {props.view === 'optimize' && (
            <SkillOptimizeWorkspace
              token={props.token}
              packageId={props.skill.packageId}
              version={currentVersion}
              onSaved={(versionNumber) => {
                void props.onReloadVersions();
                props.onPublishUpdate(
                  {
                    id: 'version-changed',
                    title: '优化版本已生成',
                    message: `修改已保存为 Skill v${versionNumber}，旧版本仍然保留。`,
                    actionLabel: '查看版本',
                  },
                  true,
                );
              }}
            />
          )}
        </Suspense>
      </div>
    </main>
  );
}
