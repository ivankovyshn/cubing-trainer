// Names the cases of the last slot and the last layer.
// Everything here is in the usual hold: the last layer is U, solved is solved.

import { F2L, OLL, PLL, TWO_GLL, WV } from './algs.js';
import { SOLVED, applyMoves, cubies, hold, inHold, invertMoves, readAlgorithm, turn } from './cube.js';

const FOUR = [0, 1, 2, 3];
const SKIP = 'skip';
const spin = (list, k) => FOUR.map((i) => list[(i + k) % 4]);
const least = (options) => options.toSorted()[0];

export const stateBefore = (algorithm) => applyMoves(SOLVED, invertMoves(readAlgorithm(algorithm)));

// The same case seen from its four sides; the second one ignores a turn of the top as well.
const topLooks = ({ co, eo }) => FOUR.map((k) => `${spin(co, k)}|${spin(eo, k)}`);
const layerLooks = ({ cp, co, ep, eo }) =>
  FOUR.map((k) => {
    const from = (pieces, u) => spin(pieces, k).map((piece) => (piece - k + u + 4) % 4);
    return `${spin(co, k)}|${spin(eo, k)}|${least(FOUR.map((u) => `${from(cp, u)}|${from(ep, u)}`))}`;
  });

const index = (looks, cases) =>
  new Map([[SOLVED, SKIP], ...cases.map(([name, algorithm]) => [stateBefore(algorithm), name])].map(
    ([state, name]) => [least(looks(cubies(state))), name],
  ));
const OLL_NAMES = index(topLooks, Object.entries(OLL));
const PLL_NAMES = index(layerLooks, Object.entries(PLL));
const TWO_GLL_NAMES = index(layerLooks, TWO_GLL.map(([name, , algorithm]) => [name, algorithm]));

export const ollOf = (cube) => OLL_NAMES.get(least(topLooks(cube)));
export const pllOf = (cube) => PLL_NAMES.get(least(layerLooks(cube)));
export const twoGllOf = (cube) => TWO_GLL_NAMES.get(least(layerLooks(cube)));

// How often a case comes up by itself: 4 for most, less for those that look the same from several sides.
const odds = (looks, algorithms) =>
  Object.fromEntries(
    Object.entries(algorithms).map(([name, algorithm]) => {
      const seen = looks(cubies(stateBefore(algorithm)));
      return [name, 4 / seen.filter((look) => look === seen[0]).length];
    }),
  );
export const OLL_ODDS = odds(topLooks, OLL);
export const PLL_ODDS = odds(layerLooks, PLL);

export const f2lDone = ({ cp, co, ep, eo }) =>
  [4, 5, 6, 7].every((i) => cp[i] === i && !co[i]) && [4, 5, 6, 7, 8, 9, 10, 11].every((i) => ep[i] === i && !eo[i]);

// Slots are numbered 0 front right, 1 front left, 2 back left, 3 back right.
// Turning the whole cube brings any of them to the front right.
export const SLOT_FRONTS = ['F', 'L', 'B', 'R'];
const facing = (state, slot) => inHold(state, hold('U', SLOT_FRONTS[slot]));

// Where the two pieces of a slot are, whatever the turn of the top.
// Pieces stuck in other slots make no usual case: then the answer is null.
export function pairOf(state, slot = 0) {
  const { cp, co, ep, eo } = cubies(facing(state, slot));
  const [corner, edge] = [cp.indexOf(4), ep.indexOf(8)];
  if (corner > 4 || (edge > 3 && edge !== 8)) return null;
  const place = (i, u) => (i < 4 ? (i + u) % 4 : 'home');
  return least(FOUR.map((u) => [place(corner, u), co[corner], place(edge, u), eo[edge]].join()));
}
export const PAIRS = new Map(F2L.map((algorithm) => [pairOf(stateBefore(algorithm)), algorithm]));

// Winter Variation: the pair is joined on top, the rest of F2L is done and the edges will come out oriented.
const INSERT = readAlgorithm("R U' R'");
const joined = cubies(stateBefore("R U' R'"));
const CORNER = joined.cp.indexOf(4);
const EDGE = joined.ep.indexOf(8);
function winterKey(state) {
  for (const u of FOUR) {
    const turned = turn(state, 'U', u);
    const { cp, co, ep, eo } = cubies(turned);
    if (cp[CORNER] !== 4 || co[CORNER] !== joined.co[CORNER] || ep[EDGE] !== 8 || eo[EDGE] !== joined.eo[EDGE]) continue;
    const after = cubies(applyMoves(turned, INSERT));
    return f2lDone(after) && !after.eo.includes(1) ? after.co.slice(0, 4).join('') : null;
  }
  return null;
}
// The usual picture of a case: the pair lies above its slot, on the right.
export function winterPose(state) {
  return FOUR.map((u) => turn(state, 'U', u)).find((turned) => {
    const { cp, ep } = cubies(turned);
    return cp[0] === 4 && ep[0] === 8;
  });
}
const WINTER_NAMES = new Map(WV.map(([algorithm], i) => [winterKey(stateBefore(algorithm)), `WV${i + 1}`]));

export const winterOf = (state, slot = 0) => WINTER_NAMES.get(winterKey(facing(state, slot)));
