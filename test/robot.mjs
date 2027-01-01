// Solves a cube the way a CFOP solver does: cross, four pairs, OLL, PLL. States are in the usual hold,
// with the cross at the bottom.

import { OLL, PLL } from '../public/algs.js';
import { PAIRS, SLOT_FRONTS, f2lDone, ollOf, pairOf, pllOf } from '../public/cases.js';
import { shortestCrosses } from '../public/cross.js';
import { SOLVED, applyMoves, cubies, hold, readAlgorithm, renameMoves, turn } from '../public/cube.js';

const FOUR = [0, 1, 2, 3];
const top = (n) => (n ? [{ face: 'U', n }] : []);
const at = (algorithm, front) => renameMoves(readAlgorithm(algorithm), hold('U', front).actual);
const slotDone = ({ cp, co, ep, eo }, slot) => cp[4 + slot] === 4 + slot && !co[4 + slot] && ep[8 + slot] === 8 + slot && !eo[8 + slot];
const crossed = ({ ep, eo }) => [4, 5, 6, 7].every((i) => ep[i] === i && !eo[i]);

function solvePair(state) {
  const cube = cubies(state);
  const open = FOUR.filter((slot) => !slotDone(cube, slot));
  for (const slot of open) {
    const algorithm = PAIRS.get(pairOf(state, slot));
    if (!algorithm) continue;
    for (const n of FOUR) {
      const moves = [...top(n), ...at(algorithm.replace(/^U\S* /, ''), SLOT_FRONTS[slot])];
      const after = cubies(applyMoves(state, moves));
      if (slotDone(after, slot) && FOUR.every((i) => open.includes(i) || slotDone(after, i)) && crossed(after)) return moves;
    }
  }
  // Pieces are stuck in one another's slots: take a pair out and look again.
  for (const slot of open) {
    for (const algorithm of ["R U R'", "R U' R'"]) {
      const out = at(algorithm, SLOT_FRONTS[slot]);
      const rest = open.some((i) => PAIRS.has(pairOf(applyMoves(state, out), i)));
      if (rest) return [...out, ...solvePair(applyMoves(state, out))];
    }
  }
  throw new Error('No pair can be solved');
}

function solveLayer(state, algorithm, test) {
  for (const front of SLOT_FRONTS) {
    for (const n of FOUR) {
      const moves = [...top(n), ...at(algorithm, front)];
      if (test(cubies(applyMoves(state, moves)))) return moves;
    }
  }
  throw new Error(`${algorithm} does not work`);
}

// The parts of a solution, one after another; what is done already gives an empty part.
export function solveCfop(state) {
  const parts = {};
  const play = (name, moves) => {
    parts[name] = moves;
    state = applyMoves(state, moves);
  };
  play('cross', shortestCrosses(state)[0]);
  for (const k of [1, 2, 3, 4]) play(`pair${k}`, f2lDone(cubies(state)) ? [] : solvePair(state));
  const oll = ollOf(cubies(state));
  play('oll', oll === 'skip' ? [] : solveLayer(state, OLL[oll], (cube) => ollOf(cube) === 'skip' && f2lDone(cube)));
  const pll = pllOf(cubies(state));
  play('pll', pll === 'skip' ? [] : solveLayer(state, PLL[pll], (cube) => pllOf(cube) === 'skip' && f2lDone(cube)));
  play('end', top(FOUR.find((n) => turn(state, 'U', n) === SOLVED)));
  return parts;
}
