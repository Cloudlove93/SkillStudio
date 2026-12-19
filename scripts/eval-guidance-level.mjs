#!/usr/bin/env node
/**
 * Offline evaluation for adaptive guidance level.
 *
 * Usage (with the local preview stack running):
 *   node scripts/eval-guidance-level.mjs --runs=2
 *   GUIDANCE_EVAL_API=http://127.0.0.1:8082/api GUIDANCE_EVAL_USER=handoff-teacher \
 *     node scripts/eval-guidance-level.mjs --runs=3 --group=expert
 *
 * The endpoint is an adaptive-creation preview that injects a synthetic teacher
 * identity, so this script never needs real credentials.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const API = process.env.GUIDANCE_EVAL_API ?? 'http://127.0.0.1:8082/api';
const USER = process.env.GUIDANCE_EVAL_USER ?? 'handoff-teacher';
const RANK = { beginner: 0, intermediate: 1, expert: 2 };

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, '').split('=');
    return [key, value ?? 'true'];
  }),
);
const runs = Math.max(1, Number(args.runs ?? 1));
const group = args.group ?? null;

async function post(payload) {
  const response = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': USER },
    body: JSON.stringify({ action: 'creation.adaptive', payload }),
  });
  const body = await response.json();
  if (!body?.success) throw new Error(JSON.stringify(body).slice(0, 300));
  return body.data;
}

async function evaluateCase(testCase, run) {
  const stamp = `${Date.now().toString(36)}${run}${Math.random().toString(36).slice(2, 6)}`;
  const session = await post({
    type: 'startGuided',
    clientMessageId: `eval-${testCase.id}-${stamp}a`,
  });
  const result = await post({
    type: 'change',
    sessionId: session.id,
    change: {
      type: 'turn',
      revision: session.revision,
      instruction: testCase.text,
      materials: [],
      clientMessageId: `eval-${testCase.id}-${stamp}b`,
    },
  });
  return {
    level: result.guidanceLevel ?? 'intermediate',
    style: result.guidanceStyle ?? null,
    question: result.creationQuestion?.text ?? null,
  };
}

function summarize(records, cases) {
  const exact = [];
  const adjacent = [];
  const stability = [];
  const byGroup = {};
  for (const testCase of cases) {
    const levels = records
      .filter((record) => record.id === testCase.id)
      .map((record) => record.level);
    const first = levels[0];
    exact.push(testCase.expect.includes(first) ? 1 : 0);
    const closest = Math.min(
      ...testCase.expect.map((expected) => Math.abs(RANK[expected] - RANK[first])),
    );
    adjacent.push(closest <= 1 ? 1 : 0);
    const bucket = (byGroup[testCase.group] ??= { total: 0, exact: 0 });
    bucket.total += 1;
    bucket.exact += testCase.expect.includes(first) ? 1 : 0;
    if (runs > 1) stability.push(new Set(levels).size === 1 ? 1 : 0);
  }
  const ratio = (values) =>
    values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) : 0;
  return {
    cases: cases.length,
    runs,
    exactAccuracy: ratio(exact),
    adjacentAccuracy: ratio(adjacent),
    stability: runs > 1 ? ratio(stability) : null,
    groups: Object.fromEntries(
      Object.entries(byGroup).map(([name, value]) => [
        name,
        `${value.exact}/${value.total}`,
      ]),
    ),
  };
}

const raw = JSON.parse(await readFile(join(here, 'guidance-level-cases.json'), 'utf8'));
const cases = raw.cases.filter((testCase) => !group || testCase.group === group);
const records = [];
for (let run = 1; run <= runs; run += 1) {
  for (const testCase of cases) {
    try {
      const result = await evaluateCase(testCase, run);
      records.push({ id: testCase.id, run, ...result });
      const mark = testCase.expect.includes(result.level) ? 'OK ' : 'MISS';
      console.log(
        `${mark} ${testCase.id.padEnd(16)} expect=${testCase.expect.join('|')} got=${result.level} style=${result.style}`,
      );
    } catch (error) {
      records.push({ id: testCase.id, run, level: 'error' });
      console.log(`ERR ${testCase.id}: ${error.message}`);
    }
  }
}

const summary = summarize(records, cases);
console.log('\n' + JSON.stringify(summary, null, 2));
if (args['min-exact'] && summary.exactAccuracy < Number(args['min-exact'])) {
  process.exitCode = 1;
}
