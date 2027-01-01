// How the person does the cases of the last slot and the last layer. A smart cube has seen it; the algorithms in
// algs.js stand in where it has not.

import { fingerprints, topDone } from './analysis.js';
import { OLL, PLL } from './algs.js';
import { PAIRS, f2lDone, pllOf, stateBefore } from './cases.js';
import { applyMoves, cubies, parseMoves, readAlgorithm, turn, writeAlgorithm } from './cube.js';
import { counted, stagesOf } from './history.js';
import { ownWays } from './stats.js';
import { lastSlotState } from './targets.js';

const LONGEST = { pair: 12, oll: 16, pll: 20 }; // turns; anything longer was a rescue after a mistake
const USUAL = { pair: (name) => PAIRS.get(name), oll: (name) => OLL[name], pll: (name) => PLL[name] };
const DONE = { pair: () => true, oll: topDone, pll: (cube) => pllOf(cube) === 'skip' };

// What takes long is worked out once.
function remember(work) {
  const known = new Map();
  return (...key) => {
    const text = key.join('|');
    if (!known.has(text)) known.set(text, work(...key));
    return known.get(text);
  };
}
// A turn can get lost on its way from the cube, and then what is left solves nothing.
const works = remember((kind, name, way) => {
  const usual = USUAL[kind](name);
  const moves = parseMoves(way);
  const isDone = (cube) => f2lDone(cube) && DONE[kind](cube);
  return Boolean(usual) && [0, 1, 2, 3].some((n) => isDone(cubies(applyMoves(turn(stateBefore(usual), 'U', n), moves))));
});

// The turns of each case the person has shown, { case: turns }, the latest ones. What is done in the trainer of
// single cases comes last: a new algorithm is tried there first.
export function waysOf(data, kind) {
  const trained = counted(data, kind, 'smart').filter(({ result }) => result.ok && result.way);
  const stages = [...stagesOf(data, kind), ...trained.map(({ result }) => ({ name: result.name.split(' ')[1], way: result.way }))];
  return ownWays(stages.filter(({ name, way }) => way && works(kind, name, way)), LONGEST[kind]);
}

// The algorithms of a case, the person's own first. A pair goes into the slot in front on the right; the last layer
// may be taken from any side.
export const algorithmsOf = remember((kind, name, way) => {
  const usual = USUAL[kind](name);
  if (!way) return [usual];
  const moves = parseMoves(way);
  const sides = fingerprints(moves).slice(0, kind === 'pair' ? 1 : 4);
  const isUsual = sides.includes(fingerprints(readAlgorithm(usual))[0]);
  return isUsual ? [usual] : [writeAlgorithm(moves, kind === 'pair' ? ['F'] : undefined), usual];
});

// A last slot with the pair, OLL and PLL asked for, and the algorithms that lead through exactly these.
export function lastSlotOf(data, wanted, random) {
  const ways = Object.fromEntries(Object.keys(LONGEST).map((kind) => [kind, waysOf(data, kind)]));
  const { state, own } = lastSlotState({ ...wanted, ways }, random);
  // Nothing comes after the PLL, so there the own algorithm always fits.
  const algorithms = Object.fromEntries(Object.entries(wanted).map(([kind, name]) => [kind, algorithmsOf(kind, name, own || kind === 'pll' ? ways[kind][name] : undefined)[0]]));
  return { state, algorithms };
}
