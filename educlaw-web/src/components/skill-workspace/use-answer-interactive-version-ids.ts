import { useEffect, useState } from 'react';
import { answerSkillOptimizationApi } from '../../api/answer-skill-optimizations';

type Input = {
  token?: string;
  packageId?: string | null;
  skillId?: string | null;
};

/** Resolves answer-level provenance from the existing optimization history API. */
export function useAnswerInteractiveVersionIds({
  token,
  packageId,
  skillId,
}: Input) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    if (!token || !packageId || !skillId) {
      setIds(new Set());
      return;
    }

    let cancelled = false;
    setIds(new Set());
    void answerSkillOptimizationApi
      .listHistory(token, Number(packageId), Number(skillId))
      .then((response) => {
        if (cancelled) return;
        const next = new Set<string>();
        for (const item of response.data ?? []) {
          if (item.finalVersionId != null) {
            next.add(String(item.finalVersionId));
          }
        }
        setIds(next);
      })
      .catch(() => {
        if (!cancelled) setIds(new Set());
      });

    return () => {
      cancelled = true;
    };
  }, [packageId, skillId, token]);

  return ids;
}
