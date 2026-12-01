const scopeKey = 'innoskill-match-v1';

function frontmatter(skillMd: string) {
  return /^(---[ \t]*)(\r?\n)([\s\S]*?)(\r?\n---[ \t]*)(?=\r?\n|$)/.exec(
    skillMd,
  );
}

function scopeMetadata(lines: string[]) {
  const start = lines.findIndex((line) =>
    /^metadata:[ \t]*(?:#.*)?$/.test(line),
  );
  if (start < 0) return null;
  const nextKey = lines.findIndex(
    (line, index) => index > start && /^[^\s#]/.test(line),
  );
  const end = nextKey < 0 ? lines.length : nextKey;
  const entries = lines.slice(start + 1, end);
  const indent =
    entries.find((line) => /^ +[^\s#]/.test(line))?.match(/^ +/)?.[0] ?? '  ';
  const index = entries.findIndex((line) =>
    line.startsWith(`${indent}${scopeKey}:`),
  );
  return { start, indent, index: index < 0 ? -1 : start + 1 + index };
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}

function normalizeScope(scope: unknown): string[][] {
  if (!Array.isArray(scope)) return [];
  const groups: string[][] = [];
  const occurrences = new Map<string, number>();
  for (const group of scope) {
    if (!Array.isArray(group) || !group.length) return [];
    const clues = new Set<string>();
    for (const clue of group) {
      if (typeof clue !== 'string' || /[\p{Cc}\p{Cs}]/u.test(clue)) return [];
      const phrase = normalize(clue);
      if (/[;|]/.test(phrase) || !/[\p{L}\p{N}]/u.test(phrase)) return [];
      clues.add(phrase);
    }
    for (const clue of clues)
      occurrences.set(clue, (occurrences.get(clue) ?? 0) + 1);
    groups.push([...clues]);
  }
  // A shared clue cannot provide independent evidence for two requirements.
  const distinct = groups.map((group) =>
    group.filter((clue) => occurrences.get(clue) === 1),
  );
  return distinct.every((group) => group.length) ? distinct : [];
}

/** An explicit empty scope opts out of auto-selection while an absent scope stays legacy. */
export function attachAdaptiveSkillMatchingScope(
  skillMd: string,
  matchingScope?: string[][],
): string {
  if (matchingScope === undefined) return skillMd;
  const header = frontmatter(skillMd);
  if (!header) return skillMd;
  const [block, opening, eol, body, closing] = header;
  const lines = body.split(/\r?\n/);
  const metadata = scopeMetadata(lines);
  const scope = normalizeScope(matchingScope)
    .map((group) => group.join('|'))
    .join(';');
  const entry = `${metadata?.indent ?? '  '}${scopeKey}: '${scope.replace(/'/g, "''")}'`;
  if (!metadata) {
    const emptyMapping = lines.findIndex((line) =>
      /^metadata:[ \t]*\{[ \t]*\}[ \t]*$/.test(line),
    );
    if (emptyMapping >= 0) {
      lines.splice(emptyMapping, 1, 'metadata:', entry);
    } else {
      if (lines.some((line) => /^metadata:/.test(line))) {
        throw new Error(
          'Adaptive Skill metadata must use a YAML block mapping',
        );
      }
      lines.push('metadata:', entry);
    }
  } else if (metadata.index < 0) {
    lines.splice(metadata.start + 1, 0, entry);
  } else {
    lines[metadata.index] = entry;
  }
  return `${opening}${eol}${lines.join(eol)}${closing}${skillMd.slice(block.length)}`;
}

function cluePattern(clue: string): RegExp {
  const escaped = clue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Han phrases can appear in unspaced text. Other words should keep their boundaries.
  const startsWithWord = /^(?!\p{Script=Han})[\p{L}\p{N}]/u.test(clue);
  const endsWithWord = /(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}])$/u.test(clue);
  const left = startsWithWord
    ? '(?:^|[^\\p{L}\\p{M}\\p{N}_]|\\p{Script=Han})'
    : '';
  const right = endsWithWord
    ? '(?=$|[^\\p{L}\\p{M}\\p{N}_]|\\p{Script=Han})'
    : '';
  return new RegExp(`${left}${escaped}${right}`, 'u');
}

/** Undefined leaves Skills without the opt-in on the existing selection path. */
export function matchAdaptiveSkillScope(
  skillMd: string,
  prompt: string,
): boolean | undefined {
  const header = frontmatter(skillMd);
  if (!header) return undefined;
  const lines = header[3].split(/\r?\n/);
  const metadata = scopeMetadata(lines);
  if (!metadata || metadata.index < 0) return undefined;
  const entry = lines[metadata.index]
    .slice(metadata.indent.length + scopeKey.length + 1)
    .trim();
  const value = /^'((?:[^']|'')*)'$/.exec(entry)?.[1];
  if (!value) return false;
  const scope = normalizeScope(
    value
      .replace(/''/g, "'")
      .split(';')
      .map((group) => group.split('|')),
  );
  if (!scope.length) return false;
  const groups = scope.map((group) => group.map(cluePattern));
  return prompt.split(/[。！？!?；;\r\n]+|\.(?=\s|$)/u).some((sentence) => {
    const text = normalize(sentence);
    return groups.every((group) => group.some((clue) => clue.test(text)));
  });
}
