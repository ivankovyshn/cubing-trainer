// Runs a copy of summary.mjs in a temporary folder, so real training data is never touched.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { dayOf } from '../public/history.js';

const folder = mkdtempSync(join(tmpdir(), 'summary-'));
const run = () => JSON.parse(execFileSync(process.execPath, [join(folder, 'summary.mjs')], { encoding: 'utf8' }));
function noon(ago) {
  const at = new Date();
  at.setDate(at.getDate() - ago);
  at.setHours(12, 0, 0, 0);
  return at;
}
const day = (ago) => dayOf(noon(ago));
const attempt = (id, ago, more) => ({ type: 'attempt', id, at: noon(ago).toISOString(), mode: '2gll', cube: 'plain', time: 2000, reached: true, result: { name: 'UU03', ok: true }, ...more });

before(() => {
  for (const name of ['summary.mjs', 'data.mjs', 'github.mjs', 'public']) cpSync(new URL(`../${name}`, import.meta.url), join(folder, name), { recursive: true });
});
after(() => rmSync(folder, { recursive: true }));

test('without any training there is nothing to write', () => {
  assert.deepEqual(run(), { days: [], earlier: [] });
});

test('only finished days without a summary are given, the last three of them', () => {
  mkdirSync(join(folder, 'data', 'summaries'), { recursive: true });
  writeFileSync(join(folder, 'data', 'summaries', `${day(2)}.md`), '## Зроблено\n');
  const entries = [
    ...[6, 5, 4, 3, 2, 1, 0].map((ago) => attempt(`day ${ago}`, ago)),
    attempt('put right', 1, { replaces: 'day 1' }),
    attempt('left out', 1),
    { type: 'exclude', id: 'left out', value: true },
    attempt('the only one of its day', 7),
  ];
  writeFileSync(join(folder, 'data', 'training.jsonl'), entries.map((entry) => `${JSON.stringify(entry)}\n`).join(''));
  const { days, earlier } = run();
  assert.deepEqual(days.map((one) => [one.day, one.done]), [4, 3, 1].map((ago) => [day(ago), [{ name: '2GLL', count: 1 }]]));
  assert.deepEqual(earlier, [{ day: day(2), text: '## Зроблено\n' }]);
});
