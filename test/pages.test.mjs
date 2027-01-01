// The copy of the page for GitHub: nothing is missing in it, and nothing of this computer gets there.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { runInNewContext } from 'node:vm';

const out = join(mkdtempSync(join(tmpdir(), 'pages-')), 'site');
after(() => rmSync(join(out, '..'), { recursive: true }));
const build = (env = {}, ...args) => execFileSync(process.execPath, ['pages.mjs', '--out', out, ...args], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, ...env }, encoding: 'utf8' });
const read = (name) => readFileSync(join(out, name), 'utf8');

test('the copy knows where the data is and has every file it asks for', () => {
  build({ GITHUB_REPOSITORY: 'somebody/trainer' });
  assert.match(read('place.js'), /"repo":"somebody\/trainer-data","api":"https:\/\/api\.github\.com","raw":"https:\/\/raw\.githubusercontent\.com"/);
  const names = readdirSync(out, { recursive: true });
  const asked = new Set();
  for (const name of names.filter((one) => /^[^/]+\.js$/.test(one))) {
    for (const [, file] of read(name).matchAll(/(?:from|import|import\(|new URL\()\s*'(?:\.\/)?([\w./-]+\.js)'/g)) asked.add(file);
  }
  for (const [, file] of read('index.html').matchAll(/(?:href|src)="([^"]+)"/g)) asked.add(file);
  for (const { src } of JSON.parse(read('manifest.webmanifest')).icons) asked.add(src);
  assert.ok(asked.size > 35, `${asked.size}`);
  for (const file of asked) assert.ok(existsSync(join(out, file)), file);
  assert.ok(!names.some((name) => /jsonl|settings\.json|summaries/.test(name)));
});

// The worker in a browser made of software: a cache, a network and somebody who asks.
function runWorker(fetch) {
  const caches = new Map([['cubing-trainer old', new Map()], ['another page', new Map()]]);
  const listeners = {};
  const scope = 'https://x/trainer/';
  const key = (request) => new URL(request.url ?? request, scope).href.split('?')[0];
  const open = async (name) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const files = caches.get(name);
    return { match: async (request) => files.get(key(request)), put: async (request, response) => void files.set(key(request), response) };
  };
  const self = { registration: { scope }, clients: { claim: async () => {} }, addEventListener: (type, act) => (listeners[type] = act) };
  runInNewContext(read('sw.js'), { self, fetch, caches: { open, keys: async () => [...caches.keys()], delete: async (name) => caches.delete(name) } });
  const fire = (type, event = {}) => {
    let answer;
    listeners[type]({ waitUntil: (work) => (answer = work), respondWith: (work) => (answer = work), ...event });
    return answer;
  };
  return { caches, fire, ask: (path) => fire('fetch', { request: { method: 'GET', url: new URL(path, scope).href } }) };
}

test('the page opens without a connection, from files of one version', async () => {
  build({}, '--repo', 'somebody/data');
  const wrong = new Set();
  let isOnline = true;
  const network = async (request, { integrity } = {}) => {
    if (!isOnline) throw new TypeError('no network');
    const path = (request.url ?? request).replace('https://x/trainer/', '').split('?')[0];
    const content = readFileSync(join(out, path === './' ? 'index.html' : path), 'utf8') + (wrong.has(path) ? ' ' : '');
    const sum = Buffer.from(await webcrypto.subtle.digest('SHA-256', Buffer.from(readFileSync(join(out, path === './' ? 'index.html' : path))))).toString('base64');
    if (integrity && (integrity !== `sha256-${sum}` || wrong.has(path))) throw new TypeError('integrity');
    return { ok: true, content, clone: () => ({ content }) };
  };
  const { caches, fire, ask } = runWorker(network);
  wrong.add('app.js'); // the server still gives a file of the earlier version
  await assert.rejects(fire('install'));
  wrong.clear();
  await fire('install');
  await fire('activate');
  assert.deepEqual([...caches.keys()].filter((name) => !name.includes('another')).length, 1);
  assert.ok(caches.has('another page'));
  isOnline = false;
  assert.equal((await ask('./')).content, read('index.html'));
  assert.equal((await ask('./?source=pwa')).content, read('index.html'));
  assert.equal((await ask('place.js')).content, read('place.js'));
  await assert.rejects(ask('vendor/btcube-web.js'));
  isOnline = true;
  await ask('vendor/btcube-web.js');
  isOnline = false;
  assert.ok((await ask('vendor/btcube-web.js')).content.length > 1e5); // kept since it was needed
  assert.equal(fire('fetch', { request: { method: 'GET', url: 'https://x/other/' } }), undefined);
});

test('a change in any file makes another version', () => {
  const version = (text) => /версія (\w+)/.exec(text)[1];
  assert.equal(version(build({}, '--repo', 'somebody/data')), version(build({}, '--repo', 'somebody/data')));
  assert.notEqual(version(build({}, '--repo', 'somebody/data')), version(build({}, '--repo', 'somebody/else')));
  assert.equal(createHash('sha256').update(read('app.js')).digest('base64'), /"app\.js": "sha256-([^"]+)"/.exec(read('sw.js'))[1]);
});
