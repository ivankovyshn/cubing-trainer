// How things go against the 30 solves recorded before training.

import { trend } from './charts.js';
import { count, h, seconds } from './dom.js';
import { GOAL } from './f2l.js';
import { baselinePauses, byDay, pausesOf } from './history.js';
import { KINDS } from './kinds.js';
import { casePicture, slowest } from './lsll.js';
import { dayLabel, solvesByDay } from './solves.js';
import { drillCases, mean } from './stats.js';

const inSeconds = (ms) => (ms === null ? null : ms / 1000);
const seeing = (stages) => mean(stages.filter((stage) => stage && stage.name !== 'skip').map((stage) => stage.recognition));
const START = 'початок';

// Lines over the same days: each is { name, key, start, days }, where days maps a day to { value, note }.
function lines(list) {
  const days = [...new Set(list.flatMap(({ days }) => [...days.keys()]))].toSorted();
  return list.map(({ name, key, start, days: own }) => ({
    name,
    key,
    points: [{ day: START, ...start }, ...days.map((day) => ({ day: dayLabel(day), value: null, note: '', ...own.get(day) }))],
  }));
}
const daily = (attempts, measure, note) => new Map([...byDay(attempts)].flatMap(([day, list]) => {
  const value = measure(list);
  return value === null ? [] : [[day, { value: value / 1000, note: note(list.length) }]];
}));
const tries = (n) => count(n, 'спроба', 'спроби', 'спроб');
const solved = (n) => count(n, 'збірка', 'збірки', 'збірок');

export function progressView(store) {
  if (!store.solves.length) return [h('h1', { className: 'own' }, 'Прогрес'), h('p', { className: 'quiet' }, 'Тут буде порівняння з 30 збірками до тренувань. Їх ще не завантажено: відкрий тренер, коли буде інтернет.')];
  const [f2l, lsll, lsllPlain, smart, plain] = [['f2l', 'smart'], ['lsll', 'smart'], ['lsll', 'plain'], ['solve', 'smart'], ['solve', 'plain']].map(([mode, cube]) => store.counted(mode, cube));
  const start = { value: inSeconds(mean(baselinePauses(store))), note: solved(store.solves.length) };
  const pauses = lines([
    { name: 'F2L без пауз', key: 'one', start, days: daily(f2l, (list) => mean(pausesOf(list)), tries) },
    ...(smart.length ? [{ name: 'збірки на час', key: 'two', start, days: daily(smart, (list) => mean(pausesOf(list)), solved) }] : []),
  ]);
  const staged = store.attempts.filter((one) => lsll.includes(one) || smart.includes(one));
  const recognition = lines(['oll', 'pll'].map((kind, i) => ({
    name: kind.toUpperCase(),
    key: ['one', 'two'][i],
    start: { value: inSeconds(seeing(store.solves.map(({ last }) => last[kind]))), note: solved(store.solves.length) },
    days: daily(staged, (list) => seeing(list.map(({ result }) => result[kind])), tries),
  })));
  // A smart cube is timed from the first turn to the last, a regular one from hand to hand: each has its own line.
  const whole = (list) => mean(list.map(({ time }) => time));
  const ends = lines([
    { name: 'смарт-кубик', key: 'one', start: { value: inSeconds(mean(store.solves.map(({ last }) => last.time))), note: solved(store.solves.length) }, days: daily(lsll, whole, tries) },
    ...(lsllPlain.length ? [{ name: 'звичайний кубик', key: 'two', start: { value: null, note: '' }, days: daily(lsllPlain, whole, tries) }] : []),
  ]);
  const times = solvesByDay(store, 'smart');
  const own = solvesByDay(store, 'plain');
  const plainEnds = ends[1]?.points.filter(({ value }) => value !== null) ?? [];
  const tileOf = (name, points) => tile(name, points.length > 1 ? points.findLast(({ value }) => value !== null).value : null, points[0].value);

  return [
    h('h1', { className: 'own' }, 'Прогрес'),
    h('div', { className: 'tiles-row' }, tileOf('Збірка, смарт-кубик', times), own.length > 1 && tileOf('Збірка, звичайний кубик', own), tileOf('Пауза перед парою', pauses[0].points), tileOf('Впізнавання OLL', recognition[0].points), tileOf('Впізнавання PLL', recognition[1].points), plainEnds.length > 1 && tileOf('LSLL, звичайний кубик', plainEnds)),
    h(
      'div',
      { className: 'charts' },
      trend({ title: 'Збірка смарт-кубика, середній час за день, секунди', series: [{ name: 'середній час', key: 'one', points: times }], zero: false }),
      plain.length > 0 && own.length > 1 && trend({ title: 'Збірка звичайного кубика, середній час за день, секунди', series: [{ name: 'середній час', key: 'one', points: own }], zero: false }),
      trend({ title: 'Пауза перед парою, секунди', series: pauses, goal: GOAL / 1000 }),
      trend({ title: 'LSLL: остання пара, OLL і PLL разом, секунди', series: ends }),
      trend({ title: 'Впізнавання в LSLL і збірках, секунди', series: recognition }),
    ),
    drills(store),
    h('h2', null, 'Найповільніші OLL і PLL'),
    h(
      'div',
      { className: 'panel wide' },
      h(
        'table',
        { className: 'stages' },
        h('tr', null, h('th', { colSpan: 2 }, 'Випадок'), h('th', null, 'впізнавання'), h('th', null, 'виконання'), h('th', null, 'разом'), h('th', null, 'скільки разів')),
        slowest(store, ['oll', 'pll'], 12).map(({ kind, name, recognition: seen, execution, time, count: times }) =>
          h('tr', null, h('td', null, casePicture(kind, name)), h('td', null, `${kind.toUpperCase()} ${name}`), h('td', null, seconds(seen)), h('td', null, seconds(execution)), h('td', null, h('b', null, seconds(time))), h('td', { className: 'quiet' }, times)),
        ),
      ),
      h('p', null, 'Потренувати окремо: ', h('a', { href: '#oll' }, 'OLL'), ', ', h('a', { href: '#pll' }, 'PLL')),
    ),
  ];
}

// Every case against itself: the first five good tries and the last five.
function drills(store) {
  const rows = Object.keys(KINDS).flatMap((kind) => [...drillCases(store.counted(kind)).values()]).filter(({ now }) => now !== null).toSorted((a, b) => b.now - a.now);
  if (!rows.length) return null;
  return [
    h('h2', null, 'Окремі випадки'),
    h(
      'div',
      { className: 'panel wide' },
      h(
        'table',
        { className: 'numbers' },
        h('tr', null, h('th', null, 'Випадок'), h('th', null, 'спочатку'), h('th', null, 'зараз'), h('th', null, 'спроб'), h('th', null, 'не вийшло')),
        rows.map(({ name, first, now, times, tries: all, failed }) => h('tr', null, h('td', null, name), h('td', null, times.length > 5 ? seconds(first) : ''), h('td', null, h('b', null, seconds(now))), h('td', null, all), h('td', null, failed || ''))),
      ),
      h('p', { className: 'quiet' }, '«Спочатку» це середнє з перших п’яти вдалих спроб, «зараз» з останніх п’яти.'),
    ),
  ];
}

// Values in seconds, the lower the better.
function tile(name, now, before) {
  const change = now === null ? null : now - before;
  const text = (value) => value.toFixed(2).replace('.', ',');
  return h(
    'div',
    { className: 'stat' },
    h('span', null, name),
    h('b', null, `${text(now ?? before)} с`),
    h('small', { className: change === null ? '' : change <= 0 ? 'good' : 'bad' }, change === null ? 'до тренувань' : `${change <= 0 ? '↓' : '↑'} ${text(Math.abs(change))} від початку`),
  );
}
