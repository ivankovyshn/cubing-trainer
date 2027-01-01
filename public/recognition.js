// How to tell the 2GLL cases apart by sight. Every group has a usual pose, seen from the front right:
//   two pairs of corner stickers show that the corners stand in order, so it is a 2GLL at all;
//   the front and the right edge, each against the corner between them, tell which case it is.
// Two stickers are always the same or opposite there, never anything harder.

import { stateBefore } from './cases.js';
import { OPPOSITE, cubies, turn } from './cube.js';

// Places of stickers in a state: 0 2 6 8 are the corners on top, 18 19 20 the front row, 9 10 11 the right one.
const FRONT = ['кут спереду', 20];
const RIGHT = ['кут справа', 9];
const TOP = ['кут зверху', 8];
const GROUPS = {
  U: {
    twists: '0021',
    pose: 'Жовті наліпки задніх кутів дивляться назад',
    corners: [['Кути спереду', 18, 20], ['Задні кути зверху', 0, 2]],
    marks: [FRONT, RIGHT],
  },
  T: {
    twists: '0012',
    pose: 'Жовті наліпки задніх кутів дивляться в боки',
    corners: [['Кути спереду', 18, 20], ['Задні кути зверху', 0, 2]],
    marks: [FRONT, RIGHT],
  },
  L: {
    twists: '0102',
    pose: 'Жовта наліпка лівого переднього кута дивиться на тебе, правого заднього праворуч',
    corners: [['Правий передній кут спереду й правий задній зверху', 20, 2], ['Правий передній кут справа й лівий передній зверху', 9, 6]],
    marks: [FRONT, RIGHT],
  },
  H: {
    twists: '1212',
    pose: 'Усі жовті наліпки кутів дивляться в боки',
    corners: [['Передні кути зверху', 6, 8], ['Задні кути зверху', 0, 2]],
    marks: [FRONT, TOP],
  },
  Pi: {
    twists: '2211',
    pose: 'Жовті наліпки лівих кутів дивляться ліворуч, правих уперед і назад',
    corners: [['Праві кути зверху', 8, 2], ['Ліві кути зверху', 6, 0]],
    marks: [RIGHT, TOP],
  },
};
const EDGES = [['Переднє ребро', 19], ['Праве ребро', 10]];

export const poseOf = (group) => GROUPS[group].pose;

// The case turned to the usual pose of its group. H looks usual from two sides, so it can have a second look.
export function looksOf(group, algorithm) {
  const state = stateBefore(algorithm);
  const usual = [0, 1, 2, 3].map((n) => turn(state, 'U', n)).filter((one) => cubies(one).co.slice(0, 4).join('') === GROUPS[group].twists);
  const said = usual.map((one) => JSON.stringify(edgeFacts(group, one)));
  return usual.filter((_, i) => said.indexOf(said[i]) === i);
}

// Facts are { text, places, same }: two stickers of one colour, or of opposite ones.
export const cornerFacts = (group, state) =>
  GROUPS[group].corners.map(([text, a, b]) => ({ text, places: [a, b], same: state[a] === state[b] }));

export const edgeFacts = (group, state) =>
  EDGES.map(([edge, place]) => {
    const [corner, mark] = GROUPS[group].marks.find(([, i]) => state[i] === state[place] || OPPOSITE[state[i]] === state[place]);
    const same = state[mark] === state[place];
    // Two corners of one colour with the edge between them are seen as one row.
    const row = place === 19 && mark === 20 && state[18] === state[20];
    return row
      ? { text: `${edge} й кути спереду`, places: [18, 19, 20], same }
      : { text: `${edge} й ${corner}`, places: [place, mark], same };
  });
