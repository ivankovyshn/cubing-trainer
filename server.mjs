// Serves the trainer and keeps its data in the data folder, see data.mjs.
// Run: node server.mjs [--open] [--port 5350]

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { DataFolder } from './data.mjs';
import { asChoices } from './public/records.js';

const { values: options } = parseArgs({
  options: { open: { type: 'boolean', default: false }, port: { type: 'string', default: '5350' } },
});
const port = Number(options.port);
const origin = `http://localhost:${port}`;
const publicDir = join(import.meta.dirname, 'public');
const dataDir = join(import.meta.dirname, 'data');
const data = new DataFolder(dataDir);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function send(response, status, body) {
  response.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

async function handleApi(request, response, path) {
  if (request.method === 'GET' && path === '/api/data') return send(response, 200, data.read());
  // Only this page may write: other sites open in the same browser cannot send this origin.
  if (request.method !== 'POST' || request.headers.origin !== origin) return send(response, 403, { error: 'forbidden' });

  if (path === '/api/exchange') {
    const news = await data.exchange();
    return send(response, 200, { news, shared: data.shared });
  }
  const body = await readJson(request);
  const now = new Date().toISOString();
  if (path === '/api/attempts' && typeof body.id === 'string' && typeof body.mode === 'string') {
    if (!data.knows(body.id)) data.add({ type: 'attempt', ...body });
  } else if (path === '/api/exclude' && data.knows(body.id)) {
    data.add({ type: 'exclude', id: body.id, value: Boolean(body.value), at: body.at ?? now });
  } else if (path === '/api/settings' && isObject(body)) {
    data.choose(asChoices(body, now));
  } else if (path === '/api/connection' && typeof body.text === 'string') {
    data.note(body.text);
  } else {
    return send(response, 400, { error: 'bad request' });
  }
  return send(response, 200, { ok: true });
}

async function handleFile(response, path) {
  const file = join(publicDir, path === '/' ? 'index.html' : path);
  if (!file.startsWith(publicDir + sep)) return send(response, 404, { error: 'not found' });
  try {
    const content = await readFile(file);
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(content);
  } catch {
    send(response, 404, { error: 'not found' });
  }
}

const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, origin).pathname);
    if (path.startsWith('/api/')) await handleApi(request, response, path);
    else await handleFile(response, path);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) send(response, 500, { error: String(error) });
  }
});

// Bluetooth in a page works in Chrome and Edge only, so the default browser will not do.
function openBrowser() {
  if (!options.open) return;
  const run = (command, args) => spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  if (process.platform === 'darwin') {
    run('open', ['-a', 'Google Chrome', origin]);
  } else if (process.platform === 'win32') {
    const { ProgramFiles, 'ProgramFiles(x86)': ProgramFiles86, LOCALAPPDATA } = process.env;
    const chrome = [ProgramFiles, ProgramFiles86, LOCALAPPDATA]
      .filter(Boolean)
      .map((folder) => join(folder, 'Google/Chrome/Application/chrome.exe'))
      .find(existsSync);
    if (chrome) run(chrome, [origin]);
    else run('cmd', ['/c', 'start', '', 'msedge', origin]);
  }
}

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.log(`Порт ${port} уже зайнятий. Якщо це тренер, він уже працює: ${origin}`);
  openBrowser();
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Тренер працює: ${origin}`);
  console.log(`Дані лежать у ${dataDir}`);
  console.log('Щоб зупинити, натисни Ctrl+C.');
  openBrowser();
});
