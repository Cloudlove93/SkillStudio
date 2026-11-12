import { useEffect, useMemo, useState } from 'react';
import type { ArenaThread, SkillVersionDetail } from '@educlaw/shared';
import {
  ChevronDown,
  MessageSquareText,
  Plus,
  RotateCw,
} from 'lucide-react';

type Props = {
  versions: SkillVersionDetail[];
  currentVersionId: string | null;
  conversations: ArenaThread[];
  loading: boolean;
  hasMoreVersions?: boolean;
  loadingMoreVersions?: boolean;
  onLoadMoreVersions?: () => Promise<void>;
  onOpenConversation: (threadId: string) => void;
  onNewConversation: (versionId: string) => void;
};

const sourceLabels: Record<SkillVersionDetail['source'], string> = {
  generated: '首次生成',
  imported: '导入创建',
  optimized: '自动优化',
  manual: '手动修改',
  interactive: '交互式优化',
  rollback: '版本回退',
  distilled: '提炼生成',
};

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function getThreadVersionId(thread: ArenaThread) {
  return thread.skillArenaConfig?.right?.skillVersionId ?? null;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '时间未知' : dateFormatter.format(date);
}

export function SkillDebugWorkspace({
  versions,
  currentVersionId,
  conversations,
  loading,
  hasMoreVersions = false,
  loadingMoreVersions = false,
  onLoadMoreVersions,
  onOpenConversation,
  onNewConversation,
}: Props) {
  const orderedVersions = useMemo(
    () =>
      [...versions].sort((left, right) => {
        if (left.id === currentVersionId) return -1;
        if (right.id === currentVersionId) return 1;
        return right.versionNumber - left.versionNumber;
      }),
    [currentVersionId, versions],
  );
  const threadsByVersion = useMemo(() => {
    const grouped = new Map<string, ArenaThread[]>();
    conversations.forEach((thread) => {
      const versionId = getThreadVersionId(thread);
      if (!versionId) return;
      const items = grouped.get(versionId) ?? [];
      items.push(thread);
      grouped.set(versionId, items);
    });
    grouped.forEach((items) =>
      items.sort(
        (left, right) =>
          new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
      ),
    );
    return grouped;
  }, [conversations]);
  const unmatchedThreads = useMemo(() => {
    const knownVersionIds = new Set(versions.map((version) => version.id));
    return conversations
      .filter((thread) => {
        const versionId = getThreadVersionId(thread);
        return !versionId || !knownVersionIds.has(versionId);
      })
      .sort(
        (left, right) =>
          new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
      );
  }, [conversations, versions]);
  const [expandedVersionIds, setExpandedVersionIds] = useState<Set<string>>(
    () => new Set(currentVersionId ? [currentVersionId] : []),
  );

  useEffect(() => {
    if (!currentVersionId) return;
    setExpandedVersionIds((current) => {
      if (current.has(currentVersionId)) return current;
      const next = new Set(current);
      next.add(currentVersionId);
      return next;
    });
  }, [currentVersionId]);

  return (
    <div className="skill-debug-page skill-view-enter">
      <header className="skill-page-header">
        <div>
          <p className="skill-page-eyebrow">调试工作区</p>
          <h1>使用与调试</h1>
          <p>
            {orderedVersions.length} 个版本 · {conversations.length} 个会话
          </p>
        </div>
      </header>

      {loading ? (
        <div className="skill-home-status" role="status">
          <RotateCw className="spin" size={18} aria-hidden="true" />
          正在读取调试会话…
        </div>
      ) : orderedVersions.length === 0 && unmatchedThreads.length === 0 ? (
        <div className="skill-home-status is-empty" role="status">
          当前 Skill 暂无可调试版本
        </div>
      ) : (
        <div className="skill-debug-version-list">
          {orderedVersions.map((version) => {
            const threads = threadsByVersion.get(version.id) ?? [];
            const current = version.id === currentVersionId;
            const expanded = expandedVersionIds.has(version.id);
            const canCreate = version.status === 'active';
            return (
              <section
                className={`skill-debug-version${current ? ' is-current' : ''}`}
                key={version.id}
              >
                <div className="skill-debug-version-head">
                  <button
                    type="button"
                    className="skill-debug-version-toggle"
                    aria-expanded={expanded}
                    aria-controls={`skill-debug-version-${version.id}`}
                    onClick={() =>
                      setExpandedVersionIds((items) => {
                        const next = new Set(items);
                        if (next.has(version.id)) next.delete(version.id);
                        else next.add(version.id);
                        return next;
                      })
                    }
                  >
                    <ChevronDown size={16} aria-hidden="true" />
                    <span className="skill-debug-version-title">
                      <strong>v{version.versionNumber}</strong>
                      <small>{version.note || sourceLabels[version.source]}</small>
                    </span>
                    <span className="skill-debug-version-meta">
                      {current ? <em>当前使用</em> : null}
                      {version.status === 'discarded' ? <em className="is-muted">已废弃</em> : null}
                      <span>{threads.length} 个会话</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="skill-secondary-button skill-debug-new-button"
                    disabled={!canCreate}
                    title={canCreate ? `使用 v${version.versionNumber} 新建对话` : '已废弃版本不能新建对话'}
                    onClick={() => onNewConversation(version.id)}
                  >
                    <Plus size={15} aria-hidden="true" />
                    新建对话
                  </button>
                </div>

                {expanded ? (
                  <div
                    className="skill-debug-thread-list"
                    id={`skill-debug-version-${version.id}`}
                  >
                    {threads.length === 0 ? (
                      <div className="skill-debug-empty">
                        <MessageSquareText size={17} aria-hidden="true" />
                        <span>此版本还没有调试会话</span>
                      </div>
                    ) : (
                      threads.map((thread) => (
                        <button
                          type="button"
                          className="skill-debug-thread"
                          key={thread.id}
                          onClick={() => onOpenConversation(String(thread.id))}
                        >
                          <MessageSquareText size={16} aria-hidden="true" />
                          <span>
                            <strong>{thread.title || '新建对话'}</strong>
                            <small>
                              v{version.versionNumber} · {formatDate(thread.updatedAt)}
                            </small>
                          </span>
                          <em>继续调试</em>
                        </button>
                      ))
                    )}
                  </div>
                ) : null}
              </section>
            );
          })}
          {unmatchedThreads.length > 0 ? (
            <section className="skill-debug-version is-unknown">
              <div className="skill-debug-version-head">
                <div className="skill-debug-version-toggle">
                  <MessageSquareText size={16} aria-hidden="true" />
                  <span className="skill-debug-version-title">
                    <strong>版本信息缺失</strong>
                    <small>保留旧会话绑定，不推断为当前版本</small>
                  </span>
                  <span className="skill-debug-version-meta">
                    <span>{unmatchedThreads.length} 个会话</span>
                  </span>
                </div>
              </div>
              <div className="skill-debug-thread-list">
                {unmatchedThreads.map((thread) => (
                  <button
                    type="button"
                    className="skill-debug-thread"
                    key={thread.id}
                    onClick={() => onOpenConversation(String(thread.id))}
                  >
                    <MessageSquareText size={16} aria-hidden="true" />
                    <span>
                      <strong>{thread.title || '旧调试会话'}</strong>
                      <small>版本未知 · {formatDate(thread.updatedAt)}</small>
                    </span>
                    <em>尝试打开</em>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          {hasMoreVersions ? (
            <button
              type="button"
              className="skill-secondary-button skill-debug-load-more"
              disabled={loadingMoreVersions}
              onClick={() => void onLoadMoreVersions?.()}
            >
              {loadingMoreVersions ? '正在加载历史版本…' : '加载更多历史版本'}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
