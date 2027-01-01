// Follows a smart cube turn by turn: along the scramble to a case, then through the attempt.
// No page and no Bluetooth here.
//
// Phases: offline → idle → scramble → ready → solving → idle …
// `idle` means that a scramble is needed: the attempt is over, or the cube has strayed too far from it.

import { SOLVED, addMove, applyMoves, invertMoves, parseMoves, sameAxis, turn } from './cube.js';

const TOO_FAR = 3; // wrong turns after which a new scramble is quicker than undoing them

// Quarter turns that may already be done of a single, double or reverse turn.
const PARTS = { 1: [0, 1], 2: [0, 1, 2, 3], 3: [0, 3] };

// Every state met while a scramble is applied correctly, including half-done double turns
// and opposite faces turned at once or in the other order.
export function scramblePath(from, moves) {
  const path = new Map();
  let base = from;
  for (let i = 0; i < moves.length; ) {
    const group = [moves[i]];
    if (moves[i + 1] && sameAxis(moves[i].face, moves[i + 1].face)) group.push(moves[i + 1]);
    const [a, b] = group;
    for (const x of PARTS[a.n]) {
      for (const y of b ? PARTS[b.n] : [0]) {
        let state = turn(base, a.face, x);
        if (b) state = turn(state, b.face, y);
        if (!path.has(state)) path.set(state, { from: i, done: b ? [x === a.n, y === b.n] : [x === a.n] });
      }
    }
    base = applyMoves(base, group);
    i += group.length;
  }
  path.set(base, { from: moves.length, done: [] });
  return { path, target: base };
}

function fillGaps(values) {
  const known = values.flatMap((v, i) => (v == null ? [] : [i]));
  if (!known.length) return null;
  return values.map((v, i) => {
    if (v != null) return v;
    const before = known.findLast((k) => k < i);
    const after = known.find((k) => k > i);
    if (before === undefined) return values[after];
    if (after === undefined) return values[before];
    return values[before] + ((values[after] - values[before]) * (i - before)) / (after - before);
  });
}

// Milliseconds from the first turn to each turn. The cube's own clock has no Bluetooth jitter,
// but it can run fast or slow, so it is scaled to the computer's clock.
export function timeline(moves) {
  const both = moves.filter((m) => m.cube != null && m.local != null);
  const cube = both.length >= 2 ? fillGaps(moves.map((m) => m.cube)) : null;
  const clock = cube ?? fillGaps(moves.map((m) => m.local)) ?? moves.map(() => 0);

  let rate = 1;
  if (cube && both.length >= 10 && both.at(-1).cube - both[0].cube > 2000) {
    const mean = (key) => both.reduce((sum, m) => sum + m[key], 0) / both.length;
    const [mc, ml] = [mean('cube'), mean('local')];
    const covariance = both.reduce((sum, m) => sum + (m.cube - mc) * (m.local - ml), 0);
    const variance = both.reduce((sum, m) => sum + (m.cube - mc) ** 2, 0);
    const fitted = covariance / variance;
    if (fitted > 0.8 && fitted < 1.25) rate = fitted;
  }

  let last = 0;
  return clock.map((value) => (last = Math.max(last, Math.round((value - clock[0]) * rate))));
}

export class Recorder {
  phase = 'offline';
  state = SOLVED;
  moves = []; // the scramble
  wrong = []; // turns made since the cube left it
  attempt = null;
  #path = new Map();
  #target = null;
  #goal = null;
  #spot = null;

  constructor({ onFinish, now = () => performance.now() }) {
    this.onFinish = onFinish;
    this.now = now;
  }

  // Takes a way that starts where the cube is now. `goal` tells whether a state ends the attempt.
  load({ moves, goal }) {
    this.moves = moves;
    const { path, target } = scramblePath(this.state, moves);
    this.#path = path;
    this.#target = target;
    this.#goal = goal;
    if (this.phase !== 'offline') this.#locate();
  }

  // Forgets the scramble and drops an unfinished attempt.
  unload() {
    this.moves = [];
    this.wrong = [];
    this.attempt = null;
    this.#path = new Map();
    if (this.phase !== 'offline') this.phase = 'idle';
  }

  connect(state) {
    this.state = state;
    this.phase = 'idle';
    this.#locate();
  }

  // Returns true when an attempt was cut short.
  disconnect() {
    const interrupted = this.phase === 'solving';
    this.phase = 'offline';
    this.attempt = null;
    return interrupted;
  }

  turn({ move, cube, local, recovered = false }) {
    if (this.phase === 'offline') return;
    const [{ face, n }] = parseMoves(move);
    this.state = turn(this.state, face, n);

    if (this.phase === 'ready' || this.phase === 'solving') {
      if (this.phase === 'ready') this.#begin(local ?? this.now());
      this.attempt.moves.push({ move, cube: cube ?? null, local: local ?? null, recovered });
      if (this.#goal(this.state)) this.#finish(true);
      else if (this.state === this.#target) this.#locate(); // turned a face and back before starting
    } else if (this.phase === 'scramble') {
      if (this.#path.has(this.state)) return this.#locate();
      this.wrong = addMove(this.wrong, { face, n });
      if (this.wrong.length > TOO_FAR) this.phase = 'idle';
    }
  }

  // The cube's own report of its state. Returns true when it disagreed with the tracked one.
  check(state) {
    if (this.phase === 'offline' || state === this.state) return false;
    this.state = state;
    if (this.phase === 'solving') {
      this.attempt.gaps++;
      if (this.#goal(state)) this.#finish(true);
    } else if (this.phase !== 'idle') {
      this.#locate();
    }
    return true;
  }

  // Ends an attempt that did not get where it should.
  giveUp() {
    if (this.phase === 'solving') this.#finish(false);
  }

  // One entry per move of the scramble: 'done', 'now' (turn this next) or 'todo'.
  get progress() {
    const { from, done } = this.#spot ?? { from: 0, done: [] };
    const finished = this.moves.map((_, i) => i < from || done[i - from] === true);
    const next = finished.indexOf(false);
    return finished.map((isDone, i) => (isDone ? 'done' : i === next ? 'now' : 'todo'));
  }

  get undo() {
    return invertMoves(this.wrong);
  }

  #locate() {
    const spot = this.#path.get(this.state);
    this.attempt = null;
    if (!spot) {
      this.phase = 'idle';
      return;
    }
    this.#spot = spot;
    this.wrong = [];
    if (this.state !== this.#target) {
      this.phase = 'scramble';
      return;
    }
    if (this.phase !== 'solving') this.readyAt = this.now(); // otherwise the same look at the cube goes on
    this.phase = 'ready';
  }

  #begin(at) {
    this.phase = 'solving';
    this.attempt = { at: new Date().toISOString(), begunAt: at, inspection: Math.max(0, Math.round(at - this.readyAt)), moves: [], gaps: 0 };
  }

  #finish(reached) {
    const { at, inspection, moves, gaps } = this.attempt;
    const times = timeline(moves);
    const start = this.#target;
    this.unload();
    this.onFinish({
      id: crypto.randomUUID(),
      at,
      start,
      reached,
      inspection,
      gaps,
      time: times.at(-1),
      moves: moves.map((m, i) => [m.move, times[i], m.cube, m.local && Math.round(m.local), m.recovered ? 1 : 0]),
    });
  }
}
