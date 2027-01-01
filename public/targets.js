// Builds the states to train: a mixed cube, a last slot with a chosen last layer, a single case.
// Every state is made backwards from solved, in the usual hold with the last layer on top.

import { OLL, PLL } from './algs.js';
import { PAIRS, PLL_ODDS, SLOT_FRONTS, ollOf, pairOf, pllOf } from './cases.js';
import { SOLVED, applyMoves, cubies, facelets, hold, invertMoves, readAlgorithm, renameMoves } from './cube.js';

export function pick(weights, random = Math.random) {
  const entries = Object.entries(weights);
  let left = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  return (entries.find(([, weight]) => (left -= weight) < 0) ?? entries.at(-1))[0];
}

const below = (n, random) => Math.floor(random() * n);
export function shuffled(n, random = Math.random) {
  const list = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = below(i + 1, random);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
const isOdd = (list) => list.some((_, i) => i) && list.flatMap((a, i) => list.slice(i + 1).filter((b) => b < a)).length % 2 === 1;

// Every state of the cube is equally likely.
export function mixedState(random = Math.random) {
  const cp = shuffled(8, random);
  const ep = shuffled(12, random);
  if (isOdd(cp) !== isOdd(ep)) [ep[0], ep[1]] = [ep[1], ep[0]];
  const twists = (n, base) => {
    const list = Array.from({ length: n }, () => below(base, random));
    const sum = list.slice(1).reduce((a, b) => a + b, 0);
    return [(base - (sum % base)) % base, ...list.slice(1)];
  };
  return facelets({ cp, co: twists(8, 3), ep, eo: twists(12, 2) });
}

const side = (moves, front) => renameMoves(moves, hold('U', front).actual);
const anySide = (moves, random) => side(moves, SLOT_FRONTS[below(4, random)]);
const top = (random) => {
  const n = below(4, random);
  return n ? [{ face: 'U', n }] : [];
};
const before = (state, ...parts) => parts.reduce((s, moves) => applyMoves(s, invertMoves(moves)), state);

// The last slot with the pair, OLL and PLL asked for. What follows a stage depends on the algorithm used
// in it, so the person's own ways, { pair: {case: way}, oll: {case: way} }, are used where they are known.
// `own` tells whether they were.
export function lastSlotState({ pair, oll, pll, ways = {} }, random = Math.random) {
  const slot = below(4, random);
  const build = (pairWay, ollWay, own) => {
    const oriented = before(SOLVED, top(random), anySide(readAlgorithm(PLL[pll]), random), top(random));
    const paired = before(oriented, anySide(readAlgorithm(ollWay), random), top(random));
    const state = before(paired, side(readAlgorithm(pairWay), SLOT_FRONTS[slot]), top(random));
    const right = pllOf(cubies(oriented)) === pll && ollOf(cubies(paired)) === oll && pairOf(state, slot) === pair;
    return right ? { state, slot, own } : null;
  };
  const [pairWay, ollWay] = [ways.pair?.[pair], ways.oll?.[oll]];
  return build(pairWay ?? PAIRS.get(pair), ollWay ?? OLL[oll], true) ?? build(PAIRS.get(pair), OLL[oll], false);
}

// One case for the drill. After one that only makes the top one colour comes a random PLL, unless the cube has to
// end solved.
export function drillState({ kind, algorithm, endSolved = true }, random = Math.random) {
  const ending = ['wv', 'oll'].includes(kind) && !endSolved ? pick({ ...PLL_ODDS, skip: 1 }, random) : 'skip';
  const after = ending === 'skip' ? [] : anySide(readAlgorithm(PLL[ending]), random);
  return before(SOLVED, top(random), after, readAlgorithm(algorithm), top(random));
}

// The algorithm as it has to be done on this very cube: with the turns of the top it needs before and after.
export function fitted(state, algorithm, done) {
  const body = algorithm.replace(/^U(2'?|')?\s+/, '');
  const turns = ['', 'U', "U'", 'U2'];
  // Some leave the cube rolled over. It has to be rolled back before the top can be turned.
  const back = ['', 'x', "x'", 'x2', 'z', "z'"].find((roll) => readAlgorithm(`${body} ${roll} U`).at(-1).face === 'U');
  for (const last of turns) {
    for (const first of turns) {
      const text = [first, body, last && back, last].filter(Boolean).join(' ');
      if (done(applyMoves(state, readAlgorithm(text)))) return text;
    }
  }
  return algorithm;
}
