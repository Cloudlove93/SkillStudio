import type { AdaptiveCreationSession } from '@educlaw/shared';
import { apiFetchJson } from '../../api/client';

export function uploadAdaptiveZipBase(
  token: string,
  sessionId: string,
  revision: number,
  file: File,
  signal?: AbortSignal,
): Promise<AdaptiveCreationSession> {
  const query = new URLSearchParams({ name: file.name });
  return apiFetchJson<AdaptiveCreationSession>(
    `/api/adaptive-materials/zip/${encodeURIComponent(sessionId)}/${revision}?${query}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/zip',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: file,
      signal,
    },
  );
}
