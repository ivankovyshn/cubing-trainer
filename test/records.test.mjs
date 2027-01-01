// What the devices write down, and how it comes together whatever the order.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { asChoices, filesOf, gather, latest, readFiles, readLines } from '../public/records.js';
import { nameOf } from '../public/shared.js';

const attempt = (id, at, more) => ({ type: 'attempt', id, at, mode: 'solve', time: 12000, result: { ok: true }, ...more });
const one = attempt('one', '2026-12-29T10:00:00.000Z', { start: 'UUU', moves: [['R', 0]] });
const two = attempt('two', '2026-12-29T11:00:00.000Z');
const right = attempt('right', '2026-12-29T11:01:00.000Z', { replaces: 'two' });
const mark = (value, at) => ({ type: 'exclude', id: 'one', value, at });

test('attempts come together in any order, also when something was written twice', () => {
  const entries = [one, two, right, mark(true, '2026-12-29T12:00:00.000Z'), mark(false, '2026-12-29T13:00:00.000Z'), one];
  const wanted = [
    { id: 'one', at: one.at, mode: 'solve', time: 12000, result: { ok: true }, excluded: false },
    { id: 'right', at: right.at, mode: 'solve', time: 12000, result: { ok: true }, excluded: false },
  ];
  assert.deepEqual(gather(entries), wanted);
  assert.deepEqual(gather(entries.toReversed()), wanted);
  assert.equal(gather([one, mark(true, '2026-12-29T14:00:00.000Z'), ...entries])[0].excluded, true);
  // Marks used to be written without a time: then the last one counts.
  assert.equal(gather([one, { type: 'exclude', id: 'one', value: true }, { type: 'exclude', id: 'one', value: false }])[0].excluded, false);
  assert.deepEqual(gather([mark(true, 'now')]), []); // the attempt itself is not known yet
});

test('of several devices, the one that chose last is right', () => {
  const mac = { cross: { value: 'white', at: '2026-12-29' }, wv: { value: ['WV1'], at: '2026-12-31' } };
  const phone = { cross: { value: 'both', at: '2026-12-30' }, wv: { value: ['WV2'], at: '2026-12-30' } };
  const wanted = { cross: phone.cross, wv: mac.wv };
  assert.deepEqual(latest([mac, phone]), wanted);
  assert.deepEqual(latest([phone, mac]), wanted);
  // Settings written by an earlier version have no time, so any choice is newer.
  assert.deepEqual(latest([phone, asChoices({ cross: 'yellow', f2l: { pace: 3 } })]), { ...phone, f2l: { value: { pace: 3 }, at: '' } });
});

test('a device writes a file for every day, without the turns, and reads the files of all', () => {
  const later = attempt('later', '2026-12-30T00:10:00.000Z');
  const choices = { cube: { value: 'plain', at: '2026-12-30' }, cross: { value: 'both', at: '2026-12-30' } };
  const files = filesOf('mac-1a2b', [one, two, later], choices);
  assert.deepEqual([...files.keys()], ['attempts/2026-12-29.mac-1a2b.jsonl', 'attempts/2026-12-30.mac-1a2b.jsonl', 'settings/mac-1a2b.json']);
  assert.ok(!files.get('attempts/2026-12-29.mac-1a2b.jsonl').includes('moves'));
  assert.ok(!files.get('settings/mac-1a2b.json').includes('plain')); // which cube is in the hands is its own matter

  const all = readFiles(new Map([
    ...files,
    ...filesOf('iphone-3c4d', [right], { cross: { value: 'white', at: '2026-12-31' } }),
    ['summaries/2026-12-28.md', '## Раніше\n'],
    ['summaries/2026-12-29.md', '## Зроблено\n'],
    ['baseline.jsonl', '{"type":"solve"}\n'],
    ['README.md', 'Дані'],
  ]));
  assert.deepEqual(gather(all.entries).map(({ id }) => id), ['one', 'right', 'later']);
  assert.deepEqual(all.choices, { cross: { value: 'white', at: '2026-12-31' } });
  assert.deepEqual(all.summaries.map(({ day }) => day), ['2026-12-29', '2026-12-28']);
  assert.deepEqual(all.baseline, [{ type: 'solve' }]);
  assert.deepEqual([...filesOf('new', [], {})], [['settings/new.json', '{}\n']]);
});

test('a line that was cut short is left out', () => {
  const broken = [];
  assert.deepEqual(readLines('{"id":1}\n{"id":', (line) => broken.push(line)), [{ id: 1 }]);
  assert.deepEqual(broken, ['{"id":']);
});

test('the content of a file has the same name as in git', async () => {
  for (const text of ['', 'Збірка за 9,51 с\n']) {
    assert.equal(await nameOf(text), execFileSync('git', ['hash-object', '--stdin'], { input: text, encoding: 'utf8' }).trim());
  }
});
