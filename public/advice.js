// The plan for the day: what the last summary advises for tomorrow, and how much of it is done. Claude writes it
// as a list in the section «На завтра»:
// - **LSLL:** 12 спроб. Why …
// - **PLL (Aa, Gb, Y):** 10 спроб. Why …

import { OLL, PLL, TWO_GLL, WV } from './algs.js';
import { counted, dayOf } from './history.js';

const TITLE = /^#+\s*На завтра/i;
const LINE = /^[-*]\s+\*\*([^*(]+?)\s*(?:\(([^)]*)\))?\s*:?\*\*\s*:?\s*(?:[^\d\s]+\s+){0,3}?(\d+)(?![,.]?\d)/; // «ще 12» will do

const numbered = (text) => Number(/\d+/.exec(text)?.[0]);
// What can be in a plan: the name of the tab, its address, the mode its attempts have, how a case is called there.
const EXERCISES = [
  { name: 'Таймер', tab: 'timer', mode: 'solve' },
  { name: 'Прорахунок', tab: 'plan', mode: 'plan' },
  { name: 'F2L без пауз', tab: 'f2l', mode: 'f2l' },
  { name: 'LSLL', tab: 'lsll', mode: 'lsll' },
  { name: 'OLL', tab: 'oll', mode: 'oll', caseOf: (text) => OLL[numbered(text)] && `OLL ${numbered(text)}` },
  { name: 'PLL', tab: 'pll', mode: 'pll', caseOf: (text) => Object.keys(PLL).filter((one) => text.split(' ').at(-1) === one).map((one) => `PLL ${one}`)[0] },
  { name: 'WV', tab: 'wv', mode: 'wv', caseOf: (text) => WV[numbered(text) - 1] && `WV${numbered(text)}${/зліва/.test(text) ? ' зліва' : ''}` },
  { name: '2GLL', tab: '2gll', mode: '2gll', caseOf: (text) => TWO_GLL.find(([one]) => one === text)?.[0] },
];

export function readAdvice(text) {
  const lines = text.split('\n').map((line) => line.trim());
  const from = lines.findIndex((line) => TITLE.test(line)) + 1;
  const length = lines.slice(from).findIndex((line) => line.startsWith('#'));
  return lines.slice(from, length < 0 ? undefined : from + length).flatMap((line) => {
    const [, name, list = '', goal] = LINE.exec(line) ?? [];
    const exercise = EXERCISES.find((one) => one.name.toLowerCase() === name?.replace(/[«»:]/g, '').trim().toLowerCase());
    if (!exercise || !Number(goal)) return [];
    const { caseOf, tab, ...rest } = exercise;
    const cases = caseOf ? list.split(/,|\sі\s/).map((one) => caseOf(one.trim())).filter(Boolean) : [];
    const address = cases.length ? `#${tab}/plan` : caseOf ? `#${tab}/train` : `#${tab}`;
    return [{ ...rest, address, goal: Number(goal), cases }];
  });
}

// The plan that held on a day, null without one. `summaries` are { day, text }, the latest first: a summary tells
// about its own day and advises for the ones after it, until the next summary.
export function planOf({ attempts, summaries }, day = dayOf(Date.now())) {
  const last = summaries.find((one) => one.day < day);
  const items = last ? readAdvice(last.text) : [];
  const now = attempts.filter(({ at }) => dayOf(at) === day);
  const doneIn = ({ mode, cases }) => counted({ attempts: now }, mode).filter(({ result }) => !cases.length || cases.includes(result.name)).length;
  return items.length ? { from: last.day, items: items.map((item) => ({ ...item, done: doneIn(item) })) } : null;
}
export const plannedCases = (data, mode) => (planOf(data)?.items ?? []).flatMap((item) => (item.mode === mode ? item.cases : []));
