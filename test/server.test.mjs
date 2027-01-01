// Runs a copy of the server in a temporary folder, so real training data is never touched.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { gather } from '../public/records.js';

const port = 5399;
const origin = `http://localhost:${port}`;
const folder = mkdtempSync(join(tmpdir(), 'trainer-'));
const data = (name) => join(folder, 'data', name);
let server;

function start() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [join(folder, 'server.mjs'), '--port', String(port)]);
    server.stdout.once('data', resolve);
    server.once('error', reject);
  });
}
const stop = () => new Promise((resolve) => server.once('exit', resolve) && server.kill());

const post = (path, body, headers = { origin }) =>
  fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const load = async () => (await fetch(`${origin}/api/data`)).json();
const attempts = async () => gather((await load()).entries);
const at = '2026-12-29T10:00:00.000Z';
const attempt = (id) => ({ id, at, mode: '2gll', time: 2340, result: { name: 'UU03' }, start: 'UUU', moves: [['R', 0, 1, 1, 0]] });

before(async () => {
  for (const name of ['server.mjs', 'data.mjs', 'github.mjs', 'public']) cpSync(new URL(`../${name}`, import.meta.url), join(folder, name), { recursive: true });
  mkdirSync(join(folder, 'data'));
  writeFileSync(data('baseline.jsonl'), '{"type":"solve","id":"old"}\n');
  await start();
});
after(async () => {
  await stop();
  rmSync(folder, { recursive: true });
});

test('attempts are stored once, can be excluded, and survive a restart and a torn line', async () => {
  assert.deepEqual(await load(), { baseline: [{ type: 'solve', id: 'old' }], entries: [], choices: {}, summaries: [], shared: null });
  for (const id of ['a', 'a', 'b']) assert.equal((await post('/api/attempts', attempt(id))).status, 200);
  assert.equal((await post('/api/exclude', { id: 'b', value: true })).status, 200);

  await stop();
  appendFileSync(data('training.jsonl'), '{"type":"attempt","id":"torn');
  await start();
  assert.deepEqual(await attempts(), [
    { id: 'a', at, mode: '2gll', time: 2340, result: { name: 'UU03' }, excluded: false },
    { id: 'b', at, mode: '2gll', time: 2340, result: { name: 'UU03' }, excluded: true },
  ]);
  assert.ok((await load()).entries.every((entry) => !('moves' in entry)));
  assert.equal((await post('/api/attempts', attempt('later'))).status, 200);
  await stop();
  await start();
  assert.deepEqual((await attempts()).map(({ id }) => id), ['a', 'b', 'later']);
  const [first] = readFileSync(data('training.jsonl'), 'utf8').split('\n');
  assert.deepEqual(JSON.parse(first).moves, attempt('a').moves); // every turn is kept on disk
  assert.equal(readFileSync(data('baseline.jsonl'), 'utf8'), '{"type":"solve","id":"old"}\n');
});

test('an attempt that was put right takes the place of the old one, also after a restart', async () => {
  const ids = async () => (await attempts()).map(({ id }) => id);
  assert.equal((await post('/api/attempts', attempt('wrong'))).status, 200);
  assert.equal((await post('/api/attempts', { ...attempt('right'), replaces: 'wrong' })).status, 200);
  const kept = await ids();
  assert.deepEqual([kept.includes('right'), kept.includes('wrong')], [true, false]);
  await stop();
  await start();
  assert.deepEqual(await ids(), kept);
  assert.match(readFileSync(data('training.jsonl'), 'utf8'), /"id":"wrong"/); // both stay on disk
});

test('choices are kept, also those of an earlier version, and an unreadable file does not stop the server', async () => {
  const cross = { value: 'white', at };
  assert.equal((await post('/api/settings', { cross })).status, 200);
  assert.equal((await post('/api/settings', { f2l: { value: { pace: 2.6 }, at } })).status, 200);
  await stop();
  await start();
  assert.deepEqual((await load()).choices, { cross, f2l: { value: { pace: 2.6 }, at } });
  assert.ok(!existsSync(data('settings.json.new')));
  for (const [text, choices] of [['{"cross":"yellow","wv":["WV1"]}', { cross: { value: 'yellow', at: '' }, wv: { value: ['WV1'], at: '' } }], ['{"cross":', {}]]) {
    await stop();
    writeFileSync(data('settings.json'), text);
    await start();
    assert.deepEqual((await load()).choices, choices);
  }
});

test('summaries come latest first, other files in their folder do not count', async () => {
  const summaries = async () => (await load()).summaries;
  assert.deepEqual(await summaries(), []);
  mkdirSync(data('summaries'));
  for (const name of ['2026-12-29.md', '2027-01-02.md', 'notes.md', '.DS_Store']) writeFileSync(data(join('summaries', name)), `## ${name}\n`);
  assert.deepEqual(await summaries(), [{ day: '2027-01-02', text: '## 2027-01-02.md\n' }, { day: '2026-12-29', text: '## 2026-12-29.md\n' }]);
});

test('notes about the connection go to a file of their own', async () => {
  assert.equal((await post('/api/connection', { text: 'connected, qiyi' })).status, 200);
  assert.match(readFileSync(data('connection.log'), 'utf8'), /^\S+Z connected, qiyi\n$/);
});

test('other sites cannot write, broken records are refused', async () => {
  assert.equal((await post('/api/attempts', attempt('c'), { origin: 'https://example.com' })).status, 403);
  assert.equal((await post('/api/settings', {}, {})).status, 403);
  assert.equal((await post('/api/connection', { text: 'x' }, {})).status, 403);
  assert.equal((await post('/api/exchange', {}, {})).status, 403);
  assert.equal((await post('/api/attempts', { id: 'c' })).status, 400);
  assert.equal((await post('/api/settings', [])).status, 400);
  assert.equal((await post('/api/exclude', { id: 'unknown', value: true })).status, 400);
});

test('without a repository there is nothing to exchange', async () => {
  assert.deepEqual(await (await post('/api/exchange', {})).json(), { news: false, shared: null });
});

test('only files of the page are served', async () => {
  assert.equal((await fetch(`${origin}/cube.js`)).headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal((await fetch(`${origin}/..%2fserver.mjs`)).status, 404);
  assert.equal((await fetch(`${origin}/%2e%2e/data/baseline.jsonl`)).status, 404);
});
