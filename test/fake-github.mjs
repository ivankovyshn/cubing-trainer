// A repository on GitHub made of software: the few questions the trainer asks, answered the way GitHub does.

import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const sha = (kind, content) => createHash('sha1').update(`${kind} ${content.length}\0`).update(content).digest('hex');

export class FakeGithub {
  repo = 'somebody/trainer-data';
  key = 'github_pat_good';
  isOpen = true; // anybody may read
  files = new Map(); // path → Buffer
  asked = []; // every question
  commits = 0;
  onPut = () => {}; // called before something is written

  constructor(files = { 'README.md': 'Дані' }) {
    for (const [path, text] of Object.entries(files)) this.files.set(path, Buffer.from(text));
    this.server = createServer((request, response) => this.#answer(request, response));
  }

  async start() {
    await new Promise((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    const address = `http://127.0.0.1:${this.server.address().port}`;
    this.place = { repo: this.repo, api: `${address}/api`, raw: `${address}/raw` };
    return this;
  }
  stop() {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(resolve));
  }

  text(path) {
    return this.files.get(path)?.toString('utf8');
  }
  write(path, text) {
    this.files.set(path, Buffer.from(text));
    this.commits++;
  }
  get head() {
    return sha('commit', Buffer.from(`${this.commits}`));
  }

  async #answer(request, response) {
    const { pathname } = new URL(request.url, 'http://x');
    const path = decodeURIComponent(pathname);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const say = (status, body, type = 'application/json') => {
      response.writeHead(status, {
        'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, PUT', 'access-control-allow-headers': 'authorization, content-type',
      });
      response.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    if (request.method === 'OPTIONS') return say(204, '', 'text/plain');
    this.asked.push(`${request.method} ${path}`);

    const raw = `/raw/${this.repo}/`;
    if (path.startsWith(raw)) {
      const [head, ...rest] = path.slice(raw.length).split('/');
      const content = this.isOpen && head === this.head ? this.files.get(rest.join('/')) : null;
      return content ? say(200, content, 'text/plain; charset=utf-8') : say(404, 'Not Found', 'text/plain');
    }
    const key = request.headers.authorization?.replace('Bearer ', '');
    if (key && !['github_pat_good', 'github_pat_reader'].includes(key)) return say(401, { message: 'Bad credentials' });
    const api = `/api/repos/${this.repo}/`;
    if (!path.startsWith(api) || (!this.isOpen && !key)) return say(404, { message: 'Not Found' });
    const question = path.slice(api.length);

    const tree = [...this.files].map(([file, content]) => ({ path: file, type: 'blob', sha: sha('blob', content) }));
    if (question === 'branches/main') return say(200, { commit: { sha: this.head, commit: { tree: { sha: `tree${this.commits}` } } } });
    if (question === `git/trees/tree${this.commits}`) return say(200, { tree: [{ path: 'attempts', type: 'tree', sha: 'x' }, ...tree] });
    if (question.startsWith('git/blobs/')) {
      const file = tree.find((one) => question.endsWith(one.sha));
      return file ? say(200, this.files.get(file.path), 'application/vnd.github.raw+json; charset=utf-8') : say(404, { message: 'Not Found' });
    }
    if (request.method === 'PUT' && question.startsWith('contents/')) {
      if (key !== this.key) return say(key ? 403 : 401, { message: 'Resource not accessible by personal access token' });
      const file = question.slice('contents/'.length);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      await this.onPut(file, body);
      const now = this.files.get(file);
      if ((now && sha('blob', now)) !== body.sha) return say(409, { message: `${file} does not match ${body.sha}` });
      if (!body.author?.email || !body.committer?.email) return say(422, { message: 'no author' });
      const parents = [{ sha: this.head }];
      this.write(file, Buffer.from(body.content, 'base64').toString('utf8'));
      return say(now ? 200 : 201, { content: { sha: sha('blob', this.files.get(file)) }, commit: { sha: this.head, parents } });
    }
    return say(404, { message: 'Not Found' });
  }
}

// What IndexedDB does for the page, in memory.
export function memoryBox() {
  const things = new Map();
  return {
    things,
    get: async (key) => structuredClone(things.get(key)),
    put: async (key, thing) => void things.set(key, structuredClone(thing)),
    drop: async (key) => void things.delete(key),
    all: async (start) => [...things].filter(([key]) => key.startsWith(start)).toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([, thing]) => structuredClone(thing)),
  };
}
