// Where the data of this page is kept: by the program in the terminal when the page comes from this computer, and in
// the browser when it comes from GitHub. Both homes do the same:
//   read()           everything known now: { baseline, entries, choices, summaries }
//   write(entry)     keeps an attempt, or a mark on one
//   choose(choices)  keeps what was chosen here
//   exchange()       brings news from the other devices and sends them what is new here; true when it is worth reading anew
//   note(text)       keeps how the connection to the cube goes, where there is a file for it
//   shared           how it goes with the other devices: { repo, at, trouble, … }, null when there are none

import { kindOf } from './device.js';
import { filesOf, latest, readFiles } from './records.js';
import { Trouble, askFromPage, exchange, nothingKnown } from './shared.js';

const PENDING = 'trainer.pending';
const waiting = () => JSON.parse(localStorage.getItem(PENDING) ?? '[]');
const keepWaiting = (list) => localStorage.setItem(PENDING, JSON.stringify(list));
const PATHS = { attempt: '/api/attempts', exclude: '/api/exclude' };

export class ServerHome {
  shared = null;
  #text = null; // the last answer
  #flushing = false;

  // `onTrouble` is told whether the program in the terminal has stopped answering, and then whether it is back.
  constructor(onTrouble) {
    this.onTrouble = onTrouble;
    this.flush();
  }

  async #ask() {
    const response = await fetch('/api/data');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    this.#text = await response.text();
  }

  async read() {
    if (this.#text === null) await this.#ask();
    const { shared, entries, ...data } = JSON.parse(this.#text);
    this.shared = shared;
    const unsent = waiting().map(({ path, body }) => ({ type: path === PATHS.attempt ? 'attempt' : 'exclude', ...body }));
    return { ...data, entries: [...entries, ...unsent] };
  }

  // What the program has not confirmed yet waits in the browser.
  write({ type, ...body }) {
    keepWaiting([...waiting(), { path: PATHS[type], body }]);
    return this.flush();
  }

  choose(choices) {
    return this.#post('/api/settings', choices).catch(() => this.onTrouble(true));
  }

  // A summary may have been written on this computer in the meantime, so it is asked in any case.
  async exchange() {
    const before = this.#text;
    try {
      if (this.shared) this.shared = (await this.#post('/api/exchange')).shared;
      await this.#ask();
    } catch {
      return false; // that the program does not answer shows with the next attempt
    }
    return this.#text !== before;
  }

  note(text) {
    this.#post('/api/connection', { text }).catch(() => {});
  }

  async #post(path, body = {}) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
    return response.json();
  }

  async flush() {
    if (this.#flushing) return;
    this.#flushing = true;
    try {
      while (waiting().length) {
        const [{ path, body }] = waiting();
        // A record the server refuses must not hold up the others.
        await this.#post(path, body).catch((error) => {
          if (error.status !== 400) throw error;
          console.error('Refused', path, body);
        });
        keepWaiting(waiting().slice(1));
      }
      this.onTrouble(false);
    } catch {
      this.onTrouble(true);
      setTimeout(() => this.flush(), 5000);
    } finally {
      this.#flushing = false;
    }
  }
}

// In the box: `device`, `key`, `choices`, `there` with what is known of the repository, `entry/…` for what was done
// here and `file/…` for what the other devices wrote.
export class BrowserHome {
  shared;
  #box;
  #place;
  #request;
  #key = null;
  #running = null;

  // `onTrouble` is told when the browser does not keep what it is given.
  constructor(box, place, { request, onTrouble = () => {} } = {}) {
    this.#box = box;
    this.#place = place;
    this.#request = request;
    this.onTrouble = onTrouble;
    this.shared = { repo: place.repo, device: null, at: null, trouble: null, key: false, own: 0 };
  }

  async #mine() {
    const box = this.#box;
    let device = await box.get('device');
    if (!device) {
      device = `${kindOf(navigator)}-${crypto.randomUUID().slice(0, 4)}`; // four signs to tell it from another iPhone
      await box.put('device', device);
    }
    const entries = (await box.all('entry/')).toSorted((a, b) => (a.at < b.at ? -1 : 1));
    const choices = (await box.get('choices')) ?? {};
    return { device, entries, choices, files: filesOf(device, entries, choices) };
  }

  async read() {
    const [mine, others, key] = [await this.#mine(), await this.#box.all('file/'), await this.#box.get('key')];
    this.#key = key ?? null;
    this.shared = { ...this.shared, device: mine.device, key: Boolean(key), own: mine.entries.filter(({ type }) => type === 'attempt').length };
    const all = readFiles(new Map([...others.map(({ path, text }) => [path, text]), ...mine.files]));
    return { ...all, choices: latest([all.choices, mine.choices]) };
  }

  write(entry) {
    if (entry.type === 'attempt') this.shared = { ...this.shared, own: this.shared.own + 1 };
    return this.#keep(`entry/${entry.type}/${entry.id}`, () => entry);
  }

  choose(choices) {
    return this.#keep('choices', async () => latest([(await this.#box.get('choices')) ?? {}, choices]));
  }

  async #keep(name, make) {
    try {
      await this.#box.put(name, await make());
      this.onTrouble(false);
    } catch (error) {
      console.error(error);
      this.onTrouble(true);
    }
  }

  note() {}

  exchange() {
    this.#running ??= this.#exchange(this.#key).finally(() => (this.#running = null));
    return this.#running;
  }

  // Tries a new key and keeps it if GitHub takes it. Whether it may write shows at once: a new device always has its
  // file with settings to send.
  async useKey(key) {
    await this.#running;
    const news = await this.#exchange(key);
    const { trouble } = this.shared;
    if (!['key', 'rights', 'missing'].includes(trouble)) {
      this.#key = key;
      await this.#box.put('key', key);
      this.shared = { ...this.shared, key: true };
    }
    return news;
  }
  async dropKey() {
    await this.#running;
    this.#key = null;
    await this.#box.drop('key');
    this.shared = { ...this.shared, key: false, trouble: null };
  }

  async #exchange(key) {
    const box = this.#box;
    let news = false;
    try {
      const { files: mine } = await this.#mine();
      const before = new Map((await box.all('file/')).map(({ path, name, text }) => [path, { name, text }]));
      const { head, there } = (await box.get('there')) ?? nothingKnown();
      const { known, trouble } = await exchange({
        ask: askFromPage(this.#place, key, this.#request),
        known: { head, there: new Map(there), files: before },
        mine,
        maySend: Boolean(key),
        onFile(path, file) {
          news = true;
          return box.put(`file/${path}`, { path, ...file });
        },
      });
      for (const path of before.keys()) {
        if (known.files.has(path)) continue;
        news = true;
        await box.drop(`file/${path}`);
      }
      await box.put('there', { head: known.head, there: [...known.there] });
      if (trouble) throw trouble;
      this.shared = { ...this.shared, at: new Date().toISOString(), trouble: null };
    } catch (error) {
      if (!(error instanceof Trouble)) throw error;
      this.shared = { ...this.shared, trouble: error.reason };
    }
    return news;
  }
}
