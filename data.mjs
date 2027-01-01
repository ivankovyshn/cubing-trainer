// The data folder of this computer:
//   baseline.jsonl   the 30 solves recorded before training, never changed
//   training.jsonl   every attempt made on this computer, one line each, only ever added to
//   settings.json    what was chosen here, with the time of each choice
//   summaries        what Claude wrote about each day, one file for a day, such as 2026-12-29.md
//   connection.log   how the connection to the cube goes
//   shared.json      the repository on GitHub that brings all devices together, when there is one
//   others           what the other devices wrote, brought from there

import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { askThroughGh } from './github.mjs';
import { asChoices, filesOf, latest, readFiles, readLines, withoutTurns } from './public/records.js';
import { Trouble, exchange, nameOf, nothingKnown } from './public/shared.js';

const SYSTEMS = { darwin: 'mac', win32: 'windows' };

function replaceFile(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, text);
  renameSync(`${file}.new`, file);
}
const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
// Files below a folder, by their paths in it, with slashes on every system.
function readFolder(folder) {
  if (!existsSync(folder)) return new Map();
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile() && !one.name.endsWith('.new'));
  return new Map(
    files.map(({ parentPath, name }) => {
      const file = join(parentPath, name);
      return [file.slice(folder.length + 1).replaceAll('\\', '/'), readFileSync(file, 'utf8')];
    }),
  );
}

export class DataFolder {
  shared = null; // { repo, at, trouble }: with what, when last, and what stood in the way
  #folder;
  #entries; // made on this computer, in the order they were written
  #choices;
  #device;
  #known = null; // what is there on GitHub
  #running = null;

  constructor(folder) {
    this.#folder = folder;
    mkdirSync(folder, { recursive: true });
    const training = this.#file('training.jsonl');
    const text = readText(training);
    if (text && !text.endsWith('\n')) appendFileSync(training, '\n'); // the last write was cut short
    this.#entries = this.#lines('training.jsonl');
    this.#choices = asChoices(this.#json('settings.json') ?? {});
    const sharing = this.#json('shared.json');
    if (sharing) this.share(sharing.repo, sharing.devices);
  }

  #file(name) {
    return join(this.#folder, name);
  }
  #lines(name) {
    return readLines(readText(this.#file(name)), () => console.warn(`Пропускаю пошкоджений рядок у ${this.#file(name)}`));
  }
  #json(name) {
    try {
      return JSON.parse(readText(this.#file(name)) || 'null');
    } catch {
      console.warn(`Не читається ${this.#file(name)}, обходжуся без нього`);
      return null;
    }
  }

  // The same folder may be used on a Mac and on Windows; each of them is a device of its own.
  share(repo, devices = {}) {
    const system = process.platform;
    if (!devices[system]) {
      devices = { ...devices, [system]: `${SYSTEMS[system] ?? system}-${randomBytes(2).toString('hex')}` };
      replaceFile(this.#file('shared.json'), `${JSON.stringify({ repo, devices }, null, 2)}\n`);
    }
    this.#device = devices[system];
    this.shared = { repo, at: null, trouble: null };
  }

  #summaries() {
    return [...readFolder(this.#file('summaries'))].filter(([name]) => /^\d{4}-\d\d-\d\d\.md$/.test(name)).map(([name, text]) => [`summaries/${name}`, text]);
  }

  // All that is known here, from this computer and from the other devices.
  read() {
    const all = readFiles(new Map([...readFolder(this.#file('others')), ...this.#summaries()]));
    const baseline = this.#lines('baseline.jsonl');
    return {
      ...all,
      baseline: baseline.length ? baseline : all.baseline,
      entries: [...all.entries, ...this.#entries.map(withoutTurns)],
      choices: latest([all.choices, this.#choices]),
      shared: this.shared,
    };
  }

  knows(id) {
    const isIt = (entry) => entry.type === 'attempt' && entry.id === id;
    return this.#entries.some(isIt) || this.read().entries.some(isIt);
  }

  add(entry) {
    appendFileSync(this.#file('training.jsonl'), `${JSON.stringify(entry)}\n`);
    this.#entries.push(entry);
  }

  choose(choices) {
    this.#choices = latest([this.#choices, choices]);
    replaceFile(this.#file('settings.json'), JSON.stringify(this.#choices, null, 2));
  }

  note(text) {
    appendFileSync(this.#file('connection.log'), `${new Date().toISOString()} ${text}\n`);
  }

  // Brings what is new on the other devices and sends them what is new here. True when something was brought.
  exchange(ask = askThroughGh(this.shared?.repo)) {
    if (!this.shared) return Promise.resolve(false);
    this.#running ??= this.#exchange(ask).finally(() => (this.#running = null));
    return this.#running;
  }

  async #exchange(ask) {
    const others = (path) => this.#file(join('others', path));
    let news = false;
    try {
      this.#known ??= { ...nothingKnown(), files: new Map(await Promise.all([...readFolder(this.#file('others'))].map(async ([path, text]) => [path, { name: await nameOf(text), text }]))) };
      const before = this.#known.files;
      const mine = new Map([...filesOf(this.#device, this.#entries, this.#choices), ...this.#summaries()]);
      const { known, trouble } = await exchange({
        ask, known: this.#known, mine,
        onFile(path, { text }) {
          news = true;
          replaceFile(others(path), text);
        },
      });
      for (const path of before.keys()) {
        if (known.files.has(path)) continue;
        news = true;
        rmSync(others(path), { force: true });
      }
      this.#known = known;
      if (trouble) throw trouble;
      this.shared = { ...this.shared, at: new Date().toISOString(), trouble: null };
    } catch (error) {
      if (!(error instanceof Trouble)) throw error;
      this.shared = { ...this.shared, trouble: error.reason };
    }
    return news;
  }
}
