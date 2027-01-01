// Reads a solution that a person has written down: how far it gets, and how long the cross could have been.

import { crossLength } from './cross.js';
import { FACES, OPPOSITE, addMove, cubies, hold, inHold, readAlgorithm, renameMoves, sameAxis, turn } from './cube.js';

// The same keys when the keyboard is switched to Ukrainian.
const KEYS = { к: 'r', г: 'u', а: 'f', в: 'd', д: 'l', и: 'b', ь: 'm', у: 'e', і: 's', ч: 'x', н: 'y', я: 'z', ц: 'w', є: "'" };
const COUNTS = { '': '', 2: '2', "2'": '2', "'2": '2', "'": "'", 3: "'", "3'": '' };

// Turns in the usual notation, however they were typed. `unknown` is the first thing that is not a turn.
export function readTurns(text) {
  let plain = [...text.replace(/\/\/.*$/gm, ' ')]
    .map((sign) => {
      const key = KEYS[sign.toLowerCase()];
      return key ? (sign === sign.toLowerCase() ? key : key.toUpperCase()) : sign;
    })
    .join('')
    .replace(/[’‘ʼ′`´"]/g, "'")
    .replace(/[(),.;·]/g, ' ');
  // Small letters mean wide turns, but not when there is nothing else.
  if (!/[URFDLB]/.test(plain)) plain = plain.replace(/[urfdlb]/g, (letter) => letter.toUpperCase());

  const turns = [];
  const next = /\s*(?:([urfdlb])(w?)|([mes])|([xyz]))(2'|'2|2|3'|3|')?/iy;
  while (plain.slice(next.lastIndex).trim()) {
    const from = next.lastIndex;
    const match = next.exec(plain);
    if (!match) return { turns, unknown: plain.slice(from).trim().split(/\s/)[0] };
    const [, face, wide, slice, rotation, times = ''] = match;
    turns.push((face ? (wide ? face.toLowerCase() : face) : slice ? slice.toUpperCase() : rotation.toLowerCase()) + COUNTS[times]);
  }
  return { turns, unknown: null };
}

const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const crossOf = Object.fromEntries(FACES.map((face) => [face, EDGE_NAMES.flatMap((name, i) => (name.includes(face) ? [i] : []))]));
const slotsOf = Object.fromEntries(
  FACES.map((face) => [
    face,
    CORNER_NAMES.flatMap((name, corner) => {
      if (!name.includes(face)) return [];
      const colours = [...name].filter((letter) => letter !== face);
      return [{ corner, colours, edge: EDGE_NAMES.findIndex((edge) => colours.every((letter) => edge.includes(letter))) }];
    }),
  ]),
);
const edgeDone = ({ ep, eo }, i) => ep[i] === i && !eo[i];
const crossDone = (cube, face) => crossOf[face].every((i) => edgeDone(cube, i));
const pairsDone = (cube, face) => slotsOf[face].filter(({ corner, edge }) => cube.cp[corner] === corner && !cube.co[corner] && edgeDone(cube, edge));

const lengthOf = (moves) => moves.reduce(addMove, []).length;
const isRotation = (turn) => 'xyz'.includes(turn[0]);
const HOLDS = ['D', 'U', 'F', 'B', 'R', 'L'].flatMap((up) => ['F', 'B', 'R', 'L', 'U', 'D'].filter((front) => !sameAxis(up, front)).map((front) => up + front));

// `usual` is how the person tends to hold the cube, 'DF' for yellow up and green in front. People forget to write
// that they turned the whole cube over, so when the cross does not work out from there, other holds are tried.
export function readPlan(start, turns, usual = 'DF') {
  const moves = readAlgorithm(turns.join(' '));
  const first = isRotation(turns[0]) ? 'UF' : usual; // a rotation at the start is from the hold of the scramble
  // How the cube is held for the first turn: a turn of the top and one of the front name the two faces.
  const at = turns.findIndex((one) => !isRotation(one));
  const rotations = (at < 0 ? turns : turns.slice(0, at)).join(' ');
  const [top, front] = ['U', 'F'].map((letter) => readAlgorithm(`${rotations} ${letter}`)[0].face);
  const tries = [...new Set([first, usual, 'UF', ...HOLDS])].map((name) => {
    const held = hold(...name);
    const list = renameMoves(moves, held.actual);
    const states = [start];
    for (const { face, n } of list) states.push(turn(states.at(-1), face, n));
    return { hold: held.actual[top] + held.actual[front], list, states, cubes: states.map(cubies) };
  });

  const finished = tries.flatMap((one) =>
    FACES.flatMap((face) => {
      const at = one.cubes.findIndex((cube) => crossDone(cube, face));
      if (at < 0) return [];
      const whole = crossDone(one.cubes.at(-1), face);
      return [{ ...one, face, at, whole, pairs: whole ? pairsDone(one.cubes.at(-1), face) : [] }];
    }),
  );
  const best = finished.toSorted((a, b) => b.whole - a.whole || b.pairs.length - a.pairs.length)[0];
  if (best) return { ...told(start, best), cross: lengthOf(best.list.slice(0, best.at)), broken: !best.whole, pairs: best.pairs.map(({ colours }) => colours) };

  // No cross: the white or yellow one that is closest, up to a turn of its own layer.
  const close = tries.flatMap((one, i) =>
    ['U', 'D'].flatMap((face) =>
      [0, 1, 2, 3].map((n) => {
        const cube = cubies(turn(one.states.at(-1), face, n));
        const wrong = crossOf[face].filter((edge) => !edgeDone(cube, edge));
        // Another hold, or a cross on top, has to be clearly better: an edge can fall into place by chance.
        const likely = (i === 0 ? 1.5 : 0) + (OPPOSITE[face] === one.hold[0] ? 1 : 0) - (n ? 0.1 : 0);
        return { ...one, face, n, cube, wrong, worth: 4 - wrong.length + likely };
      }),
    ),
  );
  const near = close.toSorted((a, b) => b.worth - a.worth)[0];
  const report = told(start, near);
  return {
    ...report,
    cross: null,
    broken: false,
    pairs: [],
    // The turn of the bottom that would finish the cross, or bring its edges to their places.
    missing: near.n ? { face: hold(...report.hold).shown[near.face], n: near.n } : null,
    wrong: near.wrong.map((edge) => ({ colours: [...EDGE_NAMES[edge]], flipped: near.cube.ep[edge] === edge })),
  };
}

function told(start, { hold: held, face, list }) {
  const [best, other] = [face, OPPOSITE[face]].map((one) => crossLength(inHold(start, hold(OPPOSITE[one]))));
  return { hold: held, face, turns: lengthOf(list), best, other };
}
