// The cross at the bottom: the fewest turns it takes and the shortest ways to do it.

import { FACES, OPPOSITE, SOLVED, cubies, turn } from './cube.js';

// An edge has 24 spots: twelve places, and two ways to be there. The cross is four edges.
const TURNS = FACES.flatMap((face) => [1, 2, 3].map((n) => ({ face, n, to: goesTo(cubies(turn(SOLVED, face, n))) })));
function goesTo({ ep, eo }) {
  const to = Array(24);
  ep.forEach((from, i) => [0, 1].forEach((flip) => (to[2 * from + flip] = 2 * i + ((flip + eo[i]) % 2))));
  return to;
}
const spotsOf = ({ ep, eo }) => [4, 5, 6, 7].map((piece) => 2 * ep.indexOf(piece) + eo[ep.indexOf(piece)]);
const numberOf = ([a, b, c, d]) => ((a * 24 + b) * 24 + c) * 24 + d;
const after = ([a, b, c, d], to) => [to[a], to[b], to[c], to[d]];

let known;
function distances() {
  if (known) return known;
  known = new Uint8Array(24 ** 4).fill(255);
  let layer = [spotsOf(cubies(SOLVED))];
  known[numberOf(layer[0])] = 0;
  for (let depth = 1; layer.length; depth++) {
    const next = [];
    for (const spots of layer) {
      for (const { to } of TURNS) {
        const moved = after(spots, to);
        const i = numberOf(moved);
        if (known[i] < 255) continue;
        known[i] = depth;
        next.push(moved);
      }
    }
    layer = next;
  }
  return known;
}

export const crossLength = (state) => distances()[numberOf(spotsOf(cubies(state)))];

// Turns at the back are the hardest to do and to foresee, those of the front come next.
const awkward = (moves) => moves.reduce((sum, { face, n }) => sum + ({ B: 3, F: 1, U: 1 }[face] ?? 0) + (n === 2 ? 0.5 : 0), 0);

export function shortestCrosses(state, limit = Infinity) {
  const far = distances();
  const found = [];
  const search = (spots, path) => {
    const left = far[numberOf(spots)];
    if (!left) return found.push(path);
    const last = path.at(-1)?.face;
    for (const { face, n, to } of TURNS) {
      if (last === OPPOSITE[face] && last > face) continue; // the same two turns in the other order
      const moved = after(spots, to);
      if (far[numberOf(moved)] === left - 1) search(moved, [...path, { face, n }]);
    }
  };
  search(spotsOf(cubies(state)), []);
  return found.toSorted((a, b) => awkward(a) - awkward(b)).slice(0, limit);
}
