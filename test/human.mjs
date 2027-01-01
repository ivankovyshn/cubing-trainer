// Translates what a person does (rotations, wide turns, slices) into what a smart cube reports:
// turns of faces named by their centre colour.

import { FACES, addMove, applyMoves, formatMove, invertMoves, parseMoves, SOLVED } from '../public/cube.js';

// After a rotation, the face now standing at KEY was at VALUE before.
const ROTATE = {
  x: { U: 'F', B: 'U', D: 'B', F: 'D' },
  y: { L: 'F', B: 'L', R: 'B', F: 'R' },
  z: { R: 'U', D: 'R', L: 'D', U: 'L' },
};

// Wide and slice turns as a rotation plus turns of outer faces.
const COMPOUND = {
  r: ['x', "L"], l: ["x'", "R"], u: ['y', 'D'], d: ["y'", 'U'], f: ['z', 'B'], b: ["z'", 'F'],
  M: ["x'", "L'", 'R'], E: ["y'", 'U', "D'"], S: ['z', "F'", 'B'],
};

export function toTurns(text) {
  let held = Object.fromEntries(FACES.map((face) => [face, face]));
  const turns = [];
  const times = (suffix) => ({ '': 1, 2: 2, "'": 3 })[suffix];

  const play = (symbol, n) => {
    if (ROTATE[symbol]) {
      for (let k = 0; k < n; k++) {
        const before = held;
        held = { ...held };
        for (const [to, from] of Object.entries(ROTATE[symbol])) held[to] = before[from];
      }
    } else if (COMPOUND[symbol]) {
      for (const part of COMPOUND[symbol]) play(part[0], (times(part.slice(1)) * n) % 4);
    } else if (n) {
      turns.push({ face: held[symbol], n });
    }
  };
  for (const token of text.split(/\s+/).filter(Boolean)) play(token[0], times(token.slice(1)));
  return turns;
}

// A cube reports quarter turns only.
export const quarters = (turns) =>
  turns.flatMap(({ face, n }) => (n === 2 ? [{ face, n: 1 }, { face, n: 1 }] : [{ face, n }]));

// Builds a solve from named parts, and the scramble that makes those parts solve the cube.
export function buildSolve(parts) {
  const text = Object.values(parts);
  const ends = {};
  Object.keys(parts).forEach((name, i) => (ends[name] = quarters(toTurns(text.slice(0, i + 1).join(' '))).length));
  const turns = toTurns(text.join(' '));
  const scramble = invertMoves(turns).reduce(addMove, []);
  return {
    ends,
    moves: quarters(turns).map(formatMove),
    scramble: scramble.map(formatMove).join(' '),
    start: applyMoves(SOLVED, scramble),
  };
}

export const EXAMPLES = {
  // White cross held at the bottom, T orientation, T permutation, final U2.
  whiteCross: {
    cross: "x2 D' R2 F' L D2 B'",
    pair1: "U R U' R'",
    pair2: "y U' R U R' U R U R'",
    pair3: "y' U L' U' L",
    pair4: "y2 U R U2 R' U R U' R'",
    oll: "U F R U R' U' F'",
    pll: "R U R' U' R' F R2 U' R' U' R U R' F'",
    end: 'U2',
  },
  // Yellow cross, wide turns in OLL and slices in PLL, no final turn.
  yellowCross: {
    cross: "F R' D2 L B",
    pair1: "U' L' U L",
    pair2: "y U R U' R'",
    pair3: "y U' R U' R' U R U R'",
    pair4: "y2 U R U2 R' U' R U R'",
    oll: "r U R' U' r' F R F'",
    pll: "M2 U M U2 M' U M2",
    end: '',
  },
};

export { parseMoves };
