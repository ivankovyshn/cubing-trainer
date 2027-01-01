// Reads an attempt: when each stage ended, how long the hands stood still, which cases came up.
// Turns are { face, n, t }, t in milliseconds since the first turn, faces named by their centres.

import { SLOT_FRONTS, f2lDone, ollOf, pairOf, pllOf } from './cases.js';
import {
  FACES, OPPOSITE, SOLVED, addMove, cubies, formatMoves, hold, inHold, parseMoves, renameMoves, sameAxis, turn,
} from './cube.js';

const FOUR = [0, 1, 2, 3];
const crossDone = ({ ep, eo }) => FOUR.every((i) => ep[4 + i] === 4 + i && !eo[4 + i]);
const slotsDone = ({ cp, co, ep, eo }) =>
  FOUR.filter((i) => cp[4 + i] === 4 + i && !co[4 + i] && ep[8 + i] === 8 + i && !eo[8 + i]);
export const topDone = ({ co, eo }) => FOUR.every((i) => !co[i] && !eo[i]);
const solvedButTop = (state) => FOUR.some((k) => turn(state, 'U', k) === SOLVED);

// An attempt as seen with the last layer on top.
function follow(start, turns, held) {
  const moves = renameMoves(turns, held.shown);
  const states = [inHold(start, held)];
  for (const { face, n } of moves) states.push(turn(states.at(-1), face, n));
  return {
    moves,
    states,
    cubes: states.map(cubies),
    end: moves.length,
    at: (count) => (count ? moves[count - 1].t : 0), // when that many turns were made
  };
}
const firstFrom = (from, end, test) => {
  for (let i = from; i <= end; i++) if (test(i)) return i;
  return -1;
};

// Turns as a person would write them: halves joined, turns of the top at both ends left out.
export function tidy(moves) {
  const joined = moves.reduce(addMove, []);
  const inner = joined.findIndex(({ face }) => face !== 'U');
  return inner < 0 ? [] : joined.slice(inner, joined.findLastIndex(({ face }) => face !== 'U') + 1);
}

// The cross can be on any face. The right one is the first to have both layers finished.
function findCross(start, turns) {
  let best = null;
  for (const face of FACES) {
    const held = hold(OPPOSITE[face]);
    const run = follow(start, turns, held);
    const f2l = firstFrom(0, run.end, (i) => f2lDone(run.cubes[i]));
    if (f2l < 0) continue;
    const cross = firstFrom(0, run.end, (i) => crossDone(run.cubes[i]));
    if (!best || f2l < best.f2l || (f2l === best.f2l && cross < best.cross)) best = { ...run, face, held, cross, f2l };
  }
  return best;
}
export const f2lFace = (state) => FACES.find((face) => f2lDone(cubies(inHold(state, hold(OPPOSITE[face])))));

// Cross and pairs. `pause` is the time from the end of the previous pair to the next turn.
export function readF2l(start, turns) {
  const run = findCross(start, turns);
  if (!run) return null;
  const { cubes, states, at, cross } = run;
  const ends = FOUR.map((k) => firstFrom(cross, run.end, (i) => crossDone(cubes[i]) && slotsDone(cubes[i]).length > k));
  const pairs = [];
  ends.forEach((end, k) => {
    const from = k ? ends[k - 1] : cross;
    if (end === from) return; // came together with the one before
    const before = slotsDone(cubes[from]);
    pairs.push({
      number: k + 1,
      slot: slotsDone(cubes[end]).find((slot) => !before.includes(slot)),
      pause: run.moves[from].t - at(from),
      time: at(end) - at(from),
      state: states[from],
    });
  });
  const gaps = run.moves.slice(1, run.f2l).map(({ t }, i) => t - run.moves[i].t);
  return { face: run.face, held: run.held, cross: at(cross), time: at(run.f2l), pairs, gaps, ends, run };
}

// The last pair, OLL and PLL. Recognition lasts until the first turn that is not one of the top.
export function readLast(start, turns, held, from = 0) {
  return readEnd(follow(start, turns, held), from);
}
function readEnd({ moves, states, cubes, at, end }, from) {
  const f2l = firstFrom(from, end, (i) => f2lDone(cubes[i]));
  const oll = f2l < 0 ? -1 : firstFrom(f2l, end, (i) => f2lDone(cubes[i]) && topDone(cubes[i]));
  const pll = oll < 0 ? -1 : firstFrom(oll, end, (i) => solvedButTop(states[i]));

  const stage = (begin, finish, name) => {
    if (finish < 0) return null;
    const part = moves.slice(begin, finish);
    const inner = part.findIndex(({ face }) => face !== 'U');
    if (inner < 0) return { name: 'skip', recognition: 0, execution: 0, way: '' };
    return {
      name: String(name),
      recognition: part[inner].t - at(begin),
      execution: part.at(-1).t - part[inner].t,
      way: formatMoves(tidy(part)),
    };
  };

  const slot = FOUR.find((i) => !slotsDone(cubes[from]).includes(i));
  const pair = slot === undefined ? null : stage(from, f2l, pairOf(states[from], slot));
  if (pair) {
    pair.slot = slot;
    // Written down as if the slot were in front on the right.
    pair.way = formatMoves(renameMoves(parseMoves(pair.way), hold('U', SLOT_FRONTS[slot]).shown));
  }
  return {
    time: at(end) - (moves[from]?.t ?? 0),
    pair,
    oll: f2l < 0 ? null : stage(f2l, oll, ollOf(cubes[f2l])),
    pll: oll < 0 ? null : stage(oll, pll, pllOf(cubes[oll])),
    last: pll < 0 ? 0 : at(end) - at(pll),
  };
}

// The same turns, whichever side they were made from; opposite faces have no order.
export function fingerprints(moves) {
  return SLOT_FRONTS.map((front) => {
    const list = renameMoves(tidy(moves), hold('U', front).shown);
    for (let i = 1; i < list.length; i++) {
      if (sameAxis(list[i - 1].face, list[i].face) && list[i - 1].face > list[i].face) list.splice(i - 1, 2, list[i], list[i - 1]);
    }
    return formatMoves(list);
  });
}

// A drill: one case, one algorithm. `known` are the algorithms taught for it, `patience` is how long the hands may
// rest, in ms, where one algorithm could have ended and another begun.
export function readDrill(start, turns, held, inspection, known, patience = 0) {
  const { moves, cubes, end } = follow(start, turns, held);
  const inner = moves.findIndex(({ face }) => face !== 'U');
  if (inner < 0) return null;
  // Both layers whole on the way means one step was finished and another begun,
  // unless the taught algorithm itself is made of two.
  const isNext = (i) => f2lDone(cubes[i]) && moves.slice(i).some(({ face }) => face !== 'U') && moves[i].t - moves[i - 1].t >= patience;
  const whole = firstFrom(inner + 1, end - 1, isNext) > 0;
  const [own] = fingerprints(moves);
  return {
    recognition: inspection + moves[inner].t,
    execution: moves.at(-1).t - moves[inner].t,
    way: formatMoves(tidy(moves)),
    looks: whole && !known.some((algorithm) => fingerprints(algorithm).includes(own)) ? 2 : 1,
  };
}

// The turns of a record. The first recordings hold some of them twice, with the same time on the cube's clock.
export function turnsOf({ moves }) {
  const seen = new Set();
  return moves
    .filter(([, , clock]) => clock == null || (!seen.has(clock) && seen.add(clock)))
    .map(([move, t]) => ({ ...parseMoves(move)[0], t }));
}

// A whole recorded solve.
export function readSolve({ start, moves }) {
  const turns = turnsOf({ moves });
  const f2l = readF2l(start, turns);
  if (!f2l) return null;
  const { run, ends, ...rest } = f2l;
  return {
    time: turns.at(-1).t,
    f2l: rest,
    // Pieces of the cross were swapped until the very end: such a solve says nothing about pairs.
    whole: ends[3] > run.cross && rest.pairs.length > 1,
    last: readEnd(run, ends[2]),
  };
}
