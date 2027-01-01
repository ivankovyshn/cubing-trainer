// 3×3 in the centres' frame: white up (U), green front (F).
// A state is 54 stickers in URFDLB order, the same string smart cubes and Kociemba solvers use.

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
export const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
export const SOLVED = FACES.map((face) => face.repeat(9)).join('');

const NORMAL = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };

// Cubie under row r, column c of a face, looking straight at that face.
const CELL = {
  U: (r, c) => [c - 1, 1, r - 1],
  R: (r, c) => [1, 1 - r, 1 - c],
  F: (r, c) => [c - 1, 1 - r, 1],
  D: (r, c) => [c - 1, -1, 1 - r],
  L: (r, c) => [-1, 1 - r, c - 1],
  B: (r, c) => [1 - c, 1 - r, -1],
};

// Where a clockwise quarter turn of a face sends a point.
const SPIN = {
  U: ([x, y, z]) => [-z, y, x],
  R: ([x, y, z]) => [x, z, -y],
  F: ([x, y, z]) => [y, -x, z],
  D: ([x, y, z]) => [z, y, -x],
  L: ([x, y, z]) => [x, -z, y],
  B: ([x, y, z]) => [-y, x, z],
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Every sticker: the cubie it is on, each coordinate −1, 0 or 1, and the direction it faces.
export const STICKERS = FACES.flatMap((face) =>
  Array.from({ length: 9 }, (_, i) => ({ pos: CELL[face](Math.floor(i / 3), i % 3), normal: NORMAL[face] })),
);

const PLACE = new Map(STICKERS.map(({ pos, normal }, i) => [`${pos}|${normal}`, i]));

// SOURCE[face][i] is the place whose sticker lands on place i after a clockwise turn.
const SOURCE = Object.fromEntries(
  FACES.map((face) => {
    const source = STICKERS.map((_, i) => i);
    STICKERS.forEach(({ pos, normal }, i) => {
      if (dot(pos, NORMAL[face]) === 1) source[PLACE.get(`${SPIN[face](pos)}|${SPIN[face](normal)}`)] = i;
    });
    return [face, source];
  }),
);

export function turn(state, face, n = 1) {
  const source = SOURCE[face];
  for (let k = 0; k < n; k++) {
    let next = '';
    for (let i = 0; i < 54; i++) next += state[source[i]];
    state = next;
  }
  return state;
}

export const applyMoves = (state, moves) => moves.reduce((s, { face, n }) => turn(s, face, n), state);
export const sameAxis = (a, b) => a === b || OPPOSITE[a] === b;

export function parseMoves(text) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const match = /^([URFDLB])(2|')?$/.exec(token);
      if (!match) throw new Error(`Unknown move: ${token}`);
      return { face: match[1], n: { 2: 2, "'": 3 }[match[2]] ?? 1 };
    });
}

export const formatMove = ({ face, n }) => face + ['', '', '2', "'"][n];
export const formatMoves = (moves) => moves.map(formatMove).join(' ');

export const invertMoves = (moves) => moves.toReversed().map(({ face, n }) => ({ face, n: 4 - n }));

// Adds a turn to a list, merging it with an earlier turn of the same face when nothing blocks it.
export function addMove(moves, { face, n }) {
  for (let i = moves.length - 1; i >= 0 && sameAxis(moves[i].face, face); i--) {
    if (moves[i].face !== face) continue;
    const sum = (moves[i].n + n) % 4;
    return sum ? moves.with(i, { face, n: sum }) : moves.toSpliced(i, 1);
  }
  return [...moves, { face, n }];
}

// Pieces. Corners URF UFL ULB UBR DFR DLF DBL DRB, edges UR UF UL UB DR DF DL DB FR FL BL BR.
// `cp[i]` is the piece at place i, `co[i]` its twist; `ep` and `eo` are the same for edges.

export const CORNERS = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
export const EDGES = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];

const looks = (places) =>
  new Map(
    places.flatMap((place, piece) =>
      place.map((_, twist) => [place.map((_, k) => SOLVED[place.at(k - twist)]).join(''), [piece, twist]]),
    ),
  );
const CORNER_LOOKS = looks(CORNERS);
const EDGE_LOOKS = looks(EDGES);

export function cubies(state) {
  const read = (places, known) =>
    places.map((place) => {
      const found = known.get(place.map((i) => state[i]).join(''));
      if (!found) throw new Error('Impossible cube');
      return found;
    });
  const corners = read(CORNERS, CORNER_LOOKS);
  const edges = read(EDGES, EDGE_LOOKS);
  return { cp: corners.map((c) => c[0]), co: corners.map((c) => c[1]), ep: edges.map((e) => e[0]), eo: edges.map((e) => e[1]) };
}

export function facelets({ cp, co, ep, eo }) {
  const state = [...SOLVED];
  const paint = (places, pieces, twists) =>
    places.forEach((place, i) =>
      place.forEach((home, k) => (state[place[(k + twists[i]) % place.length]] = SOLVED[places[pieces[i]][k]])),
    );
  paint(CORNERS, cp, co);
  paint(EDGES, ep, eo);
  return state.join('');
}

// First a, then b.
export const multiply = (a, b) => ({
  cp: b.cp.map((from) => a.cp[from]),
  co: b.cp.map((from, i) => (a.co[from] + b.co[i]) % 3),
  ep: b.ep.map((from) => a.ep[from]),
  eo: b.ep.map((from, i) => (a.eo[from] + b.eo[i]) % 2),
});

export function inverse({ cp, co, ep, eo }) {
  const back = { cp: [], co: [], ep: [], eo: [] };
  cp.forEach((piece, i) => ((back.cp[piece] = i), (back.co[piece] = (3 - co[i]) % 3)));
  ep.forEach((piece, i) => ((back.ep[piece] = i), (back.eo[piece] = eo[i])));
  return back;
}

// Ways to hold the cube. `actual` tells which face stands where a hold has U, R, F …, `shown` is the reverse.

const FRONT = { U: 'F', D: 'F', R: 'F', L: 'F', F: 'D', B: 'U' };
const faceOf = (normal) => FACES.find((face) => dot(NORMAL[face], normal) === 1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const known = new Map();

export function hold(up, front = FRONT[up]) {
  const key = up + front;
  if (!known.has(key)) {
    const axes = [cross(NORMAL[up], NORMAL[front]), NORMAL[up], NORMAL[front]];
    const place = (v) => [0, 1, 2].map((i) => v[0] * axes[0][i] + v[1] * axes[1][i] + v[2] * axes[2][i]);
    const actual = Object.fromEntries(FACES.map((face) => [face, faceOf(place(NORMAL[face]))]));
    known.set(key, {
      actual,
      shown: Object.fromEntries(FACES.map((face) => [actual[face], face])),
      places: STICKERS.map(({ pos, normal }) => PLACE.get(`${place(pos)}|${place(normal)}`)),
    });
  }
  return known.get(key);
}

// The stickers as the person holding the cube sees them, still named by their real colours.
export const seen = (state, held) => held.places.map((i) => state[i]).join('');
// The same, with the colours renamed as if this hold were the usual one: solved stays solved.
export const inHold = (state, held) => held.places.map((i) => held.shown[state[i]]).join('');
// The way back from it.
export function outOfHold(state, held) {
  const stickers = Array(54);
  held.places.forEach((place, i) => (stickers[place] = held.actual[state[i]]));
  return stickers.join('');
}
export const renameMoves = (moves, names) => moves.map((move) => ({ ...move, face: names[move.face] }));

// The cube in a mirror, left and right swapped. Solved stays solved.
const SWAPPED = { R: 'L', L: 'R' };
const ACROSS = STICKERS.map(({ pos: [x, y, z], normal: [a, b, c] }) => PLACE.get(`${[-x, y, z]}|${[-a, b, c]}`));
export const mirror = (state) => ACROSS.map((i) => SWAPPED[state[i]] ?? state[i]).join('');
// An algorithm of face turns done with the other hand: R becomes L', U becomes U'.
export const mirrorAlgorithm = (text) =>
  text.replace(/([URFDLB])(2'?|')?/g, (_, face, turns = '') => `${SWAPPED[face] ?? face}${{ '': "'", "'": '' }[turns] ?? '2'}`);

// Algorithms as people write them: rotations, wide and slice turns, brackets with a count, U2'.
// The answer is what a smart cube reports: turns of faces named by their centres.

const ROTATE = {
  x: { U: 'F', B: 'U', D: 'B', F: 'D' },
  y: { L: 'F', B: 'L', R: 'B', F: 'R' },
  z: { R: 'U', D: 'R', L: 'D', U: 'L' },
};
const COMPOUND = {
  r: ['x', 'L'], l: ["x'", 'R'], u: ['y', 'D'], d: ["y'", 'U'], f: ['z', 'B'], b: ["z'", 'F'],
  M: ["x'", "L'", 'R'], E: ["y'", 'U', "D'"], S: ['z', "F'", 'B'],
};
const COUNT = { '': 1, 2: 2, "'": 3, "2'": 2 };

// How the cube is held after a rotation: `held` tells which face stands where the hands have U, R, F …
function rotated(held, axis, n) {
  for (let k = 0; k < n; k++) {
    const before = held;
    held = { ...held };
    for (const [to, from] of Object.entries(ROTATE[axis])) held[to] = before[from];
  }
  return held;
}

export function readAlgorithm(text) {
  const flat = text.replace(/\(([^()]*)\)(\d?)/g, (_, inside, times) => ` ${inside} `.repeat(Number(times || 1)));
  let held = Object.fromEntries(FACES.map((face) => [face, face]));
  const moves = [];
  const play = (symbol, n) => {
    if (ROTATE[symbol]) {
      held = rotated(held, symbol, n);
    } else if (COMPOUND[symbol]) {
      for (const part of COMPOUND[symbol]) play(part[0], (COUNT[part.slice(1)] * n) % 4);
    } else if (n) {
      moves.push({ face: held[symbol], n });
    }
  };
  for (const token of flat.split(/\s+/).filter(Boolean)) {
    const match = /^([URFDLBurfdlbMESxyz])(2'|2|')?$/.exec(token);
    if (!match) throw new Error(`Unknown move: ${token}`);
    play(match[1], COUNT[match[2] ?? '']);
  }
  return moves;
}

// The other way round: turns of faces written the way hands do them, with wide and slice turns where those are
// easier. Every sign costs as much as it is awkward, and the cheapest writing wins. `fronts` are the faces that
// may be in front at the beginning.
const AWKWARD = { U: 1, R: 1, F: 1.4, L: 2, D: 1.5, B: 3, r: 1.15, l: 2.2, f: 1.8, d: 3.2, u: 3.2, b: 4, M: 1.9, S: 1.95, E: 4, x: 1.6, y: 2, z: 3 };
const ENDINGS = ['', '', '2', "'"];
const times = (sign, n) => [sign[0], ((sign[1] ? 3 : 1) * n) % 4]; // the sign done n times: a face or an axis, and how often

export function writeAlgorithm(moves, fronts = ['F', 'R', 'B', 'L']) {
  // For every number of moves made, the cheapest way to get there, for each way to hold the cube.
  const ways = Array.from({ length: moves.length + 1 }, () => new Map());
  const offer = (i, held, cost, text) => {
    const key = held.U + held.F;
    if (!(ways[i].get(key)?.cost <= cost)) ways[i].set(key, { held, cost, text });
  };
  for (const front of fronts) offer(0, hold('U', front).actual, 0, []);
  for (let i = 0; i < moves.length; i++) {
    const [one, two] = [moves[i], moves[i + 1]];
    for (const { held, cost, text } of [...ways[i].values()]) {
      for (const axis of 'xyz') for (const n of [1, 2, 3]) offer(i, rotated(held, axis, n), cost + AWKWARD[axis], [...text, axis + ENDINGS[n]]);
    }
    for (const { held, cost, text } of ways[i].values()) {
      const say = (sign, n, next, used) => offer(i + used, next, cost + AWKWARD[sign] * (n === 2 ? 1.2 : 1), [...text, sign + ENDINGS[n]]);
      for (const face of FACES) if (held[face] === one.face) say(face, one.n, held, 1);
      for (const [sign, [turning, ...faces]] of Object.entries(COMPOUND)) {
        const needed = (n) => faces.map((face) => times(face, n)).map(([face, count]) => held[face] + count);
        const made = (faces.length > 1 ? [one, two] : [one]).map((move) => move && move.face + move.n);
        for (const n of [1, 2, 3]) {
          if (needed(n).toSorted().join() === made.toSorted().join()) say(sign, n, rotated(held, ...times(turning, n)), faces.length);
        }
      }
    }
  }
  return [...ways.at(-1).values()].reduce((best, way) => (way.cost < best.cost ? way : best)).text.join(' ');
}
