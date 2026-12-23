import { useEffect, useState } from 'react';
import { apiFetchJson } from '../../api/client';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

const endpoint = '/api/settings/api-key';

export function PersonalKeyDialog({ onClose }: { onClose: () => void }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [serverDefaultAvailable, setServerDefaultAvailable] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiFetchJson<{ configured: boolean; serverDefaultAvailable?: boolean }>(endpoint, { signal: controller.signal })
      .then(result => {
        setConfigured(result.configured);
        setServerDefaultAvailable(Boolean(result.serverDefaultAvailable));
      })
      .catch(() => { if (!controller.signal.aborted) setError('读取设置失败，请重新打开设置。'); });
    return () => controller.abort();
  }, []);

  async function update(method: 'PUT' | 'DELETE') {
    setBusy(true);
    setError('');
    try {
      const result = await apiFetchJson<{ configured: boolean }>(endpoint, {
        method,
        ...(method === 'PUT' && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: key.trim() }),
        }),
      });
      setKey('');
      setConfigured(result.configured);
    } catch {
      setError('设置未保存，请检查网络后重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>个人设置</DialogTitle></DialogHeader>
        <form className="grid gap-4" onSubmit={event => { event.preventDefault(); if (key.trim() && !busy) void update('PUT'); }}>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium" htmlFor="personal-api-key">API Key</label>
              <span role="status" className="text-xs text-muted-foreground">
                {configured === null
                  ? ''
                  : configured
                    ? '已配置'
                    : serverDefaultAvailable
                      ? '默认模型已就绪（可填个人 Key 覆盖）'
                      : '未配置'}
              </span>
            </div>
            <Input id="personal-api-key" type="password" autoComplete="new-password" spellCheck={false}
              maxLength={2048} disabled={busy} value={key} onChange={event => setKey(event.target.value)}
              placeholder={configured ? '输入新的 Key 以替换' : '输入你的 API Key'} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            {configured && <Button type="button" variant="ghost" disabled={busy} onClick={() => void update('DELETE')}>移除</Button>}
            <Button type="submit" disabled={busy || !key.trim()}>保存</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
