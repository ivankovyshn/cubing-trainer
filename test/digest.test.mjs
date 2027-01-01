// The numbers of a day, and the script that the nightly summary starts from.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { digest } from '../public/digest.js';
import { dayOf } from '../public/history.js';

const DAY = 864e5;
const noon = new Date().setHours(12, 0, 0, 0);
const day = (ago) => dayOf(noon - ago * DAY);
let id = 0;
// Attempts of one kind on one day, a minute apart.
const attempts = (ago, mode, cube, list, from = 0) =>
  list.map((one, i) => ({ id: `${id++}`, at: new Date(noon - ago * DAY + (from + i) * 60000).toISOString(), mode, cube, excluded: false, ...one }));
const solves = (ago, times, cube = 'plain') => attempts(ago, 'solve', cube, times.map((time) => ({ time: time ?? 9000, result: { ok: time !== null } })));
const numberOf = (report, name) => report.numbers.find((one) => one.name === name);
const PLAIN = 'Збірка, звичайний кубик';

test('a day is compared with the days before it, and only a clear difference counts', () => {
  const before = [...solves(3, [13000, 13100, 12900, 13050, 12950]), ...solves(2, [13000, 13100, 12900, 13050, 12950])];
  const change = (times) => numberOf(digest({ attempts: [...before, ...solves(0, times)], solves: [] }, day(0)), PLAIN);
  assert.deepEqual(change([12000, 12100, 11900, 12050, 11950]), { name: PLAIN, unit: 'с', today: 12, count: 5, before: 13, start: null, change: 'better' });
  assert.equal(change([14000, 14100, 13900, 14050, 13950]).change, 'worse');
  assert.equal(change([12000, 14000, 12900, 13100, 12800]).change, 'same');
  assert.equal(change([12000, 12100]).change, 'few');
  assert.equal(numberOf(digest({ attempts: solves(0, [12000]), solves: [] }, day(0)), PLAIN).before, null);
});

test('what is excluded or done later does not count', () => {
  const list = [...solves(1, [13000, 13000]), ...solves(0, [9000])];
  list[0].excluded = true;
  const report = digest({ attempts: list, solves: [] }, day(1));
  assert.deepEqual([report.done, report.previous, report.solves[0].count], [[{ name: 'Таймер', count: 1 }], null, 1]);
  assert.equal(digest({ attempts: list, solves: [] }, day(0)).previous, day(1));
});

test('records of the timer are told, failed solves counted', () => {
  const earlier = solves(1, [12000, 12500, 13000, 12200, 12800, 12600]);
  const [report] = digest({ attempts: [...earlier, ...solves(0, [11800, null, 12100])], solves: [] }, day(0)).solves;
  assert.deepEqual([report.count, report.failed], [3, 1]);
  assert.deepEqual(report.best, { time: 11.8, record: true });
  // 12.8 12.6 11.8 DNF 12.1 without the best and the worst; it was as good the day before.
  assert.deepEqual(report.bestOf5, { time: 12.5, record: false });
});

test('every case is compared with itself', () => {
  const drill = (ago, name, times) => attempts(ago, '2gll', 'plain', times.map((time) => ({ time: time ?? null, result: { name, ok: time !== null } })));
  const list = [...drill(1, 'HU04', [2000, 2000]), ...drill(1, 'UU03', [4000, 4000]), ...drill(0, 'UU03', [3500, null]), ...drill(0, 'HU05', [6000])];
  const { cases, numbers } = digest({ attempts: list, solves: [] }, day(0));
  assert.deepEqual(cases['2gll'], [
    { name: 'HU05', tries: 1, failed: 0, today: 6, before: null },
    { name: 'UU03', tries: 2, failed: 1, today: 3.5, before: 4 },
  ]);
  // HU05 is new and HU04 did not come up, so only UU03 can be compared.
  assert.deepEqual(numbers, [{ name: 'Випадок 2GLL', unit: 'с', count: 3, today: 3.5, before: 4, start: null, change: 'few' }]);
});

test('the time spent leaves out long breaks', () => {
  const list = [...attempts(0, 'lsll', 'plain', Array(5).fill({ time: 5000, result: {} })), ...attempts(0, 'lsll', 'plain', [{ time: 5000, result: {} }], 180)];
  assert.equal(digest({ attempts: list, solves: [] }, day(0)).minutes, 8); // four minutes, three for the break, half for the first
});

test('the script tells the days that wait for a summary', () => {
  const folder = mkdtempSync(join(tmpdir(), 'summary-'));
  try {
    for (const name of ['summary.mjs', 'data.mjs', 'github.mjs', 'public']) cpSync(new URL(`../${name}`, import.meta.url), join(folder, name), { recursive: true });
    const run = () => JSON.parse(execFileSync(process.execPath, [join(folder, 'summary.mjs')], { encoding: 'utf8' }));
    assert.deepEqual(run(), { days: [], earlier: [] }); // nothing was done yet

    mkdirSync(join(folder, 'data', 'summaries'), { recursive: true });
    const list = [6, 5, 3, 2, 1, 0].flatMap((ago) => solves(ago, [12000, 12100]));
    writeFileSync(join(folder, 'data', 'training.jsonl'), list.map(({ excluded, ...one }) => `${JSON.stringify({ type: 'attempt', ...one })}\n`).join(''));
    writeFileSync(join(folder, 'data', 'summaries', `${day(2)}.md`), '## Зроблено\n');
    const { days, earlier } = run();
    assert.deepEqual(days.map((one) => one.day), [day(5), day(3), day(1)]); // the last three, not today and not the one that is written
    assert.deepEqual(earlier, [{ day: day(2), text: '## Зроблено\n' }]);
    assert.equal(days.at(-1).weekday, new Date(noon - DAY).toLocaleDateString('uk-UA', { weekday: 'long' }));
  } finally {
    rmSync(folder, { recursive: true });
  }
});
