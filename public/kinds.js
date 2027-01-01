// What the trainers of single cases train: OLL, PLL, Winter Variation and 2GLL. Their cases, pictures and words.

import { topDone } from './analysis.js';
import { TWO_GLL, WV, WV_BASIC } from './algs.js';
import { f2lDone, stateBefore, winterPose } from './cases.js';
import { SOLVED, cubies, mirror, mirrorAlgorithm } from './cube.js';
import { h } from './dom.js';
import { YELLOW_UP, pairStickers, sideView, swatch, topView } from './draw.js';
import { stagesOf } from './history.js';
import { cornerFacts, edgeFacts, looksOf, poseOf } from './recognition.js';
import { caseTimes, drillCases } from './stats.js';
import { algorithmsOf, waysOf } from './ways.js';

const flat = (state) => f2lDone(cubies(state)) && topDone(cubies(state));
const solved = (state) => state === SOLVED;

// OLL and PLL by what one sees first
export const OLL_GROUPS = [
  ['Хрест угорі', '21 22 23 24 25 26 27', 'Усі ребра вже орієнтовані.'],
  ['Точка', '1 2 3 4 17 18 19 20', 'Жодне ребро не орієнтоване.'],
  ['Лінія', '51 52 55 56', 'Два ребра навпроти, жодного кута.'],
  ['Кутик', '47 48 49 50 53 54', 'Два ребра поруч, жодного кута.'],
  ['Квадрат і блискавки', '5 6 7 8 11 12 39 40'],
  ['Рибки', '9 10 35 37'],
  ['Хід конем', '13 14 15 16'],
  ['Букви P, T, C і W', '31 32 43 44 33 45 34 46 36 38'],
  ['Незручні', '29 30 41 42'],
  ['Кути вже орієнтовані', '28 57'],
];
export const PLL_GROUPS = [
  ['Лише ребра', 'Ua Ub H Z', 'Фари з усіх чотирьох боків.'],
  ['Лише кути', 'Aa Ab E', 'Усі ребра на місцях.'],
  ['Сусідні кути', 'T F Ja Jb Ra Rb', 'Фари лише з одного боку.'],
  ['G', 'Ga Gb Gc Gd', 'Фари з одного боку, на місці тільки один кут і одне ребро.'],
  ['Кути навхрест', 'Na Nb V Y', 'Фар немає з жодного боку.'],
];
const SLOWEST = 8; // cases the training starts with

const portrait = (picture) => (one) => h('figure', { className: 'look' }, picture(one));
// OLL or PLL. The person's own algorithm comes first, and the picture shows the case the way it is done by it.
function lastLayer(kind, groups, picture, more) {
  const title = kind.toUpperCase();
  const words = new Map(groups.map(([name, , text]) => [name, text]));
  const inSolves = (store) => caseTimes(stagesOf(store, kind));
  const before = (store) => new Map([...inSolves(store)].map(([key, { time }]) => [`${title} ${key}`, time]));
  const slow = (times) => new Set([...times].toSorted(([, a], [, b]) => b - a).slice(0, SLOWEST).map(([name]) => name));
  return {
    title,
    casesOf(store) {
      const ways = waysOf(store, kind);
      return groups.flatMap(([group, keys]) => keys.split(' ').map((key) => {
        const algorithms = algorithmsOf(kind, key, ways[key]);
        return { key, name: `${title} ${key}`, group, algorithms, isOwn: key in ways, pose: stateBefore(algorithms[0]) };
      }));
    },
    // The slowest ones of the solves before training, always the same until something is chosen.
    usual(store) {
      const names = slow(before({ attempts: [], solves: store.solves }));
      return ({ name }) => names.has(name);
    },
    picture,
    before, // how long the cases take in solves, known before there was any training here
    presets(store) {
      const seen = before(store);
      const here = [...drillCases(store.counted(kind)).values()].filter(({ now }) => now !== null).map(({ name, now }) => [name, now]);
      const names = slow(new Map([...seen, ...here]));
      return ['Вибрати лише:', [
        { text: 'найповільніші', fits: ({ name }) => names.has(name) },
        { text: 'нові', about: 'Яких ще не було ні у збірках, ні тут', fits: ({ name }) => !seen.has(name) && !here.some(([one]) => one === name) },
      ]];
    },
    group: (name) => words.get(name) && h('p', null, words.get(name)),
    looks: portrait(picture),
    patience: 700,
    ...more,
  };
}

// The pair goes in on the right, or on the left: then everything is as in a mirror.
export const SIDES = { right: 'справа', left: 'зліва' };
const winterCases = WV.flatMap((algorithms, i) => {
  const key = `WV${i + 1}`;
  const right = { key, name: key, side: 'right', group: i < WV_BASIC ? 'Базові' : 'Решта', algorithms, pose: winterPose(stateBefore(algorithms[0])) };
  return [right, { ...right, name: `${key} ${SIDES.left}`, side: 'left', algorithms: algorithms.map(mirrorAlgorithm), pose: mirror(right.pose) }];
});
function winterPicture({ name, side, pose }) {
  const left = side === 'left';
  const lit = pairStickers(pose, left ? 1 : 0);
  return sideView(pose, YELLOW_UP, { from: left ? 'left' : 'front', blank: (i) => !lit.has(i) && pose[i] !== 'U' && i % 9 !== 4, label: name });
}

// Two stickers next to what they are to one another, in the picture and in words.
const factRows = (state, facts) =>
  h('ul', { className: 'signs' }, facts.map(({ text, places, same }) =>
    h('li', null, h('span', { className: 'swatches' }, places.map((i) => swatch(YELLOW_UP[state[i]]))), h('span', null, `${text}: `, h('b', { className: same ? 'same' : 'opposite' }, same ? 'однакові' : 'опозит')))));
const signs = (title, state, facts, label) =>
  h('figure', { className: 'look' }, h('figcaption', null, title), sideView(state, YELLOW_UP, { lit: new Set(facts.flatMap(({ places }) => places)), links: facts, label }), factRows(state, facts));

const twoGllCases = TWO_GLL.map(([name, colour, ...algorithms]) => {
  const group = name.replace(/U?\d+$/, '');
  return { key: name, name, colour, algorithms, group, pose: looksOf(group, algorithms[0])[0] };
});
const COLOURS = [['blue', 'сині'], ['green', 'зелені'], ['orange', 'помаранчеві'], ['grey', 'сірі'], ['', 'без кольору']];

// `key` names a case whichever side it is done on, `name` tells the side as well: each side has its own times.
export const KINDS = {
  oll: lastLayer('oll', OLL_GROUPS, ({ name, pose }) => topView(pose, YELLOW_UP, { only: true, label: name }), {
    about: 'Один алгоритм, щоб верх став одного кольору. Під картинкою твій час, спершу зі збірок.',
    done: flat,
    failed: 'Верх не став одного кольору',
  }),
  pll: lastLayer('pll', PLL_GROUPS, ({ name, pose }) => topView(pose, YELLOW_UP, { arrows: true, label: name }), {
    about: 'Верх уже одного кольору, один алгоритм до зібраного кубика. Під картинкою твій час, спершу зі збірок. Фари: дві однакові наліпки на кутах одного боку.',
    done: solved,
    failed: 'Кубик не зібрано',
  }),
  wv: {
    title: 'Winter Variation',
    about: 'Пару вже складено, ребра вгорі орієнтовані. Встав пару так, щоб верх одразу став одного кольору.',
    done: flat,
    failed: 'Верх не став одного кольору',
    casesOf: () => winterCases,
    usual: () => ({ group }) => group === 'Базові',
    picture: winterPicture,
    group(name, [{ side }]) {
      const [near, far] = side === 'left' ? ['L', 'R'] : ['R', 'L'];
      return h('p', null, name === 'Базові' ? `Лише ${near} і U, до дев’яти ходів.` : `Довші, або з ходами F, ${far} і D.`);
    },
    looks: portrait(winterPicture),
  },
  '2gll': {
    title: '2GLL',
    about: 'Ребра вгорі орієнтовані, кути стоять по порядку. Один алгоритм до зібраного кубика.',
    done: solved,
    failed: 'Кубик не зібрано',
    casesOf: () => twoGllCases,
    usual: () => ({ colour }) => colour === 'blue',
    picture: ({ name, pose }) => topView(pose, YELLOW_UP, { label: name }),
    presets: () => ['Лише за кольором у твоєму файлі:', COLOURS.map(([colour, text]) => ({ text, colour, fits: (one) => one.colour === colour }))],
    how: [
      'Постав верх так, як написано біля групи.',
      'Дві ознаки кутів підтвердять, що це 2GLL: суцільна лінія означає однакові кольори, пунктир опозит.',
      'Далі дивись лише на правий передній кут і два ребра біля нього. Кожне ребро або однакове з наліпкою кута, або опозит до неї, і це вже називає випадок.',
    ],
    group(name, cases) {
      const [state] = looksOf(name, cases[0].algorithms[0]);
      return [h('p', null, `${poseOf(name)}.`), signs(null, state, cornerFacts(name, state), `Кути групи ${name}`)];
    },
    looks({ name, group, algorithms: [main] }, withCorners) {
      const [first, second] = looksOf(group, main);
      return [
        withCorners && signs('Кути: чи це 2GLL', first, cornerFacts(group, first), `${name}, кути`),
        signs('Ребра: який саме випадок', first, edgeFacts(group, first), `${name}, ребра`),
        second && signs('Він же після U2', second, edgeFacts(group, second), `${name} з іншого боку`),
      ];
    },
  },
};
