// The timer: whole solves and their averages. A smart cube also tells how long each stage took.

import { readSolve } from './analysis.js';
import { trend } from './charts.js';
import { SOLVED, hold } from './cube.js';
import { clock, count, h, openDialog, seconds } from './dom.js';
import { byDay, isToday } from './history.js';
import { casePicture } from './lsll.js';
import { averages, mean } from './stats.js';
import { mixedState } from './targets.js';

const SIZES = [[1, 'Збірка'], [5, 'Середнє з 5'], [12, 'Середнє з 12'], [100, 'Середнє з 100']];
const STAGES = [['cross', 'Хрест'], ['f2l', 'F2L'], ['oll', 'OLL'], ['pll', 'PLL']];
const RECENT = 12; // solves that tell how long a stage usually takes
const SHOWN = 40; // solves in the list

const timeOf = ({ time, result }) => (result.ok ? time : Infinity);
const show = (time) => (time === null ? '—' : time === Infinity ? 'DNF' : clock(time));
// The time of a solve is cut off after the hundredths, an average is rounded to them.
const showMean = (time) => show(time && Math.round(time / 10) * 10);

// The stages of a solve that was read, in the shape a record keeps them.
const stagesIn = ({ f2l, last, whole }) => ({
  cross: f2l.cross, f2l: f2l.time, pairs: whole ? f2l.pairs.map(({ number, pause, time }) => ({ number, pause, time })) : [], pair: last.pair, oll: last.oll, pll: last.pll,
});
const lengthOf = (stages, kind) => {
  if (kind === 'cross') return stages.cross;
  if (kind === 'f2l') return stages.f2l - stages.cross;
  return stages[kind] ? stages[kind].recognition + stages[kind].execution : null;
};

export const dayLabel = (day) => new Date(`${day}T12:00`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
// The mean of every day; with a smart cube the first point is the solves before training.
export function solvesByDay(store, cube) {
  const points = [...byDay(store.counted('solve', cube))].flatMap(([day, list]) => {
    const value = mean(list.map(timeOf).filter(Number.isFinite));
    return value === null ? [] : [{ day: dayLabel(day), value: value / 1000, note: count(list.length, 'збірка', 'збірки', 'збірок') }];
  });
  const start = { day: 'початок', value: mean(store.solves.map(({ time }) => time)) / 1000, note: count(store.solves.length, 'збірка', 'збірки', 'збірок') };
  return cube === 'smart' && store.solves.length ? [start, ...points] : points;
}

export function solveMode(store, { trainer, isSmart, redraw }) {
  const mine = () => store.counted('solve', store.settings.cube);

  function stageTable(result, usual) {
    if (!result.f2l) return null;
    return h(
      'table',
      { className: 'stages' },
      h('tr', null, h('th', { colSpan: 2 }, 'Етап'), h('th', null, 'час'), usual && h('th', null, 'зазвичай')),
      STAGES.map(([kind, text]) => {
        const time = lengthOf(result, kind);
        const name = result[kind]?.name;
        const pause = kind === 'f2l' && result.pairs.length ? `, з них паузи ${seconds(result.pairs.reduce((sum, one) => sum + one.pause, 0))}` : '';
        return h('tr', null, h('td', null, name && name !== 'skip' && casePicture(kind, name)), h('td', null, name === 'skip' ? `${text}: пропуск` : `${text}${name ? ` ${name}` : ''}`, h('small', null, pause)),
          h('td', null, time ? h('b', null, seconds(time)) : ''), usual && h('td', { className: 'quiet' }, usual[kind] ? seconds(usual[kind]) : ''));
      }),
    );
  }

  function openSolve(record) {
    const { id, at, result } = record;
    const dialog = openDialog(
      show(timeOf(record)),
      h('p', { className: 'quiet' }, new Date(at).toLocaleString('uk-UA', { dateStyle: 'long', timeStyle: 'short' })),
      result.scramble && h('p', { className: 'moves' }, result.scramble),
      stageTable(result),
      h('p', null, h('button', { type: 'button', className: 'quiet', onclick: () => (store.exclude(id, !record.excluded), dialog.close(), redraw()) }, record.excluded ? 'Рахувати цю збірку' : 'Не рахувати цю збірку')),
    );
  }

  return {
    id: 'solve',
    ready: () => 'Можна збирати. Час піде з першого ходу',
    next: () => ({ target: mixedState(), held: hold('U', 'F'), lead: 0, goal: (state) => state === SOLVED }),

    finish(attempt, { scramble }) {
      const before = mine().map(timeOf);
      const after = [...before, attempt.reached ? attempt.time : Infinity];
      const records = SIZES.filter(([size]) => {
        const [now, best] = [averages(after, size).now, averages(before, size).best];
        return best !== null && now < best;
      });
      const read = attempt.moves && attempt.reached ? readSolve(attempt) : null;
      const known = [...store.solves.map(stagesIn), ...store.counted('solve', 'smart').map(({ result }) => result)].filter((stages) => stages.f2l).slice(-RECENT);
      const usual = Object.fromEntries(STAGES.map(([kind]) => [kind, mean(known.map((stages) => lengthOf(stages, kind)).filter(Boolean))]));
      return { result: { ok: attempt.reached, scramble, ...(read && stagesIn(read)) }, view: { records, usual } };
    },

    shown({ record: { result }, view }) {
      const table = stageTable(result, view.usual);
      return [
        view.records.length > 0 && result.ok && h('p', { className: 'good' }, `Найкраще досі: ${view.records.map(([, text]) => text.toLowerCase()).join(', ')}`),
        table && h('div', { className: 'panel' }, table),
      ];
    },

    side() {
      const times = mine().map(timeOf);
      const today = mine().filter(isToday).map(timeOf).filter(Number.isFinite);
      const all = store.attempts.filter((one) => one.mode === 'solve' && one.cube === store.settings.cube);
      return [
        h(
          'section',
          null,
          h('h2', null, isSmart() ? 'Смарт-кубик' : 'Звичайний кубик'),
          h(
            'table',
            { className: 'averages' },
            h('tr', null, h('th'), h('th', null, 'зараз'), h('th', null, 'найкраще')),
            SIZES.map(([size, text]) => {
              const { now, best } = averages(times, size);
              const tell = size === 1 ? show : showMean;
              return h('tr', null, h('td', null, text), h('td', null, h('b', null, tell(now))), h('td', null, tell(best)));
            }),
          ),
          h('p', { className: 'quiet' }, today.length ? `Сьогодні ${count(today.length, 'збірка', 'збірки', 'збірок')}, у середньому ${showMean(mean(today))}` : 'Сьогодні ще не було збірок'),
        ),
        all.length > 0 &&
          h(
            'section',
            null,
            h('h2', null, 'Останні збірки'),
            h('p', { className: 'solves' }, all.slice(-SHOWN).toReversed().map((record) => h('button', { type: 'button', className: `try${record.excluded ? ' excluded' : ''}`, onclick: () => openSolve(record) }, show(timeOf(record))))),
          ),
      ];
    },

    // Day by day, as soon as there are two points to compare.
    below() {
      const points = solvesByDay(store, store.settings.cube);
      return points.length > 1 && trend({ title: 'Середній час збірки за день, секунди', series: [{ name: 'середній час', key: 'one', points }], zero: false });
    },
  };
}
