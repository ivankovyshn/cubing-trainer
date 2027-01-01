// The plan for the day, read out of the summary that Claude has written.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planOf, plannedCases, readAdvice } from '../public/advice.js';
import { digest } from '../public/digest.js';

// The first summary, as it was written.
const FIRST = `## Зроблено

- **Таймер:** 1 збірка за 9,51 с.
- **LSLL:** 4 спроби, у середньому 5,64 с.

## На завтра

- **F2L без пауз:** 15 спроб. Крути повільніше, ніж можеш, і під час вставляння пари вже шукай наступну.
- **LSLL:** 12 спроб. Якщо трапиться PLL Aa, виконуй його рівно, без ривків.
- **Прорахунок:** 3 спроби. Спершу весь хрест, а потім спробуй простежити, куди потрапить хоча б одна деталь першої пари.

## Над чим працювати

**Паузи перед парами у F2L.** На старті вони були по 0,82 с, а ціль 0,5 с.
`;
const CASES = `## На завтра

- **PLL (Aa, Gb, Y):** 10 спроб. Вони найповільніші.
- **OLL (22 і 25):** 8 спроб.
- **WV (WV5, WV3 зліва):** 6 спроб.
- **2GLL (HU04):** 5 спроб.
- **OLL:** 12 спроб навмання.
- **Таймер:** 12 збірок.
`;
const at = (day, hour = 12) => new Date(`${day}T${String(hour).padStart(2, '0')}:00`).toISOString();
const done = (day, mode, name, more) => ({ id: crypto.randomUUID(), at: at(day), mode, cube: 'plain', time: 2000, excluded: false, result: { name, ok: true }, ...more });

test('the advice for tomorrow becomes exercises with a number of tries', () => {
  assert.deepEqual(readAdvice(FIRST).map(({ name, address, mode, goal, cases }) => [name, address, mode, goal, cases]), [
    ['F2L без пауз', '#f2l', 'f2l', 15, []],
    ['LSLL', '#lsll', 'lsll', 12, []],
    ['Прорахунок', '#plan', 'plan', 3, []],
  ]);
  assert.deepEqual(readAdvice(CASES).map(({ name, address, goal, cases }) => [name, address, goal, cases]), [
    ['PLL', '#pll/plan', 10, ['PLL Aa', 'PLL Gb', 'PLL Y']],
    ['OLL', '#oll/plan', 8, ['OLL 22', 'OLL 25']],
    ['WV', '#wv/plan', 6, ['WV5', 'WV3 зліва']],
    ['2GLL', '#2gll/plan', 5, ['HU04']],
    ['OLL', '#oll/train', 12, []],
    ['Таймер', '#timer', 12, []],
  ]);
});

test('what is no exercise is left out', () => {
  const plan = (...lines) => readAdvice(['## На завтра', ...lines].join('\n'));
  assert.deepEqual(plan('- **Метроном:** 10 спроб.', '- **LSLL:** скільки захочеш.', '- **LSLL:** 0 спроб', 'Просто відпочинь.'), []);
  assert.deepEqual(plan('- **LSLL:** 3,5 хвилини', '- **LSLL:** тренуй, доки PLL Aa не стане швидшим за 2 с'), []);
  assert.deepEqual(plan('- **«LSLL»**: 5 спроб', '* **lsll:** 6 спроб', '- **LSLL:** ще приблизно 12 спроб').map(({ goal }) => goal), [5, 6, 12]);
  assert.deepEqual(plan('- **PLL (Aa, Qx, PLL Gb):** 4 спроби').map(({ cases }) => cases), [['PLL Aa', 'PLL Gb']]); // a case that does not exist
  assert.deepEqual(readAdvice('## Зроблено\n\n- **LSLL:** 4 спроби\n'), []);
  assert.deepEqual(readAdvice(''), []);
});

test('the plan counts what was done on its day, of the planned cases only', () => {
  const summaries = [{ day: '2026-11-04', text: CASES }, { day: '2026-11-02', text: FIRST }];
  const attempts = [
    done('2026-11-04', 'pll', 'PLL Aa'), // the day before
    done('2026-11-05', 'pll', 'PLL Aa'),
    done('2026-11-05', 'pll', 'PLL Gb', { result: { name: 'PLL Gb', ok: false } }), // a try all the same
    done('2026-11-05', 'pll', 'PLL T'),
    done('2026-11-05', 'pll', 'PLL Y', { excluded: true }),
    done('2026-11-05', 'oll', 'OLL 25'),
    done('2026-11-05', 'oll', 'OLL 1'),
  ];
  const { from, items } = planOf({ attempts, summaries }, '2026-11-05');
  assert.equal(from, '2026-11-04');
  assert.deepEqual(items.map(({ name, done: n }) => [name, n]), [['PLL', 2], ['OLL', 1], ['WV', 0], ['2GLL', 0], ['OLL', 2], ['Таймер', 0]]);
});

test('a plan holds until the next summary, and a day has the plan that was there before it', () => {
  const data = { attempts: [], summaries: [{ day: '2026-11-04', text: CASES }, { day: '2026-11-02', text: FIRST }] };
  assert.equal(planOf(data, '2026-11-04').from, '2026-11-02');
  assert.equal(planOf(data, '2026-12-20').from, '2026-11-04');
  assert.equal(planOf(data, '2026-11-02'), null);
  assert.equal(planOf({ attempts: [], summaries: [] }), null);
  assert.equal(planOf({ attempts: [], summaries: [{ day: '2026-11-04', text: '## Зроблено\n\nВідпочинок.' }] }, '2026-11-05'), null);
  assert.deepEqual(plannedCases(data, 'pll'), ['PLL Aa', 'PLL Gb', 'PLL Y']);
  assert.deepEqual(plannedCases(data, 'f2l'), []);
});

test('the numbers of a day tell how much of its plan was done', () => {
  const summaries = [{ day: '2026-11-04', text: CASES }];
  const attempts = [done('2026-11-05', 'pll', 'PLL Aa'), done('2026-11-05', 'pll', 'PLL Aa')];
  const { plan, done: kinds, cases } = digest({ attempts, solves: [], summaries }, '2026-11-05');
  assert.deepEqual(plan[0], { name: 'PLL', cases: ['PLL Aa', 'PLL Gb', 'PLL Y'], goal: 10, done: 2 });
  assert.equal(plan.length, 6);
  assert.deepEqual(kinds, [{ name: 'PLL', count: 2 }]);
  assert.deepEqual(cases.pll, [{ name: 'PLL Aa', tries: 2, failed: 0, today: 2, before: null }]);
  assert.deepEqual(digest({ attempts, solves: [] }, '2026-11-05').plan, []);
});
