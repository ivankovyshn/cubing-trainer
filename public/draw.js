// Pictures of the cube. A state is given as it is held, last layer on top; `names` tells the real
// colour behind each letter of it.

import { CORNERS, EDGES, STICKERS, cubies } from './cube.js';
import { h, svg } from './dom.js';

const COLOURS = { U: '#f7f7f5', R: '#c8202b', F: '#12924a', D: '#f6cf1b', L: '#f2761b', B: '#1d5fc4' };
const NAMES = { U: 'білий', R: 'червоний', F: 'зелений', D: 'жовтий', L: 'помаранчевий', B: 'синій' };
export const colourName = (face) => NAMES[face];
export const YELLOW_UP = { U: 'D', D: 'U', F: 'F', B: 'B', R: 'L', L: 'R' }; // green in front
const BLANK = 'var(--blank)';

// Where the corners and the edges of the top are in the picture from above, in the order of cube.js
const CORNER_SPOTS = [[74, 74], [26, 74], [26, 26], [74, 26]];
const EDGE_SPOTS = [[74, 50], [50, 74], [26, 50], [50, 26]];
// Where each piece of the top goes, by the place it is in now. A turn of the whole top says nothing, so the one
// that leaves the least to move is made first.
export function pathsOf(state) {
  const { cp, ep } = cubies(state);
  const ways = [0, 1, 2, 3].map((k) => {
    const [corners, edges] = [cp, ep].map((pieces) => pieces.slice(0, 4).map((piece) => (piece - k + 4) % 4));
    const [c, e] = [corners, edges].map((list) => list.filter((to, from) => to !== from).length);
    return { corners, edges, order: [c + e, Math.max(c, e), c] };
  });
  const [{ corners, edges }] = ways.toSorted((a, b) => a.order.map((value, i) => value - b.order[i]).find(Boolean) ?? 0);
  return { corners, edges };
}
function arrows(state) {
  const { corners, edges } = pathsOf(state);
  const arrow = ([x1, y1], [x2, y2], isBoth) => {
    const long = Math.hypot(x2 - x1, y2 - y1);
    const [dx, dy] = [(x2 - x1) / long, (y2 - y1) / long];
    const at = (along, across = 0) => `${(x1 + dx * along - dy * across).toFixed(1)},${(y1 + dy * along + dx * across).toFixed(1)}`;
    const head = (tip, back) => svg('polygon', { points: [at(tip), at(back, 4), at(back, -4)].join(' ') });
    return [svg('path', { d: `M${at(isBoth ? 9 : 0)}L${at(long - 9)}` }), head(long - 1, long - 10), isBoth && head(1, 10)];
  };
  const draw = (list, spots) =>
    list.map((to, from) => to !== from && !(list[to] === from && to < from) && arrow(spots[from], spots[to], list[to] === from));
  return svg('g', { class: 'arrows' }, draw(corners, CORNER_SPOTS), draw(edges, EDGE_SPOTS));
}

// The layer from above, with the stickers around it. `only` leaves the colour of the top and greys the rest,
// `arrows` show where its pieces go.
export function topView(state, names, { only = false, arrows: isMoving = false, label } = {}) {
  const paint = (i) => (only && state[i] !== 'U' ? BLANK : COLOURS[names[state[i]]]);
  const cell = (x, y, width, height, i) => svg('rect', { x, y, width, height, rx: 2, fill: paint(i) });
  const at = (k) => 15 + 24 * k;
  return svg(
    'svg',
    { viewBox: '0 0 100 100', class: 'cube-picture', role: 'img', 'aria-label': label ?? 'Верхній шар' },
    svg('rect', { x: 12, y: 12, width: 76, height: 76, rx: 4, fill: 'var(--body)' }),
    [0, 1, 2].flatMap((k) => [
      ...[0, 1, 2].map((row) => cell(at(k), at(row), 22, 22, 3 * row + k)),
      cell(at(k), 91, 22, 7, 18 + k),
      cell(91, at(2 - k), 7, 22, 9 + k),
      cell(at(2 - k), 2, 22, 7, 45 + k),
      cell(2, at(k), 7, 22, 36 + k),
    ]),
    isMoving && arrows(state),
  );
}

// The cube from the front right, the front left or the back left. Stickers outside `lit` are dimmed.
// `links` join stickers of one colour with a line, of opposite colours with a dashed one.
export function sideView(state, names, { from = 'front', lit, links = [], blank = () => false, label } = {}) {
  const [a, b] = { front: [1, 1], left: [-1, 1], back: [-1, -1] }[from]; // the side of x and of z that is seen
  const point = ([x, y, z]) => `${(50 + 17 * (b * x - a * z) * 0.866).toFixed(1)},${(52 + 17 * ((a * x + b * z) * 0.5 - y)).toFixed(1)}`;
  const quad = ({ pos, normal }, half) => {
    const flat = [0, 1, 2].filter((axis) => !normal[axis]);
    const centre = pos.map((value, axis) => value + normal[axis] / 2);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      .map(([p, q]) => {
        const corner = [...centre];
        corner[flat[0]] += p * half;
        corner[flat[1]] += q * half;
        return point(corner);
      })
      .join(' ');
  };
  const seen = STICKERS.map((sticker, i) => ({ ...sticker, i })).filter(({ normal: [x, y, z] }) => y > 0 || a * x + b * z > 0);
  const centre = (i) => point(STICKERS[i].pos.map((value, axis) => value + STICKERS[i].normal[axis] / 2));
  return svg(
    'svg',
    { viewBox: '0 0 100 104', class: 'cube-picture', role: 'img', 'aria-label': label ?? 'Кубик' },
    seen.map((sticker) => svg('polygon', { points: quad(sticker, 0.505), fill: 'var(--body)' })),
    seen.map((sticker) =>
      svg('polygon', {
        points: quad(sticker, 0.44),
        fill: blank(sticker.i) ? BLANK : COLOURS[names[state[sticker.i]]],
        // Where the top colour looks tells how to turn the cube, so it stays visible next to the links.
        opacity: !lit || lit.has(sticker.i) ? 1 : links.length && state[sticker.i] === 'U' ? 0.62 : 0.28,
      }),
    ),
    links.map(({ places, same }) => {
      const points = places.map(centre).join(' ');
      return [svg('polyline', { points, class: 'link-edge' }), svg('polyline', { points, class: same ? 'link' : 'link opposite' })];
    }),
  );
}

export const swatch = (colour) => h('i', { className: 'swatch', style: `background: ${COLOURS[colour]}` });

// The stickers of a pair, wherever its two pieces are.
export function pairStickers(state, slot) {
  const { cp, ep } = cubies(state);
  return new Set([...CORNERS[cp.indexOf(4 + slot)], ...EDGES[ep.indexOf(8 + slot)]]);
}
