// What the page knows: the attempts, what is chosen, the summaries. Where it is kept is the matter of home.js.

import { readSolve } from './analysis.js';
import { counted } from './history.js';
import { gather, latest } from './records.js';

const DEFAULTS = {
  cube: 'smart',
  cross: 'white',
  hold: 'DF', // yellow up and green in front: how the cube is held to plan the cross
  f2l: { metronome: true, pace: 2.5, alarm: false, only: true },
  side: 'right', // where the pair of Winter Variation goes in
  oll: null, // chosen cases; null means the usual ones
  pll: null,
  wv: null,
  wvLeft: null, // the ones chosen on the left; null means the same as on the right
  '2gll': null,
};
const SOON = 120000; // ms; attempts go to the other devices together, not one by one
const OFTEN = 30000; // ms; news is not asked for more often than that
const PASSING = ['offline', 'busy', 'limit']; // trouble that is worth another try

export class Store {
  version = 0; // grows with every change, so that the page knows what to draw anew
  attempts = [];
  solves = []; // recorded before training
  summaries = []; // { day, text }, the latest first
  settings;
  isBusy = false; // an exchange with the other devices is going on
  #home;
  #defaults;
  #entries = [];
  #choices = {};
  #written = []; // since the page was opened
  #baseline = 0;
  #sending = null;
  #asked = -Infinity;

  constructor(home, data, { defaults, onChange = () => {} } = {}) {
    this.#home = home;
    this.#defaults = { ...DEFAULTS, ...defaults };
    this.onChange = onChange;
    this.#take(data);
  }

  static async open(home, options) {
    return new Store(home, await home.read(), options);
  }

  get shared() {
    return this.#home.shared;
  }

  #take({ baseline, entries, choices, summaries }) {
    this.version++;
    if (baseline.length !== this.#baseline) {
      this.#baseline = baseline.length;
      this.solves = baseline.filter(({ type }) => type === 'solve').map(readSolve).filter((solve) => solve?.whole);
    }
    this.#entries = [...entries, ...this.#written]; // the last of them may have come after the reading began
    this.attempts = gather(this.#entries);
    this.#choices = latest([choices, this.#choices]);
    this.#settle();
    this.summaries = summaries;
  }

  #settle() {
    const chosen = Object.fromEntries(Object.entries(this.#choices).map(([name, { value }]) => [name, value]));
    this.settings = { ...this.#defaults, ...chosen, f2l: { ...DEFAULTS.f2l, ...chosen.f2l } };
  }

  // Attempts that count, oldest first: with one kind of cube, or with both.
  counted(mode, cube) {
    return counted(this, mode, cube);
  }

  // A record with `replaces` puts right another one. What was written is never changed: both stay there.
  add(record) {
    this.#write({ type: 'attempt', ...record });
  }

  exclude(id, value) {
    this.#write({ type: 'exclude', id, value, at: new Date().toISOString() });
  }

  #write(entry) {
    this.version++;
    this.#written.push(entry);
    this.#entries = [...this.#entries, entry];
    this.attempts = gather(this.#entries);
    this.#home.write(entry);
    this.#soon();
  }

  set(changes) {
    this.version++;
    const at = new Date().toISOString();
    const choices = Object.fromEntries(Object.entries(changes).map(([name, value]) => [name, { value, at }]));
    this.#choices = { ...this.#choices, ...choices };
    this.#settle();
    this.#home.choose(choices);
    this.#soon();
  }

  #soon() {
    this.#sending ??= setTimeout(() => this.refresh(true), SOON);
  }
  // Something was written that the other devices have not got yet.
  get isWaiting() {
    return this.#sending !== null;
  }

  // Brings news from the other devices and sends them what is new here.
  async refresh(now = false) {
    if (!now && performance.now() - this.#asked < OFTEN) return;
    this.#asked = performance.now();
    clearTimeout(this.#sending);
    this.#sending = null;
    await this.#renew(() => this.#home.exchange());
    if (PASSING.includes(this.shared?.trouble)) this.#soon();
  }

  async #renew(act) {
    this.isBusy = true;
    this.onChange();
    try {
      if (await act()) this.#take(await this.#home.read());
    } finally {
      this.isBusy = false;
      this.onChange();
    }
  }

  useKey(key) {
    return this.#renew(() => this.#home.useKey(key));
  }
  async dropKey() {
    await this.#home.dropKey();
    this.onChange();
  }

  note(text) {
    this.#home.note(text);
  }
}
