// The summary of every day: the numbers of today, and what Claude has written about the days before. What the last
// of them advises is the plan for today.

import { planOf } from './advice.js';
import { count, decimal, h } from './dom.js';
import { digest } from './digest.js';
import { dayOf } from './history.js';

const dateOf = (day) => new Date(`${day}T12:00`).toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (first) => first.toUpperCase());
const SIGNS = { better: ['good', 'краще'], worse: ['bad', 'гірше'] };

// The little of Markdown that a summary needs: headings, lists, paragraphs and bold words.
function readMarkdown(text) {
  const words = (line) => line.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? h('b', null, part) : part));
  const blocks = [];
  for (const line of text.split('\n').map((one) => one.trim()).filter(Boolean)) {
    const [, item] = /^[-*]\s+(.*)/.exec(line) ?? [];
    const [, heading] = /^#+\s+(.*)/.exec(line) ?? [];
    if (item && blocks.at(-1)?.tagName === 'UL') blocks.at(-1).append(h('li', null, words(item)));
    else blocks.push(item ? h('ul', null, h('li', null, words(item))) : heading ? h('h3', null, words(heading)) : h('p', null, words(line)));
  }
  return blocks;
}

function numbers({ numbers: list }) {
  const value = (number, unit) => (number === null ? '' : unit === '%' ? `${number} %` : decimal(number, 2));
  return h(
    'table',
    { className: 'numbers' },
    h('tr', null, h('th'), h('th', null, 'сьогодні'), h('th', null, 'раніше'), h('th', null, 'на старті'), h('th')),
    list.map(({ name, unit, today, before, start, change }) =>
      h('tr', null, h('td', null, unit === '%' ? name : `${name}, ${unit}`), h('td', null, h('b', null, value(today, unit))), h('td', null, value(before, unit)), h('td', null, value(start, unit)), h('td', { className: SIGNS[change]?.[0] ?? '' }, SIGNS[change]?.[1] ?? ''))),
  );
}

const isDone = ({ done, goal }) => done >= goal;
// The plan on the first screen. A touch opens the exercise.
export function planTiles(store) {
  const plan = planOf(store);
  if (!plan) return null;
  return h(
    'section',
    { className: 'goals' },
    h('p', null, h('b', null, plan.items.every(isDone) ? 'План на сьогодні виконано' : 'План на сьогодні'), h('a', { href: '#days' }, 'Чому такий')),
    h('div', null, plan.items.map((item) => {
      const { name, address, goal, done, cases } = item;
      return h(
        'a',
        { className: `goal${isDone(item) ? ' good' : ''}`, href: address },
        h('span', null, name),
        h('b', null, `${isDone(item) ? '✓ ' : ''}${done} з ${goal}`),
        cases.length > 0 && h('small', null, cases.map((one) => one.replace(/^(OLL|PLL|WV) ?/, '')).join(', ')),
        h('i', { style: `--done: ${Math.min(100, (100 * done) / goal)}%` }),
      );
    })),
  );
}
// The same while an exercise goes on: how much of it is done and what comes next.
export function planLine(store, mode) {
  const items = planOf(store)?.items ?? [];
  const own = items.filter((one) => one.mode === mode);
  if (!own.length) return null;
  const next = own.every(isDone) ? items.find((one) => !isDone(one)) : null;
  return [
    h('span', null, `За планом ${own.map(({ done, goal }) => `${done} з ${goal}`).join(' і ')}`),
    next ? h('a', { href: next.address }, `Далі: ${next.name} →`) : items.every(isDone) && h('span', { className: 'good' }, 'План на сьогодні виконано'),
  ];
}

export function daysView(store) {
  const today = digest(store, dayOf(Date.now()));
  const { summaries } = store;
  return [
    h('h1', { className: 'own' }, 'Підсумки'),
    h(
      'section',
      { className: 'panel wide' },
      h('h2', null, `Сьогодні, ${dateOf(today.day).toLowerCase()}`),
      today.done.length
        ? [h('p', null, `${today.done.map(({ name, count: n }) => `${name} ${n}`).join(', ')}. Приблизно ${count(today.minutes, 'хвилина', 'хвилини', 'хвилин')}.`), today.numbers.length > 0 && [numbers(today), h('p', { className: 'quiet' }, '«Раніше» це попередні дні з таким тренуванням, до семи. «На старті» це 30 збірок до тренувань. «Краще» і «гірше» стоять лише там, де різниця більша за звичайний розкид.')]]
        : h('p', { className: 'quiet' }, 'Ще не було жодної спроби.'),
    ),
    !summaries.length && h('p', { className: 'quiet' }, 'Перший підсумок Claude напише опівночі, якщо за день була хоч одна спроба.'),
    summaries.map(({ day, text }) => h('article', { className: 'panel wide summary' }, h('h2', null, dateOf(day)), readMarkdown(text))),
  ];
}
