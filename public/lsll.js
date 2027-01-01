// The last slot and the last layer in one go. Cases that are slow come up more often.

import { readLast, turnsOf } from './analysis.js';
import { OLL, PLL } from './algs.js';
import { OLL_ODDS, PAIRS, PLL_ODDS, stateBefore } from './cases.js';
import { SOLVED, hold, outOfHold } from './cube.js';
import { choice, count, h, seconds } from './dom.js';
import { YELLOW_UP, pairStickers, sideView, topView } from './draw.js';
import { fact } from './f2l.js';
import { isToday, stagesOf } from './history.js';
import { caseTimes, mean, ownWays, slowness } from './stats.js';
import { lastSlotState, pick } from './targets.js';

// White cross, yellow last layer on top; or the other way round.
export function pickHold(cross) {
  const white = cross === 'white' || (cross === 'both' && Math.random() < 0.5);
  return hold(white ? 'D' : 'U', 'F');
}
export const crossChoice = (store, renew) =>
  choice('cross', 'Хрест', [['white', 'білий'], ['yellow', 'жовтий'], ['both', 'упереміш']], store.settings.cross, (cross) => {
    store.set({ cross });
    renew();
  });

export function casePicture(kind, name) {
  if (kind === 'oll') return topView(stateBefore(OLL[name]), YELLOW_UP, { only: true, label: `OLL ${name}` });
  if (kind === 'pll') return topView(stateBefore(PLL[name]), YELLOW_UP, { label: `PLL ${name}` });
  return PAIRS.has(name) ? sideView(stateBefore(PAIRS.get(name)), YELLOW_UP, { blank: keepPair(name), label: 'Остання пара' }) : null;
}
// In the picture of a pair only its own stickers and the centres keep their colour.
function keepPair(name) {
  const lit = pairStickers(stateBefore(PAIRS.get(name)), 0);
  return (i) => !lit.has(i) && i % 9 !== 4;
}

export function slowest(store, kinds, limit) {
  return kinds
    .flatMap((kind) => [...caseTimes(stagesOf(store, kind)).values()].map((one) => ({ ...one, kind })))
    .toSorted((a, b) => b.time - a.time)
    .slice(0, limit);
}

export function lsllMode(store, { renew }) {
  return {
    id: 'lsll',
    another: 'Інший випадок',
    about: 'Остання пара, OLL і PLL підряд. Повільні для тебе випадки трапляються частіше.',
    ready: () => 'Знайди пару й починай. Час піде з першого ходу',

    next() {
      const weigh = (kind, names, odds) => {
        const slow = slowness(caseTimes(stagesOf(store, kind)));
        return Object.fromEntries(names.map((name) => [name, odds(name) * slow(name)]));
      };
      const wanted = {
        // A pair with both pieces in their slot is four times rarer.
        pair: pick(weigh('pair', [...PAIRS.keys()], (name) => (name.match(/home/g)?.length === 2 ? 1 : 4))),
        oll: pick(weigh('oll', Object.keys(OLL), (name) => OLL_ODDS[name])),
        pll: pick(weigh('pll', Object.keys(PLL), (name) => PLL_ODDS[name])),
      };
      const ways = { pair: ownWays(stagesOf(store, 'pair'), 12), oll: ownWays(stagesOf(store, 'oll'), 16) };
      const held = pickHold(store.settings.cross);
      return { target: outOfHold(lastSlotState({ ...wanted, ways }).state, held), held, lead: 0, wanted, goal: (state) => state === SOLVED };
    },

    finish(attempt, { held, wanted }) {
      if (!attempt.moves) return { result: { wanted } };
      const read = attempt.reached && readLast(attempt.start, turnsOf(attempt), held);
      if (!read) return null;
      const usual = Object.fromEntries(['pair', 'oll', 'pll'].map((kind) => [kind, caseTimes(stagesOf(store, kind)).get(read[kind]?.name)]));
      return { result: read, view: { usual } };
    },

    shown({ record: { result }, view }) {
      if (!result.oll) {
        const { oll, pll } = result.wanted;
        return h('p', { className: 'quiet' }, `Там були OLL ${oll} і PLL ${pll}, якщо пару вставлено звичним способом.`);
      }
      const rows = [['pair', 'Пара'], ['oll', 'OLL'], ['pll', 'PLL']].filter(([kind]) => result[kind]);
      return h(
        'div',
        { className: 'panel wide' },
        h(
          'table',
          { className: 'stages' },
          h('tr', null, h('th', { colSpan: 2 }, 'Етап'), h('th', null, 'впізнавання'), h('th', null, 'виконання'), h('th', null, 'разом'), h('th', null, 'зазвичай')),
          rows.map(([kind, text]) => {
            const { name, recognition, execution } = result[kind];
            if (name === 'skip') return h('tr', null, h('td'), h('td', null, `${text}: пропуск`), h('td', { colSpan: 4 }));
            const usual = view.usual[kind];
            return h(
              'tr',
              null,
              h('td', null, casePicture(kind, name)),
              h('td', null, kind === 'pair' ? text : `${text} ${name}`),
              h('td', null, kind === 'pair' ? '' : seconds(recognition)),
              h('td', null, seconds(kind === 'pair' ? recognition + execution : execution)),
              h('td', null, h('b', null, seconds(recognition + execution))),
              h('td', { className: 'quiet' }, usual ? seconds(usual.time) : 'уперше'),
            );
          }),
        ),
        h('p', { className: 'quiet' }, 'Впізнавання: до першого ходу, який не є поворотом верху.'),
      );
    },

    side() {
      const today = store.counted('lsll', 'smart').filter(isToday);
      const compare = (kind) => {
        const recognition = (list) => mean(list.filter((stage) => stage && stage.name !== 'skip').map((stage) => stage.recognition));
        const [now, then] = [recognition(today.map(({ result }) => result[kind])), recognition(store.solves.map(({ last }) => last[kind]))];
        return fact(kind.toUpperCase(), [now === null ? '—' : `${seconds(now)} с`, then !== null && h('small', null, `було ${seconds(then)}`)]);
      };
      return [
        h('section', null, h('h2', null, 'Впізнавання сьогодні'), h('dl', { className: 'facts' }, compare('oll'), compare('pll')), h('p', { className: 'quiet' }, count(store.counted('lsll').filter(isToday).length, 'спроба', 'спроби', 'спроб'))),
        h('section', null, crossChoice(store, renew)),
        h(
          'section',
          null,
          h('h2', null, 'Найповільніші в тебе'),
          h(
            'ul',
            { className: 'slow' },
            slowest(store, ['oll', 'pll'], 6).map(({ kind, name, time, count: tries }) =>
              h('li', null, casePicture(kind, name), h('span', null, `${kind.toUpperCase()} ${name}`), h('b', null, seconds(time)), h('small', null, count(tries, 'раз', 'рази', 'разів'))),
            ),
          ),
        ),
      ];
    },
  };
}
