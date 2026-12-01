import type { AdaptiveEvidence } from '@educlaw/shared';

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

export function createAdaptiveEvidenceReader(
  evidence: readonly AdaptiveEvidence[],
  readSize = 6_000,
) {
  const byId = new Map(evidence.map((entry) => [entry.id, entry]));
  const groups = new Map<string, AdaptiveEvidence[]>();
  for (const entry of evidence) {
    if (entry.kind !== 'material') continue;
    const key = entry.uploadId ?? entry.id;
    const existing = groups.get(key);
    if (existing) existing.push(entry);
    else groups.set(key, [entry]);
  }
  const byMaterial = new Map(
    [...groups.values()].map((group) => [group[0].id, group]),
  );
  const contents = new Map<string, string[]>();
  const seen = new Map<string, [number, number][]>();

  return {
    materials: [...byMaterial].map(([id, entries]) => ({
      id,
      name: entries[0].name,
      passages: entries.length,
      firstLocation: entries[0].location,
      lastLocation: entries.at(-1)?.location,
    })),
    list({
      materialId,
      query,
      start = 0,
    }: {
      materialId: string;
      query?: string;
      start?: number;
    }) {
      const entries = byMaterial.get(materialId) ?? [];
      const phrase = normalize(query?.trim() ?? '');
      const terms = [
        ...new Set(
          [...segmenter.segment(phrase)]
            .filter(({ isWordLike }) => isWordLike)
            .map(({ segment }) => segment),
        ),
      ];
      const ranked = phrase
        ? entries
            .map((entry) => {
              const text = normalize(
                `${entry.location ?? ''}\n${entry.content}`,
              );
              const score = text.includes(phrase)
                ? terms.length + 1
                : terms.filter((term) => text.includes(term)).length;
              return { entry, score };
            })
            .filter(({ score }) => score > 0)
            .sort((a, b) => b.score - a.score)
            .map(({ entry }) => entry)
        : entries;
      const page = ranked.slice(start, start + 32);
      const end = start + page.length;
      return {
        items: page.map(({ id, location }) => ({ id, location })),
        next: end < ranked.length ? end : null,
      };
    },
    read(id: string, start: number) {
      const entry = byId.get(id);
      if (!entry) return null;
      const text = contents.get(id) ?? Array.from(entry.content);
      contents.set(id, text);
      if (start >= text.length) return null;
      const end = Math.min(start + readSize, text.length);
      const ranges: [number, number][] = [
        ...(seen.get(id) ?? []),
        [start, end],
      ];
      ranges.sort(([left], [right]) => left - right);
      const merged: [number, number][] = [];
      for (const range of ranges) {
        const previous = merged.at(-1);
        if (previous && previous[1] >= range[0])
          previous[1] = Math.max(previous[1], range[1]);
        else merged.push(range);
      }
      seen.set(id, merged);
      return {
        id,
        name: entry.name,
        location: entry.location,
        content: text.slice(start, end).join(''),
        next: end < text.length ? end : null,
      };
    },
    wasRead(id: string, quote: string) {
      const text = contents.get(id);
      return Boolean(
        text &&
        seen
          .get(id)
          ?.some(([start, end]) =>
            text.slice(start, end).join('').includes(quote),
          ),
      );
    },
  };
}
