// Finds a short sequence of turns between two states with Kociemba's two-phase algorithm.
// This is where scrambles come from: the way from the cube as it is now to the case to train.

import {
  FACES, SOLVED, applyMoves, cubies, facelets, hold, inHold, inverse, invertMoves, multiply, renameMoves, sameAxis, turn,
} from './cube.js';

const TURNS = FACES.flatMap((face) => [1, 2, 3].map((n) => ({ face, n, cube: cubies(turn(SOLVED, face, n)) })));
const ALL = TURNS.map((_, i) => i);
// The second phase keeps what the first one has solved: only these turns do.
const LATER = ALL.filter((i) => 'UD'.includes(TURNS[i].face) || TURNS[i].n === 2);
const IS_LATER = ALL.map((i) => LATER.includes(i));

// Coordinates: every property of the cube that matters gets a number, and solved is always 0.
const inBase = (digits, base) => digits.reduce((sum, digit) => sum * base + digit, 0);
const choose = (n, k) => (k > n ? 0 : k === 0 ? 1 : choose(n - 1, k - 1) + choose(n - 1, k));
const CHOOSE = Array.from({ length: 12 }, (_, n) => Array.from({ length: 5 }, (_, k) => choose(n, k)));
const twistOf = (cube) => inBase(cube.co.slice(0, 7), 3);
const flipOf = (cube) => inBase(cube.eo.slice(0, 11), 2);
// Where the four edges between the top and the bottom layer are.
function sliceOf(cube) {
  let sum = 0;
  for (let i = 11, seen = 0; i >= 0; i--) if (cube.ep[i] > 7) sum += CHOOSE[11 - i][++seen];
  return sum;
}
function orderOf(pieces) {
  let rank = 0;
  for (let i = 0; i < pieces.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < pieces.length; j++) if (pieces[j] < pieces[i]) smaller++;
    rank = rank * (pieces.length - i) + smaller;
  }
  return rank;
}
const cornersOf = (cube) => orderOf(cube.cp);
const edgesOf = (cube) => orderOf(cube.ep.slice(0, 8));
const middleOf = (cube) => orderOf(cube.ep.slice(8));

// next[value * turns.length + k] is the value after turn k.
function follow(number, size, turns) {
  const next = new Uint16Array(size * turns.length);
  const example = Array(size);
  example[0] = cubies(SOLVED);
  const queue = [0];
  for (const at of queue) {
    turns.forEach((t, k) => {
      const cube = multiply(example[at], TURNS[t].cube);
      const value = number(cube);
      next[at * turns.length + k] = value;
      if (example[value]) return;
      example[value] = cube;
      queue.push(value);
    });
  }
  return next;
}

// The fewest turns that bring two coordinates home together.
function distances(a, b, sizeB, count) {
  const far = new Int8Array((a.length / count) * sizeB).fill(-1);
  far[0] = 0;
  for (let depth = 0, found = true; found; depth++) {
    found = false;
    for (let i = 0; i < far.length; i++) {
      if (far[i] !== depth) continue;
      const row = Math.floor(i / sizeB) * count;
      const column = (i % sizeB) * count;
      for (let k = 0; k < count; k++) {
        const j = a[row + k] * sizeB + b[column + k];
        if (far[j] >= 0) continue;
        far[j] = depth + 1;
        found = true;
      }
    }
  }
  return far;
}

let tables;
function build() {
  const twist = follow(twistOf, 2187, ALL);
  const flip = follow(flipOf, 2048, ALL);
  const slice = follow(sliceOf, 495, ALL);
  const corners = follow(cornersOf, 40320, LATER);
  const edges = follow(edgesOf, 40320, LATER);
  const middle = follow(middleOf, 24, LATER);
  return {
    twist, flip, slice, corners, edges, middle,
    farTwist: distances(twist, slice, 495, ALL.length),
    farFlip: distances(flip, slice, 495, ALL.length),
    farCorners: distances(corners, middle, 24, LATER.length),
    farEdges: distances(edges, middle, 24, LATER.length),
  };
}

// Neighbouring turns of one face are pointless, and opposite faces need only one order.
const allowed = (t, last) => last < 0 || (Math.floor(t / 3) !== Math.floor(last / 3) && (Math.floor(t / 3) + 3) !== Math.floor(last / 3));

// Turns that solve the cube: the shortest found within `budget` milliseconds.
// They do not start on the axis of the face `after`, so they never take back the turn before them.
export function solve(cube, { budget = 60, after } = {}) {
  tables ??= build();
  const t = tables;
  const deadline = performance.now() + budget;
  const path = [];
  let best = null;
  let nodes = 0;
  let late = false;
  const fits = (i, last) => (path.length || !after ? allowed(i, last) : !sameAxis(TURNS[i].face, after));

  const second = (corners, edges, middle, left, last) => {
    if (Math.max(t.farCorners[corners * 24 + middle], t.farEdges[edges * 24 + middle]) > left) return false;
    if (!left) return true;
    for (let k = 0; k < LATER.length; k++) {
      if (!fits(LATER[k], last)) continue;
      path.push(LATER[k]);
      const [c, e, m] = [t.corners[corners * 10 + k], t.edges[edges * 10 + k], t.middle[middle * 10 + k]];
      if (second(c, e, m, left - 1, LATER[k])) return true;
      path.pop();
    }
    return false;
  };

  const finish = () => {
    const depth = path.length;
    const reached = path.reduce((state, i) => multiply(state, TURNS[i].cube), cube);
    const [corners, edges, middle] = [cornersOf(reached), edgesOf(reached), middleOf(reached)];
    const most = Math.min(best ? best.length - 1 - depth : 11, 11);
    const least = Math.max(t.farCorners[corners * 24 + middle], t.farEdges[edges * 24 + middle]);
    for (let left = least; left <= most; left++) {
      if (!second(corners, edges, middle, left, path.at(-1) ?? -1)) continue;
      best = path.slice();
      path.length = depth;
      return;
    }
  };

  const first = (twist, flip, slice, left) => {
    if (Math.max(t.farTwist[twist * 495 + slice], t.farFlip[flip * 495 + slice]) > left) return;
    const last = path.at(-1) ?? -1;
    if (!left) {
      if (last < 0 || !IS_LATER[last]) finish(); // otherwise a shorter first phase has been here
      return;
    }
    if (++nodes % 512 === 0) late = performance.now() > deadline;
    for (const i of ALL) {
      if (late && best) return;
      if (!fits(i, last)) continue;
      path.push(i);
      first(t.twist[twist * 18 + i], t.flip[flip * 18 + i], t.slice[slice * 18 + i], left - 1);
      path.pop();
    }
  };

  for (let depth = 0; !(late && best) && depth < (best?.length ?? 30); depth++) {
    first(twistOf(cube), flipOf(cube), sliceOf(cube), depth);
    late = performance.now() > deadline;
  }
  return best.map((i) => ({ face: TURNS[i].face, n: TURNS[i].n }));
}

// Turns that lead from one state to another. With `lead`, the first few are random, so that
// the same case is not set up the same way each time and does not give itself away.
export function route(from, to, { lead = 0, budget = 120, random = Math.random } = {}) {
  const start = [];
  while (start.length < lead) {
    const face = FACES[Math.floor(random() * 6)];
    if (!start.length || !sameAxis(start.at(-1).face, face)) start.push({ face, n: 1 + Math.floor(random() * 3) });
  }
  const after = start.at(-1)?.face;
  const missing = multiply(inverse(cubies(to)), cubies(applyMoves(from, start)));

  // One search finds a short way, not the shortest. Looking from other sides and backwards as well
  // saves several turns in the same time.
  const ways = ['U', 'R', 'F'].flatMap((up) => {
    const held = hold(up);
    const from = (cube) => cubies(inHold(facelets(cube), held));
    const there = solve(from(missing), { budget: budget / 6, after: after && held.shown[after] });
    const back = invertMoves(solve(from(inverse(missing)), { budget: budget / 6 }));
    const undoes = after && back.length && sameAxis(back[0].face, held.shown[after]);
    return (undoes ? [there] : [there, back]).map((moves) => renameMoves(moves, held.actual));
  });
  return [...start, ...ways.toSorted((a, b) => a.length - b.length)[0]];
}
