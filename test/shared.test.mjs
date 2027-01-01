// A phone, a tablet and a computer that share a repository made of software.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, afterEach, beforeEach, test } from 'node:test';
import { promisify } from 'node:util';
import { DataFolder } from '../data.mjs';
import { BrowserHome } from '../public/home.js';
import { askFromPage } from '../public/shared.js';
import { Store } from '../public/store.js';
import { dayOf } from '../public/history.js';
import { FakeGithub, memoryBox } from './fake-github.mjs';

// A new attempt goes to the other devices within a minute. The tests do not wait for that, and need not stay for it.
const { setTimeout: realTimeout } = globalThis;
globalThis.setTimeout = (act, ms, ...rest) => (ms < 60000 ? realTimeout(act, ms, ...rest) : realTimeout(act, ms, ...rest).unref());

const run = promisify(execFile);
const KEY = 'github_pat_good';
const SUMMARY = '## Зроблено\n\n- **Таймер:** 1 збірка\n';
const attempt = (id, at = new Date().toISOString(), more) => ({ id, at, mode: 'solve', cube: 'plain', time: 9500, result: { ok: true }, ...more });
const ids = (store) => store.attempts.map(({ id }) => id).toSorted();

let github;
beforeEach(async () => {
  github = await new FakeGithub({ 'README.md': 'Дані', 'summaries/2026-12-29.md': SUMMARY }).start();
});
afterEach(() => github.stop());

const open = async (box = memoryBox(), request = fetch) => {
  const troubles = [];
  const store = await Store.open(new BrowserHome(box, github.place, { request, onTrouble: (isThere) => isThere && troubles.push(isThere) }));
  return { box, store, troubles };
};
const attemptsThere = () => [...github.files.keys()].filter((path) => path.startsWith('attempts/'));

test('without a key a device reads what the others did and keeps its own attempts to itself', async () => {
  github.write('attempts/2026-12-29.mac-1a2b.jsonl', `${JSON.stringify({ type: 'attempt', ...attempt('on the mac', '2026-12-29T10:00:00.000Z') })}\n`);
  const { store, box } = await open();
  assert.deepEqual([ids(store), store.summaries], [[], []]);
  await store.refresh(true);
  assert.deepEqual(ids(store), ['on the mac']);
  assert.deepEqual(store.summaries, [{ day: '2026-12-29', text: SUMMARY }]);
  assert.ok(github.asked.some((question) => question.startsWith('GET /raw/'))); // these do not count against the free questions

  store.add(attempt('on the phone'));
  await store.refresh(true);
  assert.equal(attemptsThere().length, 1);
  const { key, own, trouble } = store.shared;
  assert.deepEqual([key, own, trouble], [false, 1, null]);

  // All of it is there after the page was closed, also without a connection.
  const again = await open(box, async () => { throw new TypeError('no network'); });
  assert.deepEqual(ids(again.store), ['on the mac', 'on the phone']);
  await again.store.refresh(true);
  assert.equal(again.store.shared.trouble, 'offline');
  assert.deepEqual(ids(again.store), ['on the mac', 'on the phone']);
});

test('with a key the attempts of every device reach the others, marks and choices too', async () => {
  const phone = await open();
  phone.store.add(attempt('first'));
  await phone.store.useKey(KEY);
  assert.deepEqual([phone.store.shared.key, phone.store.shared.trouble], [true, null]);
  assert.equal(attemptsThere().length, 1);

  const tablet = await open();
  await tablet.store.useKey(KEY);
  assert.deepEqual(ids(tablet.store), ['first']);
  tablet.store.add(attempt('second', undefined, { replaces: 'first' }));
  tablet.store.set({ cross: 'both', cube: 'plain' });
  await tablet.store.refresh(true);

  assert.equal(phone.store.settings.cube, 'smart');
  await phone.store.refresh(true);
  assert.deepEqual(ids(phone.store), ['second']);
  assert.deepEqual([phone.store.settings.cross, phone.store.settings.cube], ['both', 'smart']); // each has a cube of its own

  phone.store.exclude('second', true);
  await phone.store.refresh(true);
  await tablet.store.refresh(true);
  assert.deepEqual(tablet.store.counted('solve'), []);
  assert.equal(attemptsThere().length, 2);
  assert.match(github.text(attemptsThere()[0]), /"id":"(first|second)"/);
});

test('nothing is asked or sent twice', async () => {
  const { store } = await open();
  await store.useKey(KEY);
  store.add(attempt('one'));
  await store.refresh(true);
  github.asked = [];
  await store.refresh(true);
  assert.deepEqual(github.asked, [`GET /api/repos/${github.repo}/branches/main`]);
  await store.refresh(); // too early to ask again
  assert.equal(github.asked.length, 1);
});

test('when another device writes in the same moment, both are kept', async () => {
  const phone = await open();
  const tablet = await open();
  await phone.store.useKey(KEY);
  await tablet.store.useKey(KEY);
  phone.store.add(attempt('of the phone'));
  let times = 0;
  github.onPut = () => {
    // The answer to an earlier try got lost: the file is there already, in another version.
    if (!times++) github.write([...github.files.keys()].find((path) => path.startsWith('settings/')), '{}\n');
  };
  tablet.store.add(attempt('of the tablet'));
  await Promise.all([phone.store.refresh(true), tablet.store.refresh(true)]);
  await phone.store.refresh(true);
  await tablet.store.refresh(true);
  assert.deepEqual([ids(phone.store), ids(tablet.store)], Array(2).fill(['of the phone', 'of the tablet']));
  assert.equal(phone.store.shared.trouble, null);
});

test('a key that does not work is not kept, and the page knows why', async () => {
  const { store, box } = await open();
  for (const [key, reason] of [['github_pat_old', 'key'], ['github_pat_reader', 'rights']]) {
    await store.useKey(key);
    assert.deepEqual([store.shared.key, store.shared.trouble, await box.get('key')], [false, reason, undefined]);
  }
  await store.useKey(KEY);
  assert.deepEqual([store.shared.key, store.shared.trouble], [true, null]);
  await store.dropKey();
  assert.equal((await open(box)).store.shared.key, false);

  // A closed repository cannot be read without a key.
  github.isOpen = false;
  const stranger = await open();
  await stranger.store.refresh(true);
  assert.equal(stranger.store.shared.trouble, 'missing');
  await stranger.store.useKey(KEY);
  assert.equal(stranger.store.summaries.length, 1);
});

test('a file that came incomplete is not taken for the whole', async () => {
  const torn = async (address, options) => {
    const response = await fetch(address, options);
    return address.includes('/raw/') ? new Response((await response.text()).slice(0, 10)) : response;
  };
  const { store } = await open(memoryBox(), torn);
  await store.refresh(true);
  assert.deepEqual([store.shared.trouble, store.summaries], ['offline', []]);
});

test('the page is told when the browser does not keep an attempt', async () => {
  const box = memoryBox();
  const { store, troubles } = await open(box);
  box.put = async () => { throw new Error('full'); };
  const { error } = console;
  console.error = () => {};
  store.add(attempt('lost'));
  await new Promise((resolve) => setTimeout(resolve, 5));
  console.error = error;
  assert.deepEqual([troubles, ids(store)], [[true], ['lost']]);
});

// The computer

const folder = mkdtempSync(join(tmpdir(), 'shared-'));
after(() => rmSync(folder, { recursive: true }));
let number = 0;
const newFolder = () => join(folder, `${number++}`);

test('a computer gives its days and summaries and gets those of the phone', async () => {
  const phone = await open();
  phone.store.add(attempt('on the phone'));
  phone.store.set({ wv: ['WV7'] });
  await phone.store.useKey(KEY);

  const place = newFolder();
  mkdirSync(join(place, 'summaries'), { recursive: true });
  writeFileSync(join(place, 'training.jsonl'), `${JSON.stringify({ type: 'attempt', ...attempt('on the mac', '2026-12-29T10:00:00.000Z'), start: 'UUU', moves: [['R', 0]] })}\n`);
  writeFileSync(join(place, 'settings.json'), JSON.stringify({ cube: 'plain', cross: 'yellow', wv: ['WV1'] })); // as it was written before
  writeFileSync(join(place, 'summaries', '2026-12-30.md'), SUMMARY);
  const computer = new DataFolder(place);
  assert.equal(await computer.exchange(), false); // no repository yet
  computer.share(github.repo);
  const ask = askFromPage(github.place, KEY);
  assert.equal(await computer.exchange(ask), true);
  assert.equal(computer.shared.trouble, null);

  const { entries, choices, summaries } = computer.read();
  assert.deepEqual(entries.map(({ id }) => id).toSorted(), ['on the mac', 'on the phone']);
  assert.ok(entries.every((entry) => !('moves' in entry)));
  assert.match(readFileSync(join(place, 'training.jsonl'), 'utf8'), /"moves"/); // they stay on the computer
  assert.deepEqual([choices.wv.value, choices.cross.value, choices.cube.value], [['WV7'], 'yellow', 'plain']);
  assert.deepEqual(summaries.map(({ day }) => day), ['2026-12-30', '2026-12-29']);

  await phone.store.refresh(true);
  assert.deepEqual(ids(phone.store), ['on the mac', 'on the phone']);
  assert.deepEqual(phone.store.summaries.map(({ day }) => day), ['2026-12-30', '2026-12-29']);
  assert.equal(phone.store.settings.cross, 'yellow');

  // Another start of the program knows the same, without asking.
  const again = new DataFolder(place);
  assert.equal(again.read().entries.length, 2);
  assert.ok(!existsSync(join(place, 'others', 'README.md')));
  github.asked = [];
  assert.equal(await again.exchange(ask), false);
  assert.ok(!github.asked.some((question) => question.startsWith('PUT') || question.includes('blobs')));

  github.files.delete('summaries/2026-12-29.md');
  github.commits++;
  assert.equal(await again.exchange(ask), true);
  assert.deepEqual(again.read().summaries.map(({ day }) => day), ['2026-12-30']);
});

// `gh` made of software: gives the questions to the repository above.
function fakeGh() {
  const bin = newFolder();
  mkdirSync(bin);
  const script = join(bin, 'gh');
  writeFileSync(script, `#!${process.execPath}
const [, , , path, , method, , , accept, ...rest] = process.argv;
const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk)).on('end', async () => {
  if (process.env.GH_SAYS) { console.error(process.env.GH_SAYS); process.exit(Number(process.env.GH_CODE)); }
  const response = await fetch('${github.place.api}/' + path, { method, headers: { accept: accept.slice(8), authorization: 'Bearer ${KEY}' }, body: rest.length ? Buffer.concat(chunks) : undefined });
  process.stdout.write('HTTP/2.0 ' + response.status + ' X\\r\\nContent-Type: x\\r\\n\\r\\n' + await response.text(), () => process.exit(response.ok ? 0 : 1));
});
`);
  chmodSync(script, 0o755);
  return { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
}
function copyOfProject() {
  const project = newFolder();
  mkdirSync(project);
  for (const name of ['summary.mjs', 'share.mjs', 'data.mjs', 'github.mjs', 'public']) cpSync(new URL(`../${name}`, import.meta.url), join(project, name), { recursive: true });
  return project;
}

test('the nightly run counts what was done on the phone, and its summary gets there by itself', async () => {
  const yesterday = new Date(Date.now() - 864e5);
  const phone = await open();
  phone.store.add(attempt('yesterday', yesterday.toISOString()));
  await phone.store.useKey(KEY);

  const project = copyOfProject();
  const env = fakeGh();
  const node = (...args) => run(process.execPath, args, { env, cwd: project });
  await assert.rejects(node('share.mjs'), ({ stdout }) => /Назви його/.test(stdout));
  assert.match((await node('share.mjs', '--repo', github.repo)).stdout, /однакові/);
  const { stdout } = await node('summary.mjs');
  const [{ day, done }] = JSON.parse(stdout).days;
  assert.deepEqual([day, done], [dayOf(yesterday), [{ name: 'Таймер', count: 1 }]]);

  mkdirSync(join(project, 'data', 'summaries'));
  writeFileSync(join(project, 'data', 'summaries', `${day}.md`), SUMMARY);
  for (let i = 0; i < 100 && !github.files.has(`summaries/${day}.md`); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(github.text(`summaries/${day}.md`), SUMMARY);
  assert.deepEqual(JSON.parse((await node('summary.mjs')).stdout).days, []);
});

test('the computer tells what stands in the way', async () => {
  const project = copyOfProject();
  const env = fakeGh();
  await run(process.execPath, ['share.mjs', '--repo', github.repo], { env, cwd: project });
  const fail = (more) => run(process.execPath, ['share.mjs'], { env: { ...env, ...more }, cwd: project }).then(() => null, ({ stdout }) => stdout.trim().split(': ').at(-1));
  assert.equal(await fail({ GH_SAYS: 'To get started with GitHub CLI, please run: gh auth login', GH_CODE: '4' }), 'key');
  assert.equal(await fail({ GH_SAYS: 'error connecting to api.github.com', GH_CODE: '1' }), 'offline');
  assert.equal(await fail({ PATH: '/nowhere' }), 'program');
  github.repo = 'somebody/else';
  assert.equal(await fail({}), 'missing');
  assert.equal(readdirSync(join(project, 'data')).includes('others'), true);
});
