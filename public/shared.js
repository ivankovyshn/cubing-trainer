// Brings the data of all devices together in a repository on GitHub. `ask(method, path, { body, file, head })`
// puts one question to it and gives { status, body }: the page does that itself, a computer through `gh`.
// With `file` the answer is the text of that file as it was in the state `head`.

const OURS = /^(baseline\.jsonl|attempts\/[^/]+\.jsonl|settings\/[^/]+\.json|summaries\/\d{4}-\d\d-\d\d\.md)$/;
const AT_ONCE = 8; // files read at the same time
const TRIES = 4; // two devices may write in the same second, then one of them has to look again
// Not the address of a real person, so that training does not show up among somebody's work on GitHub.
const WRITER = { name: 'trainer', email: 'trainer@example.invalid' };

// `reason` tells what to do about it: offline, key, rights, missing, limit, busy.
export class Trouble extends Error {
  constructor(reason, message = reason) {
    super(message);
    this.reason = reason;
  }
}
function checked({ status, body }) {
  if (status < 300) return body;
  const message = body?.message ?? `HTTP ${status}`;
  if (status === 401) throw new Trouble('key', message);
  if (status === 429 || (status === 403 && /rate limit/i.test(message))) throw new Trouble('limit', message);
  if (status === 403) throw new Trouble('rights', message);
  if (status === 404) throw new Trouble('missing', message);
  if (status === 409 || status === 422) throw new Trouble('busy', message);
  throw new Trouble('offline', message);
}

// The name that git gives to the content of a file.
export async function nameOf(text) {
  const content = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${content.length}\0`);
  const whole = new Uint8Array(head.length + content.length);
  whole.set(head);
  whole.set(content, head.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', whole)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function base64(text) {
  let signs = '';
  for (const byte of new TextEncoder().encode(text)) signs += String.fromCharCode(byte);
  return btoa(signs);
}

// Brings the files of the other devices. `known` is what was brought before, { head, there, files }:
//   head   the state of the repository it comes from
//   there  the name of every file in it, by path
//   files  path → { name, text }, without those in `mine`
// `onFile` gets every new file at once, so that a long reading that breaks off can go on later.
async function bring(ask, known, mine, onFile) {
  const { commit } = checked(await ask('GET', 'branches/main'));
  if (commit.sha === known.head) return known;
  const { tree } = checked(await ask('GET', `git/trees/${commit.commit.tree.sha}?recursive=1`));
  const there = new Map(tree.flatMap(({ type, path, sha }) => (type === 'blob' && OURS.test(path) ? [[path, sha]] : [])));
  const files = new Map();
  const waiting = [];
  for (const [path, name] of there) {
    if (mine.has(path)) continue;
    if (known.files.get(path)?.name === name) files.set(path, known.files.get(path));
    else waiting.push([path, name]);
  }
  const read = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [path, name] = next;
      const text = checked(await ask('GET', `git/blobs/${name}`, { file: path, head: commit.sha }));
      if ((await nameOf(text)) !== name) throw new Trouble('offline', `${path} came incomplete`);
      files.set(path, { name, text });
      await onFile(path, { name, text });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, read));
  return { head: commit.sha, there, files };
}

// Sends the files of this device that differ from what is there.
async function send(ask, known, mine) {
  for (const [path, text] of mine) {
    const name = await nameOf(text);
    if (known.there.get(path) === name) continue;
    const body = { message: path, content: base64(text), branch: 'main', author: WRITER, committer: WRITER, sha: known.there.get(path) };
    const { commit } = checked(await ask('PUT', `contents/${path}`, { body }));
    // When another device wrote in between, the new state holds more than what was brought.
    const isNext = commit.parents[0]?.sha === known.head;
    known = { ...known, head: isNext ? commit.sha : null, there: new Map(known.there).set(path, name) };
  }
  return known;
}

// Both ways. Gives what is known afterwards, and what went wrong if sending did.
export async function exchange({ ask, known, mine, maySend = true, onFile = () => {} }) {
  for (let tries = 1; ; tries++) {
    const brought = await bring(ask, known, mine, onFile);
    try {
      return { known: maySend ? await send(ask, brought, mine) : brought };
    } catch (trouble) {
      if (trouble.reason !== 'busy' || tries === TRIES) return { known: brought, trouble };
      known = { ...brought, head: null }; // somebody else was quicker
      await new Promise((resolve) => setTimeout(resolve, 300 * tries * (1 + Math.random())));
    }
  }
}
export const nothingKnown = () => ({ head: null, there: new Map(), files: new Map() });

// Asks GitHub from a page. Without a key a repository that is open to all can still be read: the files come from
// its raw address then, because only sixty questions an hour are free.
export function askFromPage({ repo, api, raw }, key, request = fetch) {
  return async (method, path, { body, file, head } = {}) => {
    const open = file && !key;
    const address = open ? `${raw}/${repo}/${head}/${file}` : `${api}/repos/${repo}/${path}`;
    let response;
    try {
      response = await request(address, {
        method,
        // What the browser kept of an earlier answer may be a minute old.
        cache: open ? 'default' : 'no-store',
        headers: open ? {} : {
          accept: file ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
          ...(key && { authorization: `Bearer ${key}` }),
          ...(body && { 'content-type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        // A page that is being closed may still finish a small request.
        keepalive: Boolean(body) && body.content.length < 50000,
      });
    } catch (error) {
      throw new Trouble('offline', error.message);
    }
    const isText = file && response.ok;
    return { status: response.status, body: isText ? await response.text() : await response.json().catch(() => null) };
  };
}
