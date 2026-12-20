import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import type {
  ArenaRunSnapshot,
  ArenaThread,
  GuidedCreationDocument,
  GuidedCreationSession,
  GuidedCreationSessionDetail,
  StructuredGuidedInput,
} from '@educlaw/shared';
import { toast } from 'sonner';
import { Menu, X } from 'lucide-react';
import { liteApi, type GuidedCreationSseEvent } from '../api/lite-api';
import { agentsApi } from '../api/agents';
import { useAuthStore } from '../stores/auth';
import { SkillImportDialog } from '../components/skill-workspace/SkillImportDialog';
import { SkillExportDialog } from '../components/skill-workspace/SkillExportDialog';
import { SkillRenameDialog } from '../components/skill-workspace/SkillRenameDialog';
import {
  isGuidedFinalizationStale,
  isInitialGuidedCreationRunVisible,
  isGuidedRunVisible,
} from '../components/skill-workspace/guided-creation-state';
import {
  createPendingGuidedMessage,
  type PendingGuidedMessage,
} from '../components/skill-workspace/guided-optimistic-message';
import { InspectorPortal } from '../components/skill-workspace/InspectorPortal';
import { SkillInspectorContent } from '../components/skill-workspace/SkillInspectorContent';
import { WorkspaceInspector } from '../components/skill-workspace/WorkspaceInspector';
import {
  WorkspaceInspectorProvider,
  useWorkspaceInspector,
} from '../components/skill-workspace/WorkspaceInspectorProvider';
import {
  type SkillCreateAction,
  type SkillCreateMode,
  type SkillMenuAction,
} from '../components/skill-workspace/SkillWorkspaceSidebar';
import {
  InnoSkillSidebar,
  type AgentConversationSidebarItem,
  type InnoSkillNavSection,
} from '../components/skill-workspace/InnoSkillSidebar';
import { SkillPinnedUpdate } from '../components/skill-workspace/SkillPinnedUpdate';
import type { SkillDetailSelection } from '../components/skill-workspace/SkillDetailWorkspace';
import type { RepositorySkill } from '../components/skill-workspace/SkillRepositoryWorkspace';
import {
  createSkillWorkspaceState,
  skillWorkspaceReducer,
  type SkillPinnedUpdate as SkillPinnedUpdateValue,
  type SkillWorkspaceView,
} from '../components/skill-workspace/skill-workspace-state';
import '../components/skill-workspace/skill-workspace.css';
import type {
  AnswerOptimizationRerunRequest,
  AnswerOptimizationSelection,
} from '../components/skill-workspace/answer-optimization-selection';
import { isSkillConversationThread } from '../components/skill-workspace/skill-conversation-list';
import { discoverActiveSkillRuns } from '../components/skill-workspace/discover-skill-runs';
import { useSkillVersions } from '../components/skill-workspace/use-skill-versions';
import { useSkillAnswerRerun } from '../components/skill-workspace/use-skill-answer-rerun';
import {
  readSkillConversationId,
  readGuidedDraftId,
  writeSkillConversationSearch,
  parseSkillWorkspaceSearch,
  writeSkillWorkspaceSearch,
} from '../components/skill-workspace/skill-workspace-url-state';
import {
  hasMultimodalResumeState,
  MULTIMODAL_RESUME_KEY,
} from '../components/skill-workspace/multimodal-guided-creation-state';
import {
  SkillCreationHome,
  type SkillCreationHomeProps,
} from '../components/skill-workspace/SkillCreationHome';
import {
  emptyStructuredSkillDraft,
  hasStructuredSkillInput,
  type StructuredSkillDraft,
} from '../components/skill-workspace/structured-skill-creation-state';
import {
  findLatestGuidedCreationForSkill,
  loadGuidedCreationHistory,
} from '../components/skill-workspace/guided-creation-history';

const MultimodalSkillCreationPanel = lazy(() =>
  import('../components/skill-workspace/MultimodalSkillCreationPanel').then(
    (module) => ({ default: module.MultimodalSkillCreationPanel }),
  ),
);
const AdaptiveSkillCreationEntry = lazy(() =>
  import('../components/skill-workspace/AdaptiveSkillCreationEntry').then(
    (module) => ({ default: module.AdaptiveSkillCreationEntry }),
  ),
);
const GuidedSkillCreationPanel = lazy(() =>
  import('../components/skill-workspace/GuidedSkillCreationPanel').then(
    (module) => ({ default: module.GuidedSkillCreationPanel }),
  ),
);
const SkillGenerationHistoryPanel = lazy(() =>
  import('../components/skill-workspace/SkillGenerationHistoryPanel').then(
    (module) => ({ default: module.SkillGenerationHistoryPanel }),
  ),
);
const DocumentSkillCreationPanel = lazy(() =>
  import('../components/skill-workspace/DocumentSkillCreationPanel').then(
    (module) => ({ default: module.DocumentSkillCreationPanel }),
  ),
);
const StructuredSkillCreationPanel = lazy(() =>
  import('../components/skill-workspace/StructuredSkillCreationPanel').then(
    (module) => ({ default: module.StructuredSkillCreationPanel }),
  ),
);
const SkillRepositoryWorkspace = lazy(() =>
  import('../components/skill-workspace/SkillRepositoryWorkspace').then(
    (module) => ({ default: module.SkillRepositoryWorkspace }),
  ),
);
const SkillDetailWorkspace = lazy(() =>
  import('../components/skill-workspace/SkillDetailWorkspace').then(
    (module) => ({ default: module.SkillDetailWorkspace }),
  ),
);
const AgentWorkspacePanel = lazy(() =>
  import('../components/agent-workspace/AgentWorkspacePanel').then(
    (module) => ({ default: module.AgentWorkspacePanel }),
  ),
);
const WorkflowDemo = lazy(() => import('./WorkflowDemo'));
const WorkflowLibrary = lazy(() => import('./WorkflowLibrary'));

type StreamError = { code: string; message: string; retryable: boolean };

const PORTAL_VIEWS = new Set<SkillWorkspaceView>([
  'home',
  'my-skills',
  'repository',
]);

function SkillWorkspaceLoadingState({ label }: { label: string }) {
  return (
    <div className="skill-workspace-loading" role="status" aria-live="polite">
      <span className="skill-workspace-loading-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function initialCreateMode(): SkillCreateMode {
  if (
    typeof localStorage !== 'undefined' &&
    hasMultimodalResumeState(localStorage.getItem(MULTIMODAL_RESUME_KEY))
  ) {
    return 'multimodal';
  }
  return 'conversation';
}

function createRequestId(prefix: string) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID)
    return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function SkillFirstWorkspace() {
  return (
    <WorkspaceInspectorProvider>
      <SkillFirstWorkspaceContent />
    </WorkspaceInspectorProvider>
  );
}

function SkillFirstWorkspaceContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialConversationId = useRef(
    readSkillConversationId(location.search),
  );
  const initialUrlState = useRef(parseSkillWorkspaceSearch(location.search));
  const token = useAuthStore((state) => state.token) || '';
  const user = useAuthStore((state) => state.user);
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const logout = useAuthStore((state) => state.logout);
  const {
    state: inspectorState,
    width: inspectorWidth,
    openInspector,
    closeInspector,
  } = useWorkspaceInspector();
  const [sessions, setSessions] = useState<GuidedCreationSession[]>([]);
  const [repositorySkills, setRepositorySkills] = useState<RepositorySkill[]>(
    [],
  );
  const [repositoryReady, setRepositoryReady] = useState(false);
  const [workspaceSkillKeys, setWorkspaceSkillKeys] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('educlaw:workspace-skills');
      return stored ? (JSON.parse(stored) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [session, setSession] = useState<GuidedCreationSessionDetail | null>(
    null,
  );
  const [generationHistory, setGenerationHistory] =
    useState<GuidedCreationSessionDetail | null>(null);
  const [pendingGuidedMessage, setPendingGuidedMessage] =
    useState<PendingGuidedMessage | null>(null);
  const [selectedRepositorySkill, setSelectedRepositorySkill] =
    useState<RepositorySkill | null>(null);
  const [sidebarRenameSkill, setSidebarRenameSkill] =
    useState<RepositorySkill | null>(null);
  const [exportSkill, setExportSkill] = useState<RepositorySkill | null>(null);
  const [versionPreviewRequest, setVersionPreviewRequest] = useState<{
    skillKey: string;
    requestId: number;
  } | null>(null);
  const [inspectedVersionId, setInspectedVersionId] = useState<string | null>(
    null,
  );
  const versionPreviewRequestId = useRef(0);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [documents, setDocuments] = useState<GuidedCreationDocument[]>([]);
  const [documentCreationFiles, setDocumentCreationFiles] = useState<File[]>(
    [],
  );
  const [search, setSearch] = useState(
    () => initialUrlState.current.repositoryQuery,
  );
  const [createMode, setCreateMode] =
    useState<SkillCreateMode>(initialCreateMode);
  const [creationMethodIndex, setCreationMethodIndex] = useState(0);
  const [documentCreationInstruction, setDocumentCreationInstruction] =
    useState('');
  const [structuredDraft, setStructuredDraft] = useState<StructuredSkillDraft>(
    emptyStructuredSkillDraft,
  );
  const [structuredDraftSessionId, setStructuredDraftSessionId] = useState<
    string | null
  >(null);
  const [structuredDraftRevision, setStructuredDraftRevision] = useState(0);
  const [structuredDraftSaveState, setStructuredDraftSaveState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const structuredDraftClientIdRef = useRef(
    createRequestId('structured-draft'),
  );
  const structuredDraftSaveTimerRef = useRef<number | null>(null);
  const structuredDraftSaveSequenceRef = useRef(0);
  const structuredDraftSavePromiseRef =
    useRef<Promise<GuidedCreationSessionDetail> | null>(null);
  const [multimodalCreationKey, setMultimodalCreationKey] = useState(0);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [agentConversations, setAgentConversations] = useState<
    AgentConversationSidebarItem[]
  >([]);
  const [agentUrlState, setAgentUrlState] = useState(() =>
    typeof window !== 'undefined' ? window.location.search : '',
  );
  const [agentsResetKey, setAgentsResetKey] = useState(0);
  const [workflowLibraryOpen, setWorkflowLibraryOpen] = useState(true);
  const [workflowPackageId, setWorkflowPackageId] = useState<
    string | undefined
  >();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [workspaceState, dispatchWorkspace] = useReducer(
    skillWorkspaceReducer,
    initialUrlState.current.view,
    createSkillWorkspaceState,
  );
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<string | null>(null);
  const [previews, setPreviews] = useState<
    Array<{ path: string; content: string }>
  >([]);
  const [error, setError] = useState<StreamError | null>(null);
  const [answerOptimization, setAnswerOptimization] =
    useState<AnswerOptimizationSelection | null>(null);
  const [answerRerunRequest, setAnswerRerunRequest] =
    useState<AnswerOptimizationRerunRequest | null>(null);
  const [conversations, setConversations] = useState<ArenaThread[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(() => initialConversationId.current);
  const [runVersionRequest, setRunVersionRequest] = useState<{
    requestId: number;
    versionId: string;
  } | null>(null);
  const runVersionRequestId = useRef(0);
  const [conversationLoading, setConversationLoading] = useState(false);
  const conversationLoadRef = useRef(0);
  const autoOpenLatestConversationRef = useRef(false);
  const [expandedDebugSkillKey, setExpandedDebugSkillKey] = useState<
    string | null
  >(null);
  const expandedDebugSkillKeyRef = useRef<string | null>(null);
  const [expandedDebugConversations, setExpandedDebugConversations] = useState<
    ArenaThread[]
  >([]);
  const [
    expandedDebugConversationLoading,
    setExpandedDebugConversationLoading,
  ] = useState(false);
  const [
    expandedDebugRunningConversationIds,
    setExpandedDebugRunningConversationIds,
  ] = useState<Set<string>>(new Set());
  const [
    expandedDebugCompletedConversationIds,
    setExpandedDebugCompletedConversationIds,
  ] = useState<Set<string>>(new Set());
  const expandedDebugConversationLoadRef = useRef(0);
  const [runningConversationIds, setRunningConversationIds] = useState<
    Set<string>
  >(new Set());
  const [completedConversationIds, setCompletedConversationIds] = useState<
    Set<string>
  >(new Set());
  const lastActionRef = useRef<(() => void) | null>(null);
  const selectedRef = useRef<string | null>(null);
  const openingSessionRef = useRef<{
    id: string;
    search: string;
  } | null>(null);
  const activeRunRef = useRef<string | null>(null);
  const activeSkill: SkillDetailSelection | null =
    selectedRepositorySkill ??
    // 创作对话里即使会话已完成，也留在对话中展示「已保存」卡片，不要被当成 Skill 页面。
    (workspaceState.activeView !== 'create' &&
    workspaceState.activeView !== 'home' &&
    session?.status === 'completed' &&
    session.package_id &&
    session.skill_id
      ? {
          packageId: session.package_id,
          skillId: session.skill_id,
          name: session.display_name?.trim() || '新建 Skill',
          /*
            session.education_draft?.educational_goal?.content?.trim() ||
            session.draft.goal ||
            '教育 Skill',
          */
          description:
            session.education_draft?.audience_context?.content?.trim() ||
            session.draft.roles ||
            '通过结构化流程完成教育场景任务',
          sections: session.confirmation?.sections,
        }
      : null);
  const activeSkillKey = activeSkill
    ? `${activeSkill.packageId}:${activeSkill.skillId}`
    : null;
  const activeSkillKeyRef = useRef(activeSkillKey);
  activeSkillKeyRef.current = activeSkillKey;
  useEffect(() => {
    const isDebugView = ['debug', 'run', 'test'].includes(
      workspaceState.activeView,
    );
    const nextSkillKey = isDebugView ? activeSkillKey : null;
    if (expandedDebugSkillKeyRef.current !== nextSkillKey) {
      expandedDebugSkillKeyRef.current = nextSkillKey;
      expandedDebugConversationLoadRef.current += 1;
      setExpandedDebugConversationLoading(false);
    }
    setExpandedDebugSkillKey(nextSkillKey);
  }, [activeSkillKey, workspaceState.activeView]);
  const repositoryRequestRef = useRef(0);
  const repositoryTokenRef = useRef(token);
  repositoryTokenRef.current = token;
  const {
    versions,
    currentVersionId,
    currentPackageVersionId,
    loading: versionsLoading,
    loadingMore: versionsLoadingMore,
    hasMore: versionsHasMore,
    reload: loadVersions,
    loadMore: loadMoreVersions,
  } = useSkillVersions(token, activeSkill?.packageId, activeSkill?.skillId);
  const visiblePendingGuidedMessage =
    pendingGuidedMessage?.sessionId === selectedSessionId
      ? pendingGuidedMessage
      : null;

  const replaceWorkspaceRoute = useCallback(
    (
      view: SkillWorkspaceView,
      skillKey: string | null,
      clearInspector = false,
      replace = false,
      guidedDraftId?: string,
    ) => {
      let baseSearch = location.search;
      if (clearInspector) {
        const params = new URLSearchParams(baseSearch);
        params.delete('inspector');
        params.delete('inspectorItem');
        baseSearch = params.toString() ? `?${params.toString()}` : '';
      }
      {
        // 离开 Agent / Skill 对话时清掉另一类对话的参数，避免把 Agent 会话 id 带到 Skill 对话里。
        const params = new URLSearchParams(baseSearch);
        let changed = false;
        for (const key of ['agentId', 'skillId', 'autochat']) {
          if (params.has(key)) {
            params.delete(key);
            changed = true;
          }
        }
        if (view !== 'run' && params.has('conversation')) {
          params.delete('conversation');
          changed = true;
        }
        if (changed) baseSearch = params.toString() ? `?${params.toString()}` : '';
      }
      const nextSearch = writeSkillWorkspaceSearch(baseSearch, {
        view,
        skillKey,
        repositoryQuery: search,
        guidedDraftId,
      });
      if (nextSearch === location.search) return;
      navigate(
        {
          pathname: location.pathname,
          search: nextSearch,
          hash: location.hash,
        },
        { replace },
      );
    },
    [location.hash, location.pathname, location.search, navigate, search],
  );

  const navigateWorkspaceView = useCallback(
    (
      view: SkillWorkspaceView,
      skillKey: string | null = activeSkillKey,
      clearInspector = false,
      replace = false,
      guidedDraftId?: string,
    ) => {
      const normalizedView = view === 'test' ? 'run' : view;
      dispatchWorkspace({ type: 'navigate', view: normalizedView });
      replaceWorkspaceRoute(
        normalizedView,
        skillKey,
        clearInspector,
        replace,
        guidedDraftId,
      );
    },
    [activeSkillKey, replaceWorkspaceRoute],
  );

  const handleWorkspaceSearch = useCallback(
    (value: string) => {
      setSearch(value);
      if (
        workspaceState.activeView !== 'repository' &&
        workspaceState.activeView !== 'my-skills'
      )
        return;
      const nextSearch = writeSkillWorkspaceSearch(location.search, {
        view: workspaceState.activeView,
        skillKey: null,
        repositoryQuery: value,
      });
      navigate(
        {
          pathname: location.pathname,
          search: nextSearch,
          hash: location.hash,
        },
        { replace: true },
      );
    },
    [
      location.hash,
      location.pathname,
      location.search,
      navigate,
      workspaceState.activeView,
    ],
  );

  useEffect(() => {
    selectedRef.current = selectedSessionId;
  }, [selectedSessionId]);

  const cancelOpeningSession = useCallback(() => {
    const openingSession = openingSessionRef.current;
    if (!openingSession) return;
    openingSessionRef.current = null;
    if (selectedRef.current !== openingSession.id) return;
    selectedRef.current = null;
    setSelectedSessionId(null);
    setSession(null);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        'educlaw:workspace-skills',
        JSON.stringify(workspaceSkillKeys),
      );
    } catch {
      // ignore persistence errors
    }
  }, [workspaceSkillKeys]);

  const publishUpdate = useCallback(
    (update: SkillPinnedUpdateValue, autoOpen = true) => {
      dispatchWorkspace({ type: 'publish-update', update });
      if (autoOpen) {
        openInspector({ owner: 'guided', view: 'summary', title: '需求摘要' });
      }
    },
    [openInspector],
  );

  const loadConversations = useCallback(async () => {
    const requestNo = ++conversationLoadRef.current;
    if (!activeSkill?.packageId || !activeSkill.skillId) {
      setConversations([]);
      if (!initialConversationId.current) setSelectedConversationId(null);
      setRunningConversationIds(new Set());
      setCompletedConversationIds(new Set());
      return [];
    }
    setRunningConversationIds(new Set());
    setCompletedConversationIds(new Set());
    setConversationLoading(true);
    try {
      const threads: ArenaThread[] = [];
      const seenCursors = new Set<string>();
      let cursor: string | undefined;
      for (let pageNumber = 0; pageNumber < 100; pageNumber += 1) {
        const page = await liteApi.listThreadPage(token, {
          packageId: activeSkill.packageId,
          skillId: activeSkill.skillId,
          cursor,
          limit: 100,
        });
        threads.push(...page.items);
        if (!page.nextCursor) break;
        if (seenCursors.has(page.nextCursor)) {
          throw new Error('对话分页游标重复，已停止加载');
        }
        seenCursors.add(page.nextCursor);
        cursor = page.nextCursor;
        if (pageNumber === 99) {
          throw new Error('对话数量过多，请稍后缩小加载范围');
        }
      }
      const next = threads
        .filter((thread) =>
          isSkillConversationThread(thread, activeSkill.skillId),
        )
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      if (requestNo !== conversationLoadRef.current) return;
      setConversations(next);
      const autoLatest = autoOpenLatestConversationRef.current;
      autoOpenLatestConversationRef.current = false;
      void discoverActiveSkillRuns(
        next.map((thread) => String(thread.id)),
        async (id) => {
          const { run } = await liteApi.recoverArenaRun(token, id);
          return run?.status === 'running' || run?.status === 'stopping';
        },
        (id) =>
          setRunningConversationIds((current) => new Set(current).add(id)),
        () => requestNo === conversationLoadRef.current,
      );
      if (autoLatest && next[0]) {
        setSelectedConversationId(String(next[0].id));
      } else {
        setSelectedConversationId((current) =>
          (current ?? initialConversationId.current) &&
          next.some(
            (thread) =>
              String(thread.id) === (current ?? initialConversationId.current),
          )
            ? (current ?? initialConversationId.current)
            : null,
        );
      }
      initialConversationId.current = null;
      return next;
    } catch (loadError) {
      toast.error(
        loadError instanceof Error ? loadError.message : '对话加载失败',
      );
      return [];
    } finally {
      if (requestNo === conversationLoadRef.current)
        setConversationLoading(false);
    }
  }, [activeSkill?.packageId, activeSkill?.skillId, token]);

  useEffect(() => {
    void loadConversations();
    return () => {
      conversationLoadRef.current += 1;
    };
  }, [loadConversations]);

  const loadExpandedDebugConversations = useCallback(
    async (skill: RepositorySkill) => {
      const requestNo = ++expandedDebugConversationLoadRef.current;
      setExpandedDebugConversationLoading(true);
      setExpandedDebugRunningConversationIds(new Set());
      setExpandedDebugCompletedConversationIds(new Set());
      try {
        const threads: ArenaThread[] = [];
        const seenCursors = new Set<string>();
        let cursor: string | undefined;
        for (let pageNumber = 0; pageNumber < 100; pageNumber += 1) {
          const page = await liteApi.listThreadPage(token, {
            packageId: skill.packageId,
            skillId: skill.skillId,
            cursor,
            limit: 100,
          });
          threads.push(...page.items);
          if (!page.nextCursor) break;
          if (seenCursors.has(page.nextCursor))
            throw new Error('对话分页游标重复，已停止加载');
          seenCursors.add(page.nextCursor);
          cursor = page.nextCursor;
          if (pageNumber === 99) throw new Error('对话数量过多，请稍后重试');
        }
        const next = threads
          .filter((thread) => isSkillConversationThread(thread, skill.skillId))
          .sort(
            (left, right) =>
              new Date(right.updatedAt).getTime() -
              new Date(left.updatedAt).getTime(),
          );
        if (requestNo !== expandedDebugConversationLoadRef.current) return;
        setExpandedDebugConversations(next);
        void discoverActiveSkillRuns(
          next.map((thread) => String(thread.id)),
          async (id) => {
            const { run } = await liteApi.recoverArenaRun(token, id);
            return run?.status === 'running' || run?.status === 'stopping';
          },
          (id) =>
            setExpandedDebugRunningConversationIds((current) =>
              new Set(current).add(id),
            ),
          () => requestNo === expandedDebugConversationLoadRef.current,
        );
        return next;
      } catch (loadError) {
        if (requestNo === expandedDebugConversationLoadRef.current) {
          setExpandedDebugConversations([]);
          toast.error(
            loadError instanceof Error ? loadError.message : '对话加载失败',
          );
        }
        return null;
      } finally {
        if (requestNo === expandedDebugConversationLoadRef.current)
          setExpandedDebugConversationLoading(false);
      }
    },
    [token],
  );

  const refreshRepository = useCallback(async () => {
    const request = ++repositoryRequestRef.current;
    const nextSkills: RepositorySkill[] = [];
    const visitedCursors = new Set<string>();
    let cursor: string | undefined;

    for (let pageNumber = 0; pageNumber < 100; pageNumber += 1) {
      const page = await liteApi.listRepositorySkills(token, {
        cursor,
        limit: 100,
      });
      nextSkills.push(
        ...page.items.map((skill) => ({
          key: `${skill.packageId}:${skill.id}`,
          packageId: skill.packageId,
          skillId: skill.id,
          name: skill.name,
          description: skill.description || skill.packageDescription,
          updatedAt: skill.updatedAt,
          latestVersionId: skill.latestVersionId,
          latestVersionNumber: skill.latestVersionNumber,
          currentVersionId: skill.currentVersionId,
          currentVersionNumber: skill.currentVersionNumber,
        })),
      );
      if (!page.nextCursor) break;
      if (visitedCursors.has(page.nextCursor)) {
        throw new Error('Skill 仓库分页游标重复，请刷新后重试');
      }
      visitedCursors.add(page.nextCursor);
      cursor = page.nextCursor;
      if (pageNumber === 99) {
        throw new Error('Skill 仓库数据量超出单次加载上限');
      }
    }
    if (
      request === repositoryRequestRef.current &&
      repositoryTokenRef.current === token
    ) {
      setRepositorySkills(nextSkills);
      setRepositoryReady(true);
    }
    return nextSkills;
  }, [token]);

  const reloadSkillVersions = useCallback(async () => {
    if (
      activeSkillKeyRef.current !== activeSkillKey ||
      repositoryTokenRef.current !== token
    )
      return;
    await Promise.all([
      loadVersions(),
      refreshRepository().catch((loadError) => {
        if (repositoryTokenRef.current === token)
          toast.error(
            loadError instanceof Error
              ? loadError.message
              : 'Skill 仓库加载失败',
          );
      }),
    ]);
  }, [activeSkillKey, token, loadVersions, refreshRepository]);

  const handleAnswerRerun = useSkillAnswerRerun(
    token,
    activeSkillKey,
    reloadSkillVersions,
    (versionNumber, selection) => {
      navigateWorkspaceView(selection.origin);
      if (selection.origin !== 'arena') setSelectedConversationId(null);
      setAnswerRerunRequest({
        requestId: createRequestId('rerun'),
        versionNumber,
        selection,
      });
    },
  );

  useEffect(() => {
    void refreshRepository().catch((loadError) => {
      toast.error(
        loadError instanceof Error ? loadError.message : 'Skill 仓库加载失败',
      );
    });
  }, [refreshRepository]);

  useEffect(() => {
    const route = parseSkillWorkspaceSearch(location.search);
    setSearch((current) =>
      current === route.repositoryQuery ? current : route.repositoryQuery,
    );
    if (!repositoryReady) return;

    const openingSession = openingSessionRef.current;
    if (openingSession) {
      const selectedOpeningSession = selectedRef.current === openingSession.id;
      const reachedCreateView = route.view === 'create' && !route.skillKey;
      if (selectedOpeningSession && reachedCreateView) {
        openingSessionRef.current = null;
      } else if (openingSession.search !== location.search) {
        cancelOpeningSession();
      } else if (route.skillKey) {
        return;
      }
    }

    if (route.skillKey) {
      const restoredSkill = repositorySkills.find(
        (skill) => skill.key === route.skillKey,
      );
      if (restoredSkill) {
        const preservedGenerationSession = sessions.find(
          (candidate) =>
            candidate.id === selectedRef.current &&
            candidate.status === 'completed' &&
            candidate.package_id === restoredSkill.packageId &&
            candidate.skill_id === restoredSkill.skillId,
        );
        setSelectedRepositorySkill((current) =>
          current?.key === restoredSkill.key ? current : restoredSkill,
        );
        setSession(null);
        setGenerationHistory(null);
        if (route.view !== 'optimize' || !preservedGenerationSession) {
          setSelectedSessionId(null);
          selectedRef.current = null;
        }
        const restoredView: SkillWorkspaceView =
          route.view === 'debug'
            ? 'run'
            : route.view === 'overview' ||
                route.view === 'run' ||
                route.view === 'test' ||
                route.view === 'arena' ||
                route.view === 'optimize' ||
                route.view === 'versions' ||
                route.view === 'settings'
              ? route.view
              : 'overview';
        if (route.view === 'debug') {
          // 旧的调试列表地址：直接打开该 Skill 最近一次对话。
          autoOpenLatestConversationRef.current = true;
          replaceWorkspaceRoute('run', route.skillKey, false, true);
        }
        dispatchWorkspace({ type: 'navigate', view: restoredView });
        return;
      }
    }

    setSelectedRepositorySkill(null);
    if (route.view === 'create') {
      // Explicit "new Skill" actions clear session state themselves. Route
      // synchronization must not erase a draft that openSession just loaded.
      dispatchWorkspace({ type: 'navigate', view: 'create' });
      return;
    }
    if (route.view === 'agents' || route.view === 'workflow') {
      setSession(null);
      setGenerationHistory(null);
      setSelectedSessionId(null);
      selectedRef.current = null;
      setPendingGuidedMessage(null);
      if (route.view === 'workflow') {
        setWorkflowLibraryOpen(true);
        setWorkflowPackageId(undefined);
      }
      dispatchWorkspace({ type: 'navigate', view: route.view });
      return;
    }
    if (PORTAL_VIEWS.has(route.view)) {
      setSession(null);
      setGenerationHistory(null);
      setSelectedSessionId(null);
      selectedRef.current = null;
      setPendingGuidedMessage(null);
      dispatchWorkspace({ type: 'navigate', view: route.view });
      return;
    }
    dispatchWorkspace({ type: 'navigate', view: 'repository' });
  }, [
    cancelOpeningSession,
    location.search,
    replaceWorkspaceRoute,
    repositoryReady,
    repositorySkills,
    sessions,
  ]);

  const refreshGuidedCreations = useCallback(async () => {
    const result = await liteApi.listGuidedCreations(token, { limit: 100 });
    setSessions(result.items);
    return result.items;
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    liteApi
      .listGuidedCreations(token, { limit: 100 })
      .then((result) => {
        if (!cancelled) setSessions(result.items);
      })
      .catch((loadError) => {
        if (!cancelled)
          toast.error(
            loadError instanceof Error ? loadError.message : '草稿加载失败',
          );
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const mergeSession = (next: GuidedCreationSession) => {
    setSessions((current) => {
      const filtered = current.filter((item) => item.id !== next.id);
      return [next, ...filtered].sort(
        (a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      );
    });
  };

  const saveStructuredDraftNow = async (
    nextDraft: StructuredSkillDraft,
    nextDocuments = documents,
    sessionId = structuredDraftSessionId,
    revisionNo = structuredDraftRevision,
  ) => {
    if (!hasStructuredSkillInput(nextDraft)) return null;
    const sequence = ++structuredDraftSaveSequenceRef.current;
    setStructuredDraftSaveState('saving');
    const request = liteApi.saveStructuredGuidedDraft(token, {
      session_id: sessionId,
      revision_no: revisionNo,
      client_draft_id: structuredDraftClientIdRef.current,
      structured_fields: nextDraft,
      documents: nextDocuments,
    });
    structuredDraftSavePromiseRef.current = request;
    try {
      const detail = await request;
      if (sequence !== structuredDraftSaveSequenceRef.current) return detail;
      setStructuredDraftSessionId(detail.id);
      setStructuredDraftRevision(detail.revision_no);
      setStructuredDraftSaveState('saved');
      mergeSession(detail);
      return detail;
    } catch (saveError) {
      if (sequence === structuredDraftSaveSequenceRef.current) {
        setStructuredDraftSaveState('error');
      }
      throw saveError;
    } finally {
      if (structuredDraftSavePromiseRef.current === request) {
        structuredDraftSavePromiseRef.current = null;
      }
    }
  };

  const scheduleStructuredDraftSave = (
    nextDraft: StructuredSkillDraft,
    nextDocuments = documents,
  ) => {
    if (structuredDraftSaveTimerRef.current !== null) {
      window.clearTimeout(structuredDraftSaveTimerRef.current);
    }
    if (!hasStructuredSkillInput(nextDraft)) {
      setStructuredDraftSaveState('idle');
      return;
    }
    setStructuredDraftSaveState('saving');
    structuredDraftSaveTimerRef.current = window.setTimeout(() => {
      structuredDraftSaveTimerRef.current = null;
      void saveStructuredDraftNow(nextDraft, nextDocuments).catch(
        (saveError) => {
          toast.error(
            saveError instanceof Error
              ? saveError.message
              : '草稿保存失败，请重试',
          );
        },
      );
    }, 700);
  };

  const flushStructuredDraftSave = async () => {
    if (structuredDraftSaveTimerRef.current !== null) {
      window.clearTimeout(structuredDraftSaveTimerRef.current);
      structuredDraftSaveTimerRef.current = null;
    }
    if (!hasStructuredSkillInput(structuredDraft)) return true;
    try {
      await saveStructuredDraftNow(structuredDraft, documents);
      return true;
    } catch (saveError) {
      toast.error(
        saveError instanceof Error ? saveError.message : '草稿保存失败，请重试',
      );
      return false;
    }
  };

  const resetStream = () => {
    setBusy(true);
    setPhase('understanding');
    setPreviews([]);
    setError(null);
  };

  const handleStreamEvent = (
    event: GuidedCreationSseEvent,
    runSessionId: string | null,
    runId: string,
    clientMessageId?: string,
  ) => {
    const isVisibleRun =
      isInitialGuidedCreationRunVisible(
        selectedRef.current,
        runSessionId,
        activeRunRef.current,
        runId,
      ) ||
      isGuidedRunVisible(
        selectedRef.current,
        runSessionId,
        activeRunRef.current ?? undefined,
        runId,
      );
    if (event.event === 'phase' && isVisibleRun) setPhase(event.data.phase);
    if (event.event === 'confirmation' && isVisibleRun) {
      // 实时同步右侧栏：LLM 完成维度提取后立即更新 session 草案
      mergeSession(event.data.session);
      setSession(event.data.session);
    }
    if (event.event === 'message' && isVisibleRun) {
      // 实时展示助手回复（在 done 之前先入列，避免消息闪断）
      setSession((current) => {
        if (!current) return current;
        const exists = current.messages?.some(
          (m) => m.id === event.data.message.id,
        );
        if (exists) return current;
        return {
          ...current,
          messages: [...(current.messages ?? []), event.data.message],
        };
      });
    }
    if (event.event === 'preview' && isVisibleRun) {
      setPreviews((current) => {
        const next = [...current];
        for (const file of event.data.files) {
          const index = next.findIndex((item) => item.path === file.path);
          if (index >= 0) next[index] = file;
          else next.push(file);
        }
        return next;
      });
    }
    if (event.event === 'error') {
      if (isVisibleRun) {
        setError(event.data);
        setBusy(false);
        setPhase(null);
      } else if (runSessionId) {
        void liteApi
          .getGuidedCreationDetail(token, { session_id: runSessionId })
          .then((detail) => {
            mergeSession(detail);
            toast.error(`${detail.draft.goal || 'Skill'} 生成失败，请稍后重试`);
          })
          .catch(() => undefined);
      }
    }
    if (event.event === 'done') {
      const next = event.data.session;
      if (clientMessageId) {
        setPendingGuidedMessage((current) =>
          current?.clientMessageId === clientMessageId ? null : current,
        );
      }
      mergeSession(next);
      if (next.status === 'completed') {
        void refreshRepository()
          .then((skills) => {
            const created = skills.find(
              (skill) =>
                skill.packageId === next.package_id &&
                skill.skillId === next.skill_id,
            );
            if (created && activeRunRef.current === runId) {
              setSelectedRepositorySkill(created);
            }
          })
          .catch(() => undefined);
      }
      if (isVisibleRun) {
        setBusy(false);
        setPhase(null);
        setSession(next);
        setSelectedSessionId(next.id);
        setDocuments(next.documents);
        if (next.status === 'completed') {
          // 留在对话里展示「已保存」卡片，不把老师推去另一个页面。
          navigateWorkspaceView(
            'create',
            null,
            false,
            false,
            next.adaptive_session_id ? next.id : undefined,
          );
          toast.success('Skill 已生成并保存');
        } else {
          navigateWorkspaceView(
            'create',
            null,
            false,
            false,
            next.adaptive_session_id ? next.id : undefined,
          );
        }
      } else if (next.status === 'completed' && next.skill_id) {
        toast.success('Skill 已生成完成，可在技能库中查看');
      }
    }
  };

  const runStream = async (
    run: (onEvent: (event: GuidedCreationSseEvent) => void) => Promise<void>,
    runSessionId: string | null,
    clientMessageId?: string,
  ) => {
    const runId = createRequestId('run');
    activeRunRef.current = runId;
    resetStream();
    try {
      await run((event) =>
        handleStreamEvent(event, runSessionId, runId, clientMessageId),
      );
    } catch (streamError) {
      if (activeRunRef.current !== runId) return;
      setBusy(false);
      setPhase(null);
      setError({
        code: 'NETWORK_ERROR',
        message:
          streamError instanceof Error ? streamError.message : '网络请求失败',
        retryable: true,
      });
    }
  };

  const start = (
    content: string,
    structured_fields?: StructuredGuidedInput,
    existingSessionId: string | null = null,
    existingRevisionNo = 0,
  ) => {
    setSelectedSessionId(existingSessionId);
    selectedRef.current = existingSessionId;
    setSelectedRepositorySkill(null);
    const clientMessageId = createRequestId('message');
    setPendingGuidedMessage(
      createPendingGuidedMessage(content, clientMessageId, existingSessionId),
    );
    // 将首次请求立即切到共创面板，先展示用户消息和运行状态。
    navigateWorkspaceView('create', null);
    const action = () =>
      runStream(
        (onEvent) =>
          existingSessionId
            ? liteApi.sendGuidedCreationMessageStream(
                token,
                {
                  session_id: existingSessionId,
                  revision_no: existingRevisionNo,
                  client_message_id: clientMessageId,
                  content,
                },
                onEvent,
              )
            : liteApi.startGuidedCreationStream(
                token,
                {
                  content,
                  client_message_id: clientMessageId,
                  documents,
                  ...(structured_fields ? { structured_fields } : {}),
                },
                onEvent,
              ),
        existingSessionId,
        clientMessageId,
      );
    lastActionRef.current = action;
    void action();
  };

  const submitStructuredDraft = async (
    content: string,
    fields: StructuredSkillDraft,
  ) => {
    try {
      const saved = await saveStructuredDraftNow(fields, documents);
      start(
        content,
        fields,
        saved?.id ?? structuredDraftSessionId,
        saved?.revision_no ?? structuredDraftRevision,
      );
    } catch (saveError) {
      toast.error(
        saveError instanceof Error ? saveError.message : '草稿保存失败，请重试',
      );
    }
  };

  const send = (content: string) => {
    if (!session) {
      start(content);
      return;
    }
    const sessionId = session.id;
    const clientMessageId = createRequestId('message');
    setPendingGuidedMessage(
      createPendingGuidedMessage(content, clientMessageId, sessionId),
    );
    const revisionNo = session.revision_no;
    const action = () =>
      runStream(
        (onEvent) =>
          liteApi.sendGuidedCreationMessageStream(
            token,
            {
              session_id: sessionId,
              revision_no: revisionNo,
              client_message_id: clientMessageId,
              content,
            },
            onEvent,
          ),
        sessionId,
        clientMessageId,
      );
    lastActionRef.current = action;
    void action();
  };

  const confirm = () => {
    if (!session) return;
    const sessionId = session.id;
    const requestId = createRequestId('finalize');
    const action = () =>
      runStream(
        (onEvent) =>
          liteApi.confirmGuidedCreationStream(
            token,
            {
              session_id: sessionId,
              revision_no: session.revision_no,
              request_id: requestId,
            },
            onEvent,
          ),
        sessionId,
      );
    lastActionRef.current = action;
    void action();
  };

  const summarize = async () => {
    if (!session) return false;
    const sessionId = session.id;
    const revisionNo = session.revision_no;
    const action = async () => {
      let summarized = false;
      await runStream(
        async (onEvent) => {
          let currentRevision = revisionNo;
          if (session.adaptive_session_id) {
            const latest = await liteApi.getGuidedCreationDetail(token, {
              session_id: sessionId,
            });
            if (selectedRef.current !== sessionId) return;
            currentRevision = latest.revision_no;
            mergeSession(latest);
            setSession(latest);
          }
          await liteApi.summarizeGuidedCreationStream(
            token,
            { session_id: sessionId, revision_no: currentRevision },
            (event) => {
              onEvent(event);
              if (event.event === 'done') {
                summarized = event.data.session.status === 'ready_for_confirmation';
              }
            },
          );
        },
        sessionId,
      );
      return summarized && selectedRef.current === sessionId;
    };
    lastActionRef.current = action;
    return action();
  };

  const openSession = async (summary: Pick<GuidedCreationSession, 'id'>) => {
    activeRunRef.current = null;
    setGenerationHistory(null);
    openingSessionRef.current = { id: summary.id, search: location.search };
    setPendingGuidedMessage(null);
    setSelectedRepositorySkill(null);
    setSelectedSessionId(summary.id);
    selectedRef.current = summary.id;
    setBusy(false);
    setError(null);
    setPhase(null);
    setPreviews([]);
    try {
      const detail = await liteApi.getGuidedCreationDetail(token, {
        session_id: summary.id,
      });
      if (selectedRef.current !== summary.id) return;
      setSession(detail);
      setDocuments(detail.documents);
      if (detail.creation_source === 'structured' && detail.structured_fields) {
        setCreateMode('manual');
        setStructuredDraft(detail.structured_fields);
        setStructuredDraftSessionId(detail.id);
        setStructuredDraftRevision(detail.revision_no);
        setStructuredDraftSaveState('saved');
      } else {
        setCreateMode('conversation');
      }
      if (detail.status === 'finalizing') {
        setBusy(true);
        setPhase('generating');
        const recoveryRequestId = createRequestId('finalize-recovery');
        lastActionRef.current = () =>
          runStream(
            (onEvent) =>
              liteApi.confirmGuidedCreationStream(
                token,
                {
                  session_id: detail.id,
                  revision_no: detail.revision_no,
                  request_id: recoveryRequestId,
                },
                onEvent,
              ),
            detail.id,
          );
      }
      if (detail.status === 'completed') {
        openingSessionRef.current = null;
        closeInspector({ force: true });
        navigateWorkspaceView(
          'create',
          null,
          true,
          false,
          detail.adaptive_session_id ? detail.id : undefined,
        );
        dispatchWorkspace({ type: 'dismiss-update' });
      } else {
        if (
          parseSkillWorkspaceSearch(location.search).view === 'create' &&
          !parseSkillWorkspaceSearch(location.search).skillKey
        ) {
          openingSessionRef.current = null;
        }
        navigateWorkspaceView(
          'create',
          null,
          false,
          false,
          detail.adaptive_session_id ? detail.id : undefined,
        );
      }
    } catch (loadError) {
      if (openingSessionRef.current?.id === summary.id)
        openingSessionRef.current = null;
      toast.error(
        loadError instanceof Error ? loadError.message : '内容加载失败',
      );
    }
  };

  const restoreGuidedDraft = useEffectEvent(() => {
    const id = readGuidedDraftId(location.search);
    if (id) {
      if (token && selectedRef.current !== id) void openSession({ id });
      return;
    }
    if (
      parseSkillWorkspaceSearch(location.search).view === 'create' &&
      session?.adaptive_session_id &&
      !openingSessionRef.current
    ) {
      // A browser Back to the blank creation URL must leave the linked draft.
      activeRunRef.current = null;
      selectedRef.current = null;
      setSelectedSessionId(null);
      setSession(null);
      setDocuments([]);
      setBusy(false);
      setError(null);
    }
  });
  useEffect(() => {
    restoreGuidedDraft();
  }, [location.search, token]);

  const applyAdaptiveGuidedDetail = (
    detail: GuidedCreationSessionDetail,
    visible: boolean,
  ) => {
    mergeSession(detail);
    if (!visible) return;
    const opening = selectedRef.current !== detail.id;
    selectedRef.current = detail.id;
    setSelectedSessionId(detail.id);
    setSelectedRepositorySkill(null);
    setCreateMode('conversation');
    setSession(detail);
    if (detail.status === 'completed' && detail.package_id && detail.skill_id) {
      // 保存完成仍留在创建对话里，由对话中的「已保存」卡片提供下一步入口。
      void refreshRepository()
        .then(() => {
          if (selectedRef.current !== detail.id) return;
          closeInspector({ force: true });
        })
        .catch(() => toast.error('Skill 已保存，仓库列表暂未同步。'));
    } else if (opening) {
      navigateWorkspaceView('create', null, false, false, detail.id);
    }
  };

  const openGenerationHistory = async (summary: GuidedCreationSession) => {
    cancelOpeningSession();
    activeRunRef.current = null;
    setPendingGuidedMessage(null);
    setSelectedRepositorySkill(null);
    setSession(null);
    setGenerationHistory(null);
    setSelectedSessionId(summary.id);
    selectedRef.current = summary.id;
    setBusy(false);
    setError(null);
    setPhase(null);
    setPreviews([]);
    closeInspector({ force: true });
    navigateWorkspaceView('create', null, true);
    try {
      const detail = await loadGuidedCreationHistory(summary, (payload) =>
        liteApi.getGuidedCreationDetail(token, payload),
      );
      if (selectedRef.current !== summary.id) return;
      setGenerationHistory(detail);
      setDocuments(detail.documents);
    } catch (loadError) {
      if (selectedRef.current === summary.id) {
        setSelectedSessionId(null);
        selectedRef.current = null;
      }
      toast.error(
        loadError instanceof Error ? loadError.message : '生成记录加载失败',
      );
    }
  };

  useEffect(() => {
    if (!session || session.status !== 'finalizing') return undefined;
    let cancelled = false;
    const poll = async () => {
      try {
        const detail = await liteApi.getGuidedCreationDetail(token, {
          session_id: session.id,
        });
        if (cancelled || selectedRef.current !== session.id) return;
        if (detail.status === 'finalizing') {
          if (isGuidedFinalizationStale(detail.updated_at)) {
            setBusy(false);
            setPhase(null);
            setError({
              code: 'FINALIZATION_STALE',
              message: '生成任务已中断，可以从当前草稿继续重试',
              retryable: true,
            });
          }
          return;
        }
        setSession(detail);
        setSessions((current) => [
          detail,
          ...current.filter((item) => item.id !== detail.id),
        ]);
        setBusy(false);
        setPhase(null);
        if (detail.status === 'completed') {
          setError(null);
          void refreshRepository().catch(() => undefined);
          navigateWorkspaceView(
            'run',
            detail.package_id && detail.skill_id
              ? `${detail.package_id}:${detail.skill_id}`
              : null,
          );
        } else if (detail.status === 'failed') {
          setError({
            code: String(detail.error?.code || 'FINALIZATION_FAILED'),
            message: String(detail.error?.message || '生成失败，可以重试'),
            retryable: true,
          });
        }
      } catch {
        // Keep the current view and try again on the next poll.
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 3_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [navigateWorkspaceView, refreshRepository, session, token]);

  const newSkill = async (
    mode: SkillCreateAction = 'conversation',
    options: {
      preserveDocuments?: boolean;
      documentInstruction?: string;
    } = {},
  ) => {
    if (mode === 'import') {
      setImportOpen(true);
      return;
    }
    if (!(await flushStructuredDraftSave())) return;
    setImportOpen(false);
    cancelOpeningSession();
    activeRunRef.current = null;
    setPendingGuidedMessage(null);
    setCreateMode(mode);
    setDocumentCreationInstruction(
      mode === 'document' ? (options.documentInstruction ?? '') : '',
    );
    if (mode === 'multimodal') {
      localStorage.removeItem(MULTIMODAL_RESUME_KEY);
      setMultimodalCreationKey((current) => current + 1);
    }
    setSession(null);
    setGenerationHistory(null);
    setSelectedRepositorySkill(null);
    setSelectedSessionId(null);
    selectedRef.current = null;
    if (!options.preserveDocuments) {
      setDocuments([]);
      setDocumentCreationFiles([]);
    }
    setStructuredDraft(emptyStructuredSkillDraft);
    setStructuredDraftSessionId(null);
    setStructuredDraftRevision(0);
    setStructuredDraftSaveState('idle');
    structuredDraftClientIdRef.current = createRequestId('structured-draft');
    setBusy(false);
    setPhase(null);
    setPreviews([]);
    setError(null);
    closeInspector({ force: true });
    navigateWorkspaceView('create', null, true);
    dispatchWorkspace({ type: 'dismiss-update' });
  };

  const openRepository = () => {
    cancelOpeningSession();
    setGenerationHistory(null);
    setSelectedSessionId(null);
    selectedRef.current = null;
    setVersionPreviewRequest(null);
    setInspectedVersionId(null);
    closeInspector({ force: true });
    navigateWorkspaceView('repository', null, true);
    dispatchWorkspace({ type: 'dismiss-update' });
  };

  const openPortalView = async (
    view: 'home' | 'my-skills',
    options: { flushStructuredDraft?: boolean } = {},
  ) => {
    if (
      view === 'home' &&
      options.flushStructuredDraft !== false &&
      !(await flushStructuredDraftSave())
    )
      return;
    cancelOpeningSession();
    activeRunRef.current = null;
    setPendingGuidedMessage(null);
    setSelectedRepositorySkill(null);
    setSession(null);
    setGenerationHistory(null);
    setSelectedSessionId(null);
    selectedRef.current = null;
    setDocuments([]);
    setDocumentCreationFiles([]);
    if (view === 'home') {
      ++structuredDraftSaveSequenceRef.current;
      setCreateMode('conversation');
      setCreationMethodIndex(0);
      setDocumentCreationInstruction('');
      setStructuredDraft(emptyStructuredSkillDraft);
      setStructuredDraftSessionId(null);
      setStructuredDraftRevision(0);
      setStructuredDraftSaveState('idle');
      structuredDraftClientIdRef.current = createRequestId('structured-draft');
    }
    setBusy(false);
    setPhase(null);
    setPreviews([]);
    setError(null);
    setSelectedConversationId(null);
    setVersionPreviewRequest(null);
    setInspectedVersionId(null);
    closeInspector({ force: true });

    setSearch('');
    dispatchWorkspace({ type: 'navigate', view });
    dispatchWorkspace({ type: 'dismiss-update' });

    const params = new URLSearchParams(location.search);
    params.delete('conversation');
    params.delete('inspector');
    params.delete('inspectorItem');
    const baseSearch = params.toString() ? `?${params.toString()}` : '';
    const nextSearch = writeSkillWorkspaceSearch(baseSearch, {
      view,
      skillKey: null,
      repositoryQuery: '',
    });
    if (nextSearch !== location.search) {
      navigate(
        {
          pathname: location.pathname,
          search: nextSearch,
          hash: location.hash,
        },
        { replace: true },
      );
    }
  };

  const renameSession = async (
    item: GuidedCreationSession,
    displayName: string,
  ) => {
    try {
      const renamed = await liteApi.renameGuidedCreation(token, {
        session_id: item.id,
        revision_no: item.revision_no,
        display_name: displayName,
      });
      mergeSession(renamed);
      if (selectedSessionId === item.id) setSession(renamed);
      toast.success('会话名称已更新');
    } catch (renameError) {
      toast.error(
        renameError instanceof Error ? renameError.message : '重命名失败',
      );
      throw renameError;
    }
  };

  const deleteSession = async (item: GuidedCreationSession) => {
    try {
      await liteApi.deleteGuidedCreation(token, {
        session_id: item.id,
        revision_no: item.revision_no,
      });
      setSessions((current) =>
        current.filter((candidate) => candidate.id !== item.id),
      );

      if (selectedSessionId === item.id) {
        activeRunRef.current = null;
        setPendingGuidedMessage(null);
        setSession(null);
        setGenerationHistory(null);
        setSelectedRepositorySkill(null);
        setSelectedSessionId(null);
        selectedRef.current = null;
        setDocuments([]);
        setBusy(false);
        setPhase(null);
        setPreviews([]);
        setError(null);
        if (item.status === 'completed') openRepository();
        else newSkill();
      }

      toast.success(
        item.status === 'completed' ? '会话已从最近使用中移除' : '草稿已删除',
      );
    } catch (deleteError) {
      toast.error(
        deleteError instanceof Error ? deleteError.message : '删除失败',
      );
      throw deleteError;
    }
  };

  const abandonStructuredDraft = async () => {
    if (structuredDraftSaveTimerRef.current !== null) {
      window.clearTimeout(structuredDraftSaveTimerRef.current);
      structuredDraftSaveTimerRef.current = null;
    }
    ++structuredDraftSaveSequenceRef.current;
    let sessionId = structuredDraftSessionId;
    let revisionNo = structuredDraftRevision;
    const pendingSave = structuredDraftSavePromiseRef.current;
    if (!sessionId && pendingSave) {
      try {
        const saved = await pendingSave;
        sessionId = saved.id;
        revisionNo = saved.revision_no;
      } catch {
        // A failed first save leaves no server draft to delete.
      }
    }
    if (sessionId) {
      await liteApi.deleteGuidedCreation(token, {
        session_id: sessionId,
        revision_no: revisionNo,
      });
      setSessions((current) =>
        current.filter((candidate) => candidate.id !== sessionId),
      );
    }
    setStructuredDraft(emptyStructuredSkillDraft);
    setStructuredDraftSessionId(null);
    setStructuredDraftRevision(0);
    setStructuredDraftSaveState('idle');
    structuredDraftClientIdRef.current = createRequestId('structured-draft');
    openPortalView('home', { flushStructuredDraft: false });
    toast.success('已放弃本次填写');
  };

  const touchWorkspaceSkill = (skillKey: string | null) => {
    if (!skillKey) return;
    setWorkspaceSkillKeys((keys) => [
      skillKey,
      ...keys.filter((key) => key !== skillKey),
    ]);
  };

  const handleConversationCreated = (thread: ArenaThread) => {
    touchWorkspaceSkill(activeSkillKey);
    setRunVersionRequest(null);
    setConversations((current) => [
      thread,
      ...current.filter((item) => item.id !== thread.id),
    ]);
    setSelectedConversationId(String(thread.id));
    setCompletedConversationIds((current) => {
      const next = new Set(current);
      next.delete(String(thread.id));
      return next;
    });
  };

  const handleConversationUpdated = (thread: ArenaThread) => {
    touchWorkspaceSkill(activeSkillKey);
    setConversations((current) => [
      thread,
      ...current.filter((item) => item.id !== thread.id),
    ]);
  };

  const handleConversationSelect = (
    id: string,
    skillKey: string | null = activeSkillKey,
  ) => {
    cancelOpeningSession();
    setRunVersionRequest(null);
    setSelectedConversationId(id);
    closeInspector({ force: true });
    navigateWorkspaceView('run', skillKey, true);
  };

  const handleConversationRunState = (
    running: boolean,
    threadId?: string | null,
    status?: ArenaRunSnapshot['status'],
  ) => {
    const id = threadId ?? selectedConversationId;
    if (!id) return;
    if (running) touchWorkspaceSkill(activeSkillKey);
    setRunningConversationIds((current) => {
      const next = new Set(current);
      if (running) next.add(id);
      else next.delete(id);
      return next;
    });
    setCompletedConversationIds((current) => {
      const next = new Set(current);
      if (!running && status === 'succeeded') next.add(id);
      else next.delete(id);
      return next;
    });
  };

  useEffect(() => {
    if (initialConversationId.current) return;
    // Agent / 工作流视图的 conversation 参数由各自页面维护，不能被 Skill 会话同步覆盖。
    if (
      workspaceState.activeView === 'agents' ||
      workspaceState.activeView === 'workflow'
    )
      return;
    // Let explicit view navigation commit before synchronizing its conversation.
    if (
      parseSkillWorkspaceSearch(location.search).view !==
      workspaceState.activeView
    )
      return;
    const next = writeSkillConversationSearch(
      location.search,
      selectedConversationId,
    );
    if (next !== location.search)
      navigate(
        { pathname: location.pathname, search: next, hash: location.hash },
        { replace: true },
      );
  }, [
    workspaceState.activeView,
    selectedConversationId,
    location.search,
    location.pathname,
    location.hash,
    navigate,
  ]);

  useEffect(() => {
    if (!runningConversationIds.size) return;
    let disposed = false;
    const timer = window.setInterval(() => {
      for (const id of runningConversationIds) {
        void liteApi
          .recoverArenaRun(token, id)
          .then(({ run }) => {
            if (
              disposed ||
              (run && (run.status === 'running' || run.status === 'stopping'))
            )
              return;
            setRunningConversationIds((current) => {
              const next = new Set(current);
              next.delete(id);
              return next;
            });
            if (run?.status === 'succeeded')
              setCompletedConversationIds((current) =>
                new Set(current).add(id),
              );
          })
          .catch(() => {});
      }
    }, 2000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [runningConversationIds, token]);

  const handleStartConversation = (
    versionId: string,
    skillKey: string | null = activeSkillKey,
  ) => {
    cancelOpeningSession();
    setSelectedConversationId(null);
    setRunVersionRequest({
      requestId: ++runVersionRequestId.current,
      versionId,
    });
    closeInspector({ force: true });
    navigateWorkspaceView('run', skillKey, true);
  };

  const handleNewConversation = (skillKey: string | null = activeSkillKey) => {
    const targetSkill = repositorySkills.find(
      (candidate) => candidate.key === skillKey,
    );
    const versionId =
      skillKey === activeSkillKey
        ? currentVersionId
        : targetSkill?.currentVersionId;
    if (!versionId) {
      toast.error('当前 Skill 暂无可调试版本');
      return;
    }
    handleStartConversation(versionId, skillKey);
  };

  const renameConversation = async (thread: ArenaThread, title: string) => {
    if (!activeSkill) return;
    const renamed = await liteApi.renameArenaThread(
      token,
      activeSkill.packageId,
      String(thread.id),
      title,
    );
    handleConversationUpdated(renamed);
  };

  const deleteConversation = async (thread: ArenaThread) => {
    if (!activeSkill) return;
    try {
      await liteApi.deleteArenaThread(
        token,
        activeSkill.packageId,
        String(thread.id),
      );
      setConversations((current) =>
        current.filter((item) => item.id !== thread.id),
      );
      setSelectedConversationId((current) =>
        current === String(thread.id) ? null : current,
      );
      setCompletedConversationIds((current) => {
        const next = new Set(current);
        next.delete(String(thread.id));
        return next;
      });
      setRunningConversationIds((current) => {
        const next = new Set(current);
        next.delete(String(thread.id));
        return next;
      });
      toast.success('对话已删除');
    } catch (deleteError) {
      toast.error(
        deleteError instanceof Error ? deleteError.message : '对话删除失败',
      );
    }
  };

  const activateRepositorySkill = (
    skill: RepositorySkill,
    preserveGenerationSession = false,
  ) => {
    cancelOpeningSession();
    activeRunRef.current = null;
    setPendingGuidedMessage(null);
    setSelectedRepositorySkill(skill);
    setRunVersionRequest(null);
    setSession(null);
    setGenerationHistory(null);
    if (!preserveGenerationSession) {
      setSelectedSessionId(null);
      selectedRef.current = null;
    }
    setDocuments([]);
    setBusy(false);
    setError(null);
    closeInspector({ force: true });
    setInspectedVersionId(null);
  };

  const openRepositorySkill = (skill: RepositorySkill) => {
    activateRepositorySkill(skill);
    setVersionPreviewRequest(null);
    navigateWorkspaceView('overview', skill.key, true);
    dispatchWorkspace({ type: 'dismiss-update' });
  };

  const openRecentDebugSkill = async (skill: RepositorySkill) => {
    expandedDebugSkillKeyRef.current = skill.key;
    setExpandedDebugSkillKey(skill.key);
    setExpandedDebugConversations([]);
    // 先拉会话再激活 Skill：激活会触发 expanded key 同步，抢在加载前会中断这次加载。
    const next = await loadExpandedDebugConversations(skill);
    if (expandedDebugSkillKeyRef.current !== skill.key) return;
    activateRepositorySkill(skill);
    setSelectedConversationId(null);
    setVersionPreviewRequest(null);
    dispatchWorkspace({ type: 'dismiss-update' });

    const latest = next?.[0];
    if (latest) {
      handleConversationSelect(String(latest.id), skill.key);
      return;
    }
    if (skill.currentVersionId) {
      handleStartConversation(skill.currentVersionId, skill.key);
      return;
    }
    navigateWorkspaceView('overview', skill.key, true);
    if (!next) toast.info('对话列表暂时不可用，已打开 Skill 主页');
    else toast.info('当前 Skill 暂无可调试版本');
  };

  const openSkillOptimization = (
    skill: RepositorySkill,
    generationSessionId: string | null = null,
  ) => {
    activateRepositorySkill(skill, Boolean(generationSessionId));
    if (generationSessionId) {
      setSelectedSessionId(generationSessionId);
      selectedRef.current = generationSessionId;
    }
    setVersionPreviewRequest(null);
    navigateWorkspaceView('optimize', skill.key, true);
    dispatchWorkspace({ type: 'dismiss-update' });
  };

  const openSkillGenerationHistory = async (skill: RepositorySkill) => {
    let summary = findLatestGuidedCreationForSkill(
      sessions,
      skill.packageId,
      skill.skillId,
    );
    if (!summary) {
      // 草稿很多时首屏 100 条可能全是草稿；创作记录按已完成记录再查一次。
      try {
        const completed = await liteApi.listGuidedCreations(token, {
          status: ['completed'],
          limit: 100,
        });
        summary = findLatestGuidedCreationForSkill(
          completed.items,
          skill.packageId,
          skill.skillId,
        );
      } catch {
        summary = null;
      }
    }
    if (!summary) {
      toast.info('暂无可用的创作记录');
      return;
    }
    await openGenerationHistory(summary);
  };

  const continueGenerationOptimization = async (
    generation: GuidedCreationSessionDetail,
  ) => {
    if (!generation.package_id || !generation.skill_id) return;
    const findSkill = (skills: RepositorySkill[]) =>
      skills.find(
        (skill) =>
          skill.packageId === generation.package_id &&
          skill.skillId === generation.skill_id,
      );
    const current = findSkill(repositorySkills);
    if (current) {
      openSkillOptimization(current, generation.id);
      return;
    }
    try {
      const skills = await refreshRepository();
      const skill = findSkill(skills);
      if (!skill) throw new Error('找不到对应的 Skill，可能已被移除');
      openSkillOptimization(skill, generation.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '打开优化功能失败');
    }
  };

  const openSkillVersions = (
    skill: RepositorySkill,
    previewCurrentVersion: boolean,
  ) => {
    activateRepositorySkill(skill);
    setVersionPreviewRequest(
      previewCurrentVersion
        ? { skillKey: skill.key, requestId: ++versionPreviewRequestId.current }
        : null,
    );
    navigateWorkspaceView('versions', skill.key, true);
    dispatchWorkspace({ type: 'dismiss-update' });
  };

  const openSkillArena = (skill: RepositorySkill) => {
    activateRepositorySkill(skill);
    setVersionPreviewRequest(null);
    navigateWorkspaceView('arena', skill.key, true);
    dispatchWorkspace({ type: 'dismiss-update' });
  };

  const openGeneratedSkill = async (skillId: string) => {
    try {
      const skills = await refreshRepository();
      const generated = skills.find((skill) => skill.skillId === skillId);
      if (generated) {
        openRepositorySkill(generated);
        return;
      }
      openRepository();
      toast.info('Skill 已生成，请在仓库中选择后试用');
    } catch (loadError) {
      openRepository();
      toast.error(
        loadError instanceof Error ? loadError.message : 'Skill 仓库同步失败',
      );
    }
  };

  const openSavedSkill = async (
    saved: { packageId: string; skillVersionId: string },
    view: 'overview' | 'optimize' = 'overview',
  ) => {
    try {
      const skills = await refreshRepository();
      const skill =
        skills.find((item) => item.packageId === saved.packageId) ??
        skills.find(
          (item) =>
            item.currentVersionId === saved.skillVersionId ||
            item.latestVersionId === saved.skillVersionId,
        );
      if (!skill) throw new Error('找不到刚生成的 Skill，请到技能库查看');
      activateRepositorySkill(skill);
      setVersionPreviewRequest(null);
      navigateWorkspaceView(view, skill.key, true);
      dispatchWorkspace({ type: 'dismiss-update' });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : '打开刚生成的 Skill 失败',
      );
      openRepository();
    }
  };

  const openSkillDebugChat = async () => {
    if (!activeSkill) return;
    const threads = await loadConversations();
    if (!threads) return;
    const latest = threads[0];
    if (latest) {
      handleConversationSelect(String(latest.id));
      return;
    }
    handleNewConversation();
  };

  const removeFromWorkspace = (skill: RepositorySkill) => {
    setWorkspaceSkillKeys((keys) => keys.filter((key) => key !== skill.key));
    if (selectedRepositorySkill?.key === skill.key) {
      setSelectedRepositorySkill(null);
      openPortalView('my-skills');
    }
  };

  const renameRepositorySkill = async (
    skill: RepositorySkill,
    displayName: string,
  ) => {
    const renamed = await liteApi.renameSkill(
      token,
      skill.packageId,
      skill.skillId,
      displayName,
    );
    const nextSkill: RepositorySkill = {
      ...skill,
      name: renamed.name,
      updatedAt: renamed.updatedAt,
    };
    setRepositorySkills((current) =>
      current.map((item) => (item.key === skill.key ? nextSkill : item)),
    );
    setSelectedRepositorySkill((current) =>
      current?.key === skill.key ? nextSkill : current,
    );
    toast.success('Skill 名称已更新');
  };

  const deleteRepositorySkills = async (skills: RepositorySkill[]) => {
    const skillIds = [...new Set(skills.map((skill) => skill.skillId))];
    const result = await liteApi.batchDeleteSkills(token, skillIds);
    const deletedSkillIds = new Set(result.deletedSkillIds);
    const deletedSkillKeys = new Set(
      skills
        .filter((skill) => deletedSkillIds.has(skill.skillId))
        .map((skill) => skill.key),
    );

    setRepositorySkills((current) =>
      current.filter((skill) => !deletedSkillIds.has(skill.skillId)),
    );
    setWorkspaceSkillKeys((current) =>
      current.filter((key) => !deletedSkillKeys.has(key)),
    );
    if (activeSkill && deletedSkillIds.has(activeSkill.skillId)) {
      setSelectedRepositorySkill(null);
      setSession(null);
      setSelectedSessionId(null);
      setConversations([]);
      setSelectedConversationId(null);
      navigateWorkspaceView('repository', null);
    }
    try {
      await Promise.all([refreshRepository(), refreshGuidedCreations()]);
    } catch {
      toast.error('Skill 已删除，但历史列表同步失败，请刷新页面');
    }
    toast.success(`已删除 ${result.deletedCount} 个 Skill`);
  };

  const handleSkillMenuAction = (
    skill: RepositorySkill,
    action: SkillMenuAction,
  ) => {
    if (action === 'remove') {
      removeFromWorkspace(skill);
      return;
    }
    if (action === 'rename') {
      setSidebarRenameSkill(skill);
      return;
    }
    if (action === 'arena') {
      openSkillArena(skill);
      return;
    }
    if (action === 'export') {
      setExportSkill(skill);
      return;
    }
    if (action === 'overview') {
      openRepositorySkill(skill);
      return;
    }
    if (action === 'versions') {
      openSkillVersions(skill, false);
      return;
    }
    openRepositorySkill(skill);
    if (action === 'open') return;
  };

  const addFiles = async (files: FileList) => {
    try {
      const parsed = await Promise.all(
        Array.from(files).slice(0, 10).map(readDocument),
      );
      setDocuments((current) => {
        const nextDocuments = [...current, ...parsed].slice(0, 10);
        if (createMode === 'manual') {
          scheduleStructuredDraftSave(structuredDraft, nextDocuments);
        }
        return nextDocuments;
      });
      toast.success(`已添加 ${parsed.length} 份参考材料`);
      return true;
    } catch (fileError) {
      toast.error(
        fileError instanceof Error ? fileError.message : '材料读取失败',
      );
      return false;
    }
  };

  const addCreationHomeFiles = async (files: FileList) => {
    const selectedFiles = Array.from(files).slice(0, 10);
    const added = await addFiles(files);
    if (!added) return;
    setDocumentCreationFiles((current) =>
      [...current, ...selectedFiles].slice(0, 10),
    );
  };

  const removeCreationHomeDocument = (index: number) => {
    setDocuments((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    );
    setDocumentCreationFiles((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    );
  };

  const importSkill = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      toast.error('请选择标准 Skill ZIP 文件');
      return;
    }
    setImportBusy(true);
    try {
      await liteApi.importPackage(token, file);
      await refreshRepository();
      toast.success('Skill 已导入并加入仓库');
      setImportOpen(false);
      openRepository();
    } catch (importError) {
      toast.error(
        importError instanceof Error ? importError.message : 'Skill 导入失败',
      );
    } finally {
      setImportBusy(false);
    }
  };

  const activeSkillName =
    repositorySkills.find((skill) => skill.key === activeSkillKey)?.name ||
    activeSkill?.name ||
    null;
  const expandedDebugSkill = expandedDebugSkillKey
    ? (repositorySkills.find((skill) => skill.key === expandedDebugSkillKey) ??
      null)
    : null;
  const workspaceSkills = workspaceSkillKeys
    .map((key) => repositorySkills.find((skill) => skill.key === key))
    .filter((skill): skill is RepositorySkill => Boolean(skill));
  const agentsView = workspaceState.activeView === 'agents';
  const workflowView = workspaceState.activeView === 'workflow';
  const isRepositoryView =
    workspaceState.activeView === 'repository' ||
    workspaceState.activeView === 'my-skills';
  const isCreationHome =
    workspaceState.activeView === 'home' ||
    (workspaceState.activeView === 'create' &&
      !activeSkill &&
      !session &&
      !generationHistory &&
      createMode === 'conversation' &&
      !visiblePendingGuidedMessage);
  const isCreationChat =
    workspaceState.activeView === 'create' && !isCreationHome;
  const selectedGeneratedSession = selectedSessionId
    ? sessions.find(
        (item) => item.id === selectedSessionId && item.status === 'completed',
      )
    : null;
  const isGenerationNavigation = Boolean(
    generationHistory ||
    (['create', 'optimize'].includes(workspaceState.activeView) &&
      selectedGeneratedSession),
  );
  const isDebugNavigation =
    ['debug', 'run', 'test'].includes(workspaceState.activeView) &&
    Boolean(activeSkill);
  const isIndependentWorkspaceNavigation =
    workspaceState.activeView === 'optimize' || isDebugNavigation;
  const selectedSidebarSessionId =
    isGenerationNavigation ||
    (workspaceState.activeView === 'create' && Boolean(session))
      ? selectedSessionId
      : null;
  const activeDebugSkillKey = isDebugNavigation ? activeSkillKey : null;
  const activeSidebarSection: InnoSkillNavSection | null = agentsView
    ? 'agents'
    : workflowView
      ? 'workflow-library'
      : isGenerationNavigation ||
          isIndependentWorkspaceNavigation ||
          selectedSidebarSessionId
        ? null
        : isRepositoryView || activeSkill
          ? 'my-skills'
          : workspaceState.activeView === 'create' || session
            ? 'create'
            : 'home';

  // 预取常用视图代码块：切换 Agent / Skill / 工作流时不再闪「正在打开工作区」。
  useEffect(() => {
    if (!repositoryReady) return;
    const timer = window.setTimeout(() => {
      void import('../components/agent-workspace/AgentWorkspacePanel');
      void import('../components/skill-workspace/SkillDetailWorkspace');
      void import('./WorkflowLibrary');
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [repositoryReady]);
  useEffect(() => {
    if (!workflowView) return;
    void import('./WorkflowDemo');
  }, [workflowView]);

  const loadAgentConversations = useCallback(async () => {
    try {
      const agents = await agentsApi.list(token);
      if (!agents.length) {
        setAgentConversations([]);
        return;
      }
      const groups = await Promise.all(
        agents.map(async (agent) => {
          try {
            const threads = await agentsApi.listConversations(
              token,
              agent.id,
            );
            return threads.map((thread) => ({
              agentId: agent.id,
              agentName: agent.name,
              thread,
            }));
          } catch {
            return [];
          }
        }),
      );
      const all = groups
        .flat()
        .sort(
          (left, right) =>
            new Date(right.thread.updatedAt).getTime() -
            new Date(left.thread.updatedAt).getTime(),
        );
      setAgentConversations(all.slice(0, 8));
    } catch {
      // 侧栏会话列表失败不影响主流程
    }
  }, [token]);

  useEffect(() => {
    void loadAgentConversations();
  }, [loadAgentConversations, location.search, workspaceState.activeView]);

  useEffect(() => {
    setAgentUrlState(location.search);
  }, [location.search]);

  const handleAgentConversationsChanged = useCallback(() => {
    setAgentUrlState(
      typeof window !== 'undefined' ? window.location.search : '',
    );
    void loadAgentConversations();
  }, [loadAgentConversations]);

  // Agent 页面内部用 replaceState 切换会话，因此优先用最新的 URL 快照。
  const agentUrlParams = new URLSearchParams(agentUrlState || location.search);
  const selectedAgentConversationKey =
    agentsView &&
    agentUrlParams.get('agentId') &&
    agentUrlParams.get('conversation')
      ? `${agentUrlParams.get('agentId')}:${agentUrlParams.get('conversation')}`
      : null;

  const detailView = (
    workspaceState.activeView === 'debug'
      ? 'run'
      : [
          'overview',
          'run',
          'arena',
          'optimize',
          'versions',
          'settings',
        ].includes(workspaceState.activeView)
        ? workspaceState.activeView
        : 'overview'
  ) as
    | 'overview'
    | 'run'
    | 'arena'
    | 'optimize'
    | 'versions'
    | 'settings';
  const currentRepositorySkill =
    repositorySkills.find((skill) => skill.key === activeSkillKey) ??
    selectedRepositorySkill;
  const isSkillHomeView =
    Boolean(activeSkill) &&
    (detailView === 'overview' ||
      detailView === 'versions' ||
      detailView === 'settings');
  // 左侧导航固定不动；概览 / 版本 / 设置 / 版本对比只收起右侧 inspector 轨。
  const isSkillFocusPage =
    Boolean(activeSkill) &&
    ['overview', 'versions', 'settings', 'arena'].includes(
      workspaceState.activeView,
    );
  const inspectorSkill = activeSkill
    ? {
        name: activeSkill.name,
        description: activeSkill.description,
        updatedAt:
          selectedRepositorySkill?.key === activeSkillKey
            ? selectedRepositorySkill.updatedAt
            : null,
      }
    : null;
  const handlePinnedAction = (update: SkillPinnedUpdateValue) => {
    if (update.id === 'version-changed') {
      closeInspector({ force: true });
      navigateWorkspaceView('versions', activeSkillKey, true);
      return;
    }
    if (update.id === 'skill-created') {
      navigateWorkspaceView('run');
      return;
    }
    openInspector({
      owner: activeSkill ? 'skill' : 'guided',
      view: 'summary',
      title: activeSkill ? '当前 Skill' : '需求摘要',
    });
  };

  const creationHomeProps: SkillCreationHomeProps = {
    documents,
    busy,
    onSend: send,
    onFiles: addCreationHomeFiles,
    onRemoveDocument: removeCreationHomeDocument,
    onOpenManual: () => newSkill('manual'),
    onOpenDocument: (instruction) => newSkill('document', {
      preserveDocuments: true,
      documentInstruction: instruction,
    }),
    onOpenImport: () => newSkill('import'),
    onOpenRepository: openRepository,
    selectedMethodIndex: creationMethodIndex,
    onSelectedMethodChange: setCreationMethodIndex,
  };
  const creationEntry = user ? (
    <AdaptiveSkillCreationEntry
      key={user.id}
      token={token}
      userId={user.id}
      home={creationHomeProps}
      guided={session?.adaptive_session_id ? session : null}
      onGuidedUpdate={applyAdaptiveGuidedDetail}
      summarizeGuided={summarize}
      guidedBusy={busy}
      guidedError={error}
      onGuidedRetry={() => lastActionRef.current?.()}
      repositorySkills={repositorySkills}
      onOpenRepository={() => {
        openRepository();
        void refreshRepository().catch((error) => {
          toast.error(error instanceof Error ? error.message : 'Skill 仓库同步失败');
        });
      }}
      onOpenSavedSkill={(saved) => void openSavedSkill(saved, 'overview')}
      onOptimizeSavedSkill={(saved) => void openSavedSkill(saved, 'optimize')}
    />
  ) : <SkillCreationHome {...creationHomeProps} />;

  return (
    <div
      className={`skill-workspace-root ${leftCollapsed ? 'is-left-collapsed' : ''} ${mobileNavOpen ? 'is-mobile-nav-open' : ''} ${inspectorState.open ? 'is-context-open' : ''} ${isCreationHome ? 'is-create-home' : ''} ${isSkillHomeView ? 'is-skill-home' : ''} ${isSkillFocusPage ? 'is-focus-page' : ''} ${agentsView || workflowView ? 'is-embedded-page' : ''} ${isCreationChat ? 'is-creation-chat' : ''}`}
      style={
        {
          '--skill-context-current':
            inspectorState.open && !isCreationChat
              ? `${inspectorWidth}px`
              : isSkillHomeView ||
                  isSkillFocusPage ||
                  agentsView ||
                  workflowView ||
                  isCreationChat
                ? '0px'
                : '46px',
        } as React.CSSProperties
      }
    >
      <button
        type="button"
        className="skill-mobile-nav-toggle"
        aria-label={mobileNavOpen ? '关闭导航菜单' : '打开导航菜单'}
        aria-expanded={mobileNavOpen}
        onClick={() => setMobileNavOpen((value) => !value)}
      >
        {mobileNavOpen ? (
          <X size={18} aria-hidden="true" />
        ) : (
          <Menu size={18} aria-hidden="true" />
        )}
      </button>
      <div
        className="skill-mobile-nav-backdrop"
        aria-hidden="true"
        onClick={() => setMobileNavOpen(false)}
      />
      <InnoSkillSidebar
        sessions={sessions}
        selectedSessionId={selectedSidebarSessionId}
        activeSection={activeSidebarSection}
        collapsed={leftCollapsed}
        userName={user?.username || '用户'}
        isAdmin={isAdmin}
        skills={workspaceSkills}
        allRepositorySkills={repositorySkills}
        activeSkillKey={activeSkillKey}
        activeSkillName={activeSkillName}
        activeDebugSkillKey={activeDebugSkillKey}
        expandedDebugSkillKey={expandedDebugSkillKey}
        expandedDebugSkillName={
          expandedDebugSkillKey === activeSkillKey
            ? activeSkillName
            : (expandedDebugSkill?.name ?? null)
        }
        expandedDebugConversations={expandedDebugConversations}
        expandedDebugConversationLoading={expandedDebugConversationLoading}
        expandedDebugConversationRunningIds={
          expandedDebugRunningConversationIds
        }
        expandedDebugCompletedConversationIds={
          expandedDebugCompletedConversationIds
        }
        conversations={conversations}
        selectedConversationId={selectedConversationId}
        conversationLoading={conversationLoading}
        conversationRunningIds={runningConversationIds}
        completedConversationIds={completedConversationIds}
        onToggle={() => setLeftCollapsed((value) => !value)}
        onNavigate={(section) => {
          setMobileNavOpen(false);
          if (section === 'agents') {
            closeInspector({ force: true });
            setAgentsResetKey((value) => value + 1);
            dispatchWorkspace({ type: 'navigate', view: 'agents' });
            const nextSearch = '?view=agents';
            if (location.search !== nextSearch) {
              navigate(
                {
                  pathname: location.pathname,
                  search: nextSearch,
                  hash: location.hash,
                },
                { replace: false },
              );
            } else if (
              typeof window !== 'undefined' &&
              window.location.search !== nextSearch
            ) {
              window.history.replaceState(
                window.history.state,
                '',
                `${location.pathname}${nextSearch}${location.hash}`,
              );
            }
            setAgentUrlState(nextSearch);
            return;
          }
          if (section === 'workflow-library') {
            closeInspector({ force: true });
            setWorkflowLibraryOpen(true);
            setWorkflowPackageId(undefined);
            dispatchWorkspace({ type: 'navigate', view: 'workflow' });
            const nextSearch = '?view=workflow';
            if (location.search !== nextSearch) {
              navigate(
                {
                  pathname: location.pathname,
                  search: nextSearch,
                  hash: location.hash,
                },
                { replace: false },
              );
            }
            return;
          }
          setWorkflowLibraryOpen(true);
          setWorkflowPackageId(undefined);
          void openPortalView(section);
        }}
        onSelectDraft={(item) => void openSession(item)}
        onSelectGenerated={(item) => void openSession(item)}
        onRenameDraft={renameSession}
        onDeleteDraft={deleteSession}
        onSelectSkill={openRecentDebugSkill}
        onSkillAction={handleSkillMenuAction}
        onConversationSelect={(id) =>
          handleConversationSelect(id, expandedDebugSkillKey ?? activeSkillKey)
        }
        onNewConversation={() =>
          handleNewConversation(expandedDebugSkillKey ?? activeSkillKey)
        }
        onConversationRename={renameConversation}
        onConversationDelete={deleteConversation}
        agentConversations={agentConversations}
        selectedAgentConversationKey={selectedAgentConversationKey}
        onSelectAgentConversation={(item) => {
          closeInspector({ force: true });
          setMobileNavOpen(false);
          navigate({
            pathname: location.pathname,
            search: `?view=agents&agentId=${encodeURIComponent(item.agentId)}&conversation=${encodeURIComponent(String(item.thread.id))}`,
            hash: location.hash,
          });
        }}
        onAdmin={() => navigate('/admin')}
        onLogout={logout}
      />
      <div className="skill-content-column">
        <div className="skill-main-column">
          <SkillPinnedUpdate
            update={workspaceState.pinnedUpdate}
            onAction={handlePinnedAction}
            onDismiss={() => dispatchWorkspace({ type: 'dismiss-update' })}
          />
          <div
            id="main-content"
            tabIndex={-1}
            className={`skill-main-stage ${isRepositoryView ? 'is-repository skill-primary-scroll-surface' : ''} ${agentsView ? 'is-agents skill-primary-scroll-surface' : ''} ${workflowView ? 'is-workflow skill-primary-scroll-surface' : ''}`}
            key={
              agentsView
                ? 'agents'
                : workflowView
                  ? `workflow-${workflowLibraryOpen ? 'library' : (workflowPackageId ?? 'new')}`
                  : isRepositoryView
                    ? 'my-skills'
                    : activeSkill
                      ? `skill-${activeSkill.packageId}-${activeSkill.skillId}`
                      : generationHistory
                        ? `history-${generationHistory.id}`
                        : session?.id ||
                          (workspaceState.activeView === 'home' ? 'home' : 'new')
            }
          >
            <Suspense
              fallback={<SkillWorkspaceLoadingState label="正在打开工作区" />}
            >
              {agentsView ? (
                <div className="agent-workspace-shell agent-workspace-page">
                  <AgentWorkspacePanel
                    key={`agents-${location.search}-${agentsResetKey}`}
                    token={token}
                    onConversationsChanged={handleAgentConversationsChanged}
                    onOpenSkill={(skill) => {
                      const key = `${skill.packageId}:${skill.skillId}`;
                      const found = repositorySkills.find(
                        (item) => item.key === key,
                      );
                      if (found) {
                        setSelectedRepositorySkill(found);
                        dispatchWorkspace({ type: 'navigate', view: 'overview' });
                        replaceWorkspaceRoute('overview', key, true);
                      } else {
                        void openGeneratedSkill(skill.skillId);
                      }
                    }}
                  />
                </div>
              ) : workflowView ? (
                workflowLibraryOpen ? (
                  <div className="workflow-page">
                    <WorkflowLibrary
                      token={token}
                      onCreate={() => {
                        setWorkflowPackageId(undefined);
                        setWorkflowLibraryOpen(false);
                      }}
                      onOpen={(packageId) => {
                        setWorkflowPackageId(packageId);
                        setWorkflowLibraryOpen(false);
                      }}
                    />
                  </div>
                ) : (
                  <div className="workflow-page is-editor">
                    <WorkflowDemo
                      embedded
                      token={token}
                      packageId={workflowPackageId}
                      onOpenLibrary={() => setWorkflowLibraryOpen(true)}
                    />
                  </div>
                )
              ) : workspaceState.activeView === 'home' ? (
                creationEntry
              ) : isRepositoryView ? (
                <SkillRepositoryWorkspace
                  skills={repositorySkills}
                  sessions={sessions}
                  search={search}
                  onSearch={handleWorkspaceSearch}
                  onSelectSkill={openRepositorySkill}
                  onSelectDraft={(item) => void openSession(item)}
                  onDeleteSkills={deleteRepositorySkills}
                  onNew={newSkill}
                />
              ) : activeSkill ? (
                <SkillDetailWorkspace
                  token={token}
                  skill={activeSkill}
                  onAttachToAgent={() => {
                    const params = new URLSearchParams();
                    params.set('view', 'agents');
                    params.set('skillId', activeSkill.skillId);
                    params.set('autochat', '1');
                    navigate({
                      pathname: location.pathname,
                      search: `?${params.toString()}`,
                      hash: location.hash,
                    });
                  }}
                  repositorySkill={currentRepositorySkill}
                  view={detailView}
                  versions={versions}
                  currentVersionId={currentVersionId}
                  currentPackageVersionId={currentPackageVersionId}
                  versionsHasMore={versionsHasMore}
                  versionsLoadingMore={versionsLoadingMore}
                  onLoadMoreVersions={loadMoreVersions}
                  onOpenConversation={handleConversationSelect}
                  onStartConversation={handleStartConversation}
                  runVersionRequest={runVersionRequest}
                  onRunVersionRequestHandled={(requestId) =>
                    setRunVersionRequest((current) =>
                      current?.requestId === requestId ? null : current,
                    )
                  }
                  versionsLoading={versionsLoading}
                  onNavigate={(view) => {
                    if (view === 'history') {
                      if (currentRepositorySkill)
                        openSkillGenerationHistory(currentRepositorySkill);
                      return;
                    }
                    if (view === 'debug') {
                      void openSkillDebugChat();
                      return;
                    }
                    if (view === 'versions') setVersionPreviewRequest(null);
                    if (view !== 'run') setSelectedConversationId(null);
                    navigateWorkspaceView(view);
                  }}
                  onBackToRepository={openRepository}
                  onRenameSkill={renameRepositorySkill}
                  onDeleteSkill={async (skill) => {
                    await deleteRepositorySkills([skill]);
                  }}
                  onRunStateChange={handleConversationRunState}
                  onPublishUpdate={publishUpdate}
                  onReloadVersions={reloadSkillVersions}
                  autoPreviewCurrentRequestId={
                    versionPreviewRequest?.skillKey === activeSkillKey
                      ? versionPreviewRequest.requestId
                      : null
                  }
                  onAutoPreviewCurrentHandled={(requestId) =>
                    setVersionPreviewRequest((current) =>
                      current?.requestId === requestId ? null : current,
                    )
                  }
                  onPreviewVersionChange={setInspectedVersionId}
                  onOptimizeAnswer={(selection) => {
                    setAnswerOptimization(selection);
                    openInspector({
                      owner: 'skill',
                      view: 'optimization',
                      title: '改进这条回答',
                      description: '先审阅建议，再决定是否保存为新版本。',
                      preferredWidth: 500,
                    });
                  }}
                  conversations={conversations}
                  selectedConversationId={selectedConversationId}
                  onConversationCreated={handleConversationCreated}
                  onConversationUpdated={handleConversationUpdated}
                  answerRerunRequest={answerRerunRequest}
                  onRerunHandled={(id) =>
                    setAnswerRerunRequest((current) =>
                      current?.requestId === id ? null : current,
                    )
                  }
                />
              ) : generationHistory ? (
                <SkillGenerationHistoryPanel
                  session={generationHistory}
                  token={token}
                  packageId={generationHistory.package_id}
                  skillId={generationHistory.skill_id}
                  onContinueOptimize={() =>
                    void continueGenerationOptimization(generationHistory)
                  }
                  skillName={
                    generationHistory.package_id && generationHistory.skill_id
                      ? repositorySkills.find(
                          (skill) =>
                            skill.packageId === generationHistory.package_id &&
                            skill.skillId === generationHistory.skill_id,
                        )?.name
                      : null
                  }
                />
              ) : session?.adaptive_session_id ? (
                creationEntry
              ) : session &&
                !(
                  createMode === 'manual' &&
                  session.creation_source === 'structured' &&
                  session.messages?.length === 0 &&
                  !busy
                ) ? (
                <GuidedSkillCreationPanel
                  session={session}
                  pendingMessage={visiblePendingGuidedMessage}
                  documents={documents}
                  busy={busy}
                  phase={phase}
                  previews={previews}
                  error={error}
                  onSend={send}
                  onConfirm={confirm}
                  onSummarize={summarize}
                  onRetry={() => lastActionRef.current?.()}
                  onFiles={(files) => void addFiles(files)}
                  onRemoveDocument={(index) =>
                    setDocuments((current) =>
                      current.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                  onOpenSkill={() => {
                    if (!session?.package_id || !session.skill_id) {
                      openRepository();
                      return;
                    }
                    const key = `${session.package_id}:${session.skill_id}`;
                    const found = repositorySkills.find(
                      (skill) => skill.key === key,
                    );
                    if (found) {
                      openRepositorySkill(found);
                    } else {
                      void openGeneratedSkill(session.skill_id);
                    }
                  }}
                  onStartChat={() => {
                    if (!session?.package_id || !session.skill_id) return;
                    const key = `${session.package_id}:${session.skill_id}`;
                    const found = repositorySkills.find(
                      (skill) => skill.key === key,
                    );
                    if (found) openRecentDebugSkill(found);
                  }}
                  onContinueOptimize={() => {
                    if (session) void continueGenerationOptimization(session);
                  }}
                />
              ) : createMode === 'multimodal' ? (
                <Suspense
                  fallback={
                    <SkillWorkspaceLoadingState label="正在打开音视频蒸馏" />
                  }
                >
                  <MultimodalSkillCreationPanel
                    key={multimodalCreationKey}
                    token={token}
                    onPublished={async () => {
                      await refreshRepository();
                    }}
                    onOpenRepository={openRepository}
                    onOpenGeneratedSkill={openGeneratedSkill}
                  />
                </Suspense>
              ) : createMode === 'document' ? (
                <DocumentSkillCreationPanel
                  token={token}
                  initialDocuments={documents}
                  initialFiles={documentCreationFiles}
                  initialInstruction={documentCreationInstruction}
                  onGenerated={() => {
                    closeInspector({ force: true });
                    navigateWorkspaceView('repository', null, true);
                    void Promise.all([
                      refreshRepository(),
                      refreshGuidedCreations(),
                    ]).catch((refreshError) => {
                      toast.error(
                        refreshError instanceof Error
                          ? refreshError.message
                          : 'Skill 已生成，但列表刷新失败，请稍后刷新页面',
                      );
                    });
                  }}
                />
              ) : createMode === 'manual' ? (
                <StructuredSkillCreationPanel
                  documents={documents}
                  draft={structuredDraft}
                  busy={busy}
                  draftSaveState={structuredDraftSaveState}
                  hasPersistedDraft={Boolean(structuredDraftSessionId)}
                  onDraftChange={(nextDraft) => {
                    setStructuredDraft(nextDraft);
                    scheduleStructuredDraftSave(nextDraft);
                  }}
                  onSubmit={(content, fields) =>
                    void submitStructuredDraft(content, fields)
                  }
                  onFiles={(files) => void addFiles(files)}
                  onRemoveDocument={(index) =>
                    setDocuments((current) => {
                      const nextDocuments = current.filter(
                        (_, itemIndex) => itemIndex !== index,
                      );
                      scheduleStructuredDraftSave(
                        structuredDraft,
                        nextDocuments,
                      );
                      return nextDocuments;
                    })
                  }
                  onAbandon={abandonStructuredDraft}
                />
              ) : visiblePendingGuidedMessage ? (
                <GuidedSkillCreationPanel
                  session={null}
                  pendingMessage={visiblePendingGuidedMessage}
                  documents={documents}
                  busy={busy}
                  phase={phase}
                  previews={previews}
                  error={error}
                  onSend={send}
                  onConfirm={confirm}
                  onSummarize={summarize}
                  onRetry={() => lastActionRef.current?.()}
                  onFiles={(files) => void addFiles(files)}
                  onRemoveDocument={(index) =>
                    setDocuments((current) =>
                      current.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                />
              ) : (
                creationEntry
              )}
            </Suspense>
          </div>
        </div>
        <InspectorPortal owner="guided">
          <SkillInspectorContent
            token={token}
            descriptor={inspectorState.descriptor}
            session={isRepositoryView ? null : session}
            activeView={workspaceState.activeView}
            versions={versions}
            currentVersionId={currentVersionId}
            inspectedVersionId={inspectedVersionId}
            skill={inspectorSkill}
            versionsLoading={versionsLoading}
            answerOptimization={answerOptimization}
            onAnswerOptimizationSaved={() => {
              void reloadSkillVersions();
            }}
            onAnswerOptimizationRerun={handleAnswerRerun}
            onOpenVersionManager={() => {
              closeInspector({ force: true });
              navigateWorkspaceView('versions', activeSkillKey, true);
            }}
          />
        </InspectorPortal>
        <InspectorPortal owner="skill">
          <SkillInspectorContent
            token={token}
            descriptor={inspectorState.descriptor}
            session={null}
            activeView={workspaceState.activeView}
            versions={versions}
            currentVersionId={currentVersionId}
            inspectedVersionId={inspectedVersionId}
            skill={inspectorSkill}
            versionsLoading={versionsLoading}
            answerOptimization={answerOptimization}
            onAnswerOptimizationSaved={() => {
              void reloadSkillVersions();
            }}
            onAnswerOptimizationRerun={handleAnswerRerun}
            onOpenVersionManager={() => {
              closeInspector({ force: true });
              navigateWorkspaceView('versions', activeSkillKey, true);
            }}
          />
        </InspectorPortal>
        <WorkspaceInspector
          defaultDescriptor={
            isRepositoryView
              ? {
                  owner: 'repository',
                  view: 'repository-selection',
                  title: '仓库摘要',
                  description: '聚焦 Skill 或进入批量管理后查看详情。',
                }
              : createMode === 'multimodal' && !session && !activeSkill
                ? {
                    owner: 'multimodal',
                    view: 'multimodal-progress',
                    title: '处理状态',
                    description: '查看素材处理阶段和已经形成的证据。',
                  }
                : createMode === 'document' && !session && !activeSkill
                  ? {
                      owner: 'document',
                      view: 'document-materials',
                      title: '文档与生成状态',
                    }
                  : createMode === 'manual' && !session && !activeSkill
                    ? {
                        owner: 'structured',
                        view: 'structured-summary',
                        title: '填写摘要',
                      }
                    : {
                        owner: activeSkill ? 'skill' : 'guided',
                        view: 'summary',
                        title: activeSkill
                          ? detailView === 'versions'
                            ? 'Skill 信息'
                            : '当前 Skill'
                          : '需求摘要',
                      }
          }
        />
      </div>
      <SkillImportDialog
        open={importOpen}
        busy={importBusy}
        onClose={() => setImportOpen(false)}
        onImport={(file) => void importSkill(file)}
      />
      <SkillExportDialog
        token={token}
        skill={exportSkill}
        onClose={() => setExportSkill(null)}
      />
      {sidebarRenameSkill ? (
        <SkillRenameDialog
          skill={sidebarRenameSkill}
          onCancel={() => setSidebarRenameSkill(null)}
          onRename={renameRepositorySkill}
        />
      ) : null}
    </div>
  );
}

async function readDocument(file: File): Promise<GuidedCreationDocument> {
  const isDocx = file.name.toLowerCase().endsWith('.docx');
  let content: string;
  if (isDocx) {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({
      arrayBuffer: await file.arrayBuffer(),
    });
    content = result.value.trim();
  } else {
    content = (await file.text()).trim();
  }
  if (!content) throw new Error(`${file.name} 没有可读取的文本`);
  if (content.length > 12_000) content = content.slice(0, 12_000);
  return { name: file.name, content, mime_type: file.type || undefined };
}
