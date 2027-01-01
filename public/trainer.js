// Goes round and round: a task from the mode, a scramble that leads to it, an attempt, its result.

import { SOLVED, formatMoves, renameMoves } from './cube.js';

const REST = 500; // ms a cube lies still before a scramble is worked out for it

export function makeRouter() {
  const worker = new Worker(new URL('solver-worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map();
  let last = 0;
  worker.onmessage = ({ data: { id, moves, error } }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error));
    else resolve(moves);
  };
  return (from, to, options) =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      worker.postMessage({ id: last, from, to, options });
    });
}

export class Trainer {
  mode = null;
  task = null; // { target, held, goal, lead, … }
  scramble = null; // moves as the person holds the cube, null while they are worked out
  last = null; // the finished attempt whose result is on the screen
  until = null; // tells when a cube left unsolved is fit for the next scramble
  #ticket = 0;
  #rest = null;

  constructor({ recorder, route, isSmart, onRecord, onChange, rest = REST }) {
    Object.assign(this, { recorder, route, isSmart, onRecord, onChange, rest });
  }

  use(mode) {
    this.mode = mode;
    this.last = null;
    this.renew();
  }

  // Another task, whatever is going on.
  renew() {
    this.recorder.unload();
    this.#choose();
    this.#prepare();
  }

  // Something has changed on the cube.
  turned() {
    if (!this.isSmart()) return;
    if (this.recorder.phase === 'offline') this.scramble = null;
    else if (this.recorder.phase === 'idle' && this.task) this.#settle();
  }

  // The mode reads an attempt; what it cannot read is not kept.
  record(attempt) {
    const { result, view, until = null } = this.mode.finish(attempt, this.task) ?? {};
    if (result) {
      const record = { id: attempt.id, at: attempt.at, mode: this.mode.id, cube: this.isSmart() ? 'smart' : 'plain', result, ...attempt };
      this.last = { record, view, task: this.task };
      this.onRecord(record);
    }
    return until;
  }

  // An attempt is over, the next one follows.
  finish(attempt) {
    const until = this.record(attempt);
    this.#choose();
    if (this.isSmart()) {
      this.until = until;
      this.#settle();
    } else {
      this.#prepare();
    }
    this.onChange(); // the result can be shown before there is another scramble
  }

  // Does not wait for the cube any longer.
  proceed() {
    this.until = null;
    this.#prepare();
  }

  #choose() {
    this.task = this.mode?.next() ?? null;
    this.scramble = null;
    this.until = null;
  }

  #settle() {
    this.#ticket++; // a scramble on its way was for another state
    this.scramble = null;
    clearTimeout(this.#rest);
    if (this.until && !this.until(this.recorder.state)) return;
    this.until = null;
    this.#rest = setTimeout(() => this.#prepare(), this.rest);
  }

  async #prepare() {
    clearTimeout(this.#rest);
    const ticket = ++this.#ticket;
    const { task, recorder } = this;
    const smart = this.isSmart();
    if (!task || (smart && recorder.phase === 'offline')) return this.onChange();
    const from = smart ? recorder.state : SOLVED;
    const moves = await this.route(from, task.target, { lead: task.lead, budget: 240 });
    if (ticket !== this.#ticket) return;
    this.scramble = renameMoves(moves, task.held.shown);
    task.scramble = from === SOLVED ? formatMoves(this.scramble) : null; // to do the same one again
    if (smart) recorder.load({ moves, goal: task.goal });
    this.onChange();
  }
}
