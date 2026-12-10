import { useEffect, useState, type Ref } from 'react';
import Markdown from 'react-markdown';
import { toast } from 'sonner';
import type { WorkflowNode, WorkflowRunReport } from '@educlaw/shared';
import { liteApi } from '../api/lite-api';

export const statusLabels = { queued: '排队中', running: '运行中', succeeded: '已完成', failed: '失败', skipped: '已跳过' };
export const nodeLabels: Record<WorkflowNode['type'], string> = { start: '开始', llm: 'LLM', skill: 'Skill', condition: '条件', loop: '循环', end: '结束' };
export function WorkflowResults({ panelRef, run, nodes, selected, token, packageId, onReport }: {
  panelRef: Ref<HTMLDetailsElement>; run: WorkflowRunReport | null; nodes: WorkflowNode[]; selected: string; token?: string; packageId?: string | null;
  onReport: (report: WorkflowRunReport) => void;
}) {
  const [history, showHistory] = useState(false);
  const [records, setRecords] = useState<Pick<WorkflowRunReport, 'runId' | 'status' | 'startedAt'>[]>([]);
  useEffect(() => {
    if (!history || !packageId || !token) return;
    let active = true;
    liteApi.listWorkflowRuns(token, packageId).then(rows => { if (active) setRecords(rows); }).catch(() => { if (active) toast.error('历史记录加载失败'); });
    return () => { active = false; };
  }, [history, run?.runId, packageId, token]);
  return <details ref={panelRef} key={run?.runId} open={!!run} className="mx-auto mt-4 max-w-[1440px] rounded-xl border bg-card p-4">
    <summary className="cursor-pointer font-semibold">运行结果与执行轨迹</summary>
    {packageId && <button className="my-2 underline" onClick={() => showHistory(!history)}>历史记录</button>}
    {history && <ul>{records.length ? records.map(r => <li key={r.runId}><button onClick={async () => {
      try { onReport(await liteApi.getWorkflowRun(token!, packageId!, r.runId)); showHistory(false); }
      catch { toast.error('读取运行详情失败'); }
    }}>{new Date(r.startedAt).toLocaleString()} · {statusLabels[r.status]} · {r.runId}</button></li>) : <li>暂无运行记录</li>}</ul>}
    {run ? <section className="grid gap-2"><p><strong>{statusLabels[run.status]}</strong> · 总耗时 {run.endedAt ? Date.parse(run.endedAt) - Date.parse(run.startedAt) + ' ms' : '—'} · 运行 ID {run.runId}</p>
      {run.error && <p role="alert" className="text-destructive">{run.error.message}</p>}
      {run.output !== undefined && <div><h3>最终输出</h3><Markdown>{run.output}</Markdown><button onClick={async () => {
        try { await navigator.clipboard.writeText(run.output!); toast.success('已复制输出'); } catch { toast.error('复制失败'); }
      }}>复制输出</button></div>}
      <ol className="grid gap-2">{run.traces.map(t => {
        const node = nodes.find(n => n.id === t.nodeId);
        const type = t.type || node?.type;
        return <li key={t.nodeId}><details open={selected === t.nodeId} className={`rounded border p-2 ${selected === t.nodeId ? 'border-primary' : ''}`}>
          <summary>{t.name || node?.name || t.nodeId} · {type && nodeLabels[type]} · {statusLabels[t.status]} · {t.durationMs === undefined ? '—' : t.durationMs + ' ms'}</summary>
          {([['输入',t.input],['输出',t.output],['错误',t.error]] as const).map(([label,value]) => <div key={label}>{label}<pre className="whitespace-pre-wrap break-words">{JSON.stringify(value, null, 2) ?? '—'}</pre></div>)}
        </details></li>;
      })}</ol></section> : <p>试跑后可在这里查看结果。</p>}
  </details>;
}
