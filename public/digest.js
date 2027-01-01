// The numbers of one day against the days before it. The page shows them, and Claude writes the summary of
// the day from them. Times are in seconds.

import { planOf } from './advice.js';
import { baselinePauses, byDay, counted, dayOf, pausesOf, stagesOf } from './history.js';
import { averages, caseTimes, drillCases, mean } from './stats.js';

const BEFORE = 7; // training days a day is compared with
const FEW = 5; // fewer values than this say nothing about a change
const BREAK = 3; // minutes between two attempts that still count as training

const round = (value, digits = 2) => (value === null ? null : Number(value.toFixed(digits)));
const inSeconds = (ms) => (ms === null || !Number.isFinite(ms) ? null : round(ms / 1000));
const whole = (stage) => (stage && stage.name !== 'skip' ? [stage.recognition + stage.execution] : []);
const seeing = (stage) => (stage && stage.name !== 'skip' ? [stage.recognition] : []);

// Every number: what it is read from, how, and what it was in the solves before training.
const NUMBERS = [
  ['Збірка, смарт-кубик', 'solve', 'smart', ({ time, result }) => (result.ok ? [time] : []), (solves) => solves.map(({ time }) => time)],
  ['Збірка, звичайний кубик', 'solve', 'plain', ({ time, result }) => (result.ok ? [time] : [])],
  ['Хрест у збірках', 'solve', 'smart', ({ result }) => (result.f2l ? [result.cross] : []), (solves) => solves.map(({ f2l }) => f2l.cross)],
  ['F2L у збірках', 'solve', 'smart', ({ result }) => (result.f2l ? [result.f2l - result.cross] : []), (solves) => solves.map(({ f2l }) => f2l.time - f2l.cross)],
  ['Пауза перед парою у збірках', 'solve', 'smart', (one) => pausesOf([one]), (solves) => baselinePauses({ solves })],
  ['OLL у збірках', 'solve', 'smart', ({ result }) => whole(result.oll), (solves) => solves.flatMap(({ last }) => whole(last.oll))],
  ['PLL у збірках', 'solve', 'smart', ({ result }) => whole(result.pll), (solves) => solves.flatMap(({ last }) => whole(last.pll))],
  ['Хрест у прорахунку склався', 'plan', null, ({ result }) => [result.cross === null ? 0 : 100], null, '%'],
  ['Зайві ходи в прорахованому хресті', 'plan', null, ({ result }) => (result.cross === null ? [] : [result.cross - result.best]), null, 'ходів'],
  ['Прораховано й першу пару', 'plan', null, ({ result }) => [result.pairs.length ? 100 : 0], null, '%'],
  ['Час прорахунку', 'plan', null, ({ time }) => [time]],
  ['Пауза перед парою у «F2L без пауз»', 'f2l', 'smart', (one) => pausesOf([one]), (solves) => baselinePauses({ solves })],
  ['LSLL, смарт-кубик', 'lsll', 'smart', ({ result }) => [result.time], (solves) => solves.map(({ last }) => last.time)],
  ['LSLL, звичайний кубик', 'lsll', 'plain', ({ time }) => [time]],
  ['Впізнавання OLL у LSLL', 'lsll', 'smart', ({ result }) => seeing(result.oll), (solves) => solves.flatMap(({ last }) => seeing(last.oll))],
  ['Впізнавання PLL у LSLL', 'lsll', 'smart', ({ result }) => seeing(result.pll), (solves) => solves.flatMap(({ last }) => seeing(last.pll))],
];

const variance = (values) => {
  const middle = mean(values);
  return values.reduce((sum, value) => sum + (value - middle) ** 2, 0) / (values.length - 1);
};
// A difference counts when it is more than chance would give: two standard errors.
function changeOf(difference, error, fewest, more = false) {
  if (fewest < FEW) return 'few';
  if (!difference || Math.abs(difference) < 2 * error) return 'same';
  return difference > 0 === more ? 'better' : 'worse';
}

function numberOf([name, mode, cube, read, start, unit = 'с'], now, earlier, solves) {
  const from = (list) => counted({ attempts: list }, mode, cube).flatMap(read);
  const [today, before] = [from(now), from(earlier)];
  if (!today.length) return [];
  const show = (values) => (values.length ? round(unit === 'с' ? mean(values) / 1000 : mean(values), unit === '%' ? 0 : 2) : null);
  const error = Math.sqrt(variance(today) / today.length + variance(before) / before.length);
  const change = changeOf(mean(today) - (mean(before) ?? 0), error, Math.min(today.length, before.length), unit === '%');
  return [{ name, unit, today: show(today), count: today.length, before: show(before), start: start ? show(start(solves)) : null, change }];
}

// Different cases come up on different days, so each is compared with itself.
function drillOf(name, mode, now, earlier) {
  const [today, before] = [now, earlier].map((list) => drillCases(counted({ attempts: list }, mode)));
  const cases = [...today.values()]
    .map((one) => ({ name: one.name, tries: one.tries, failed: one.failed, today: mean(one.times), before: before.get(one.name)?.now ?? null }))
    .toSorted((a, b) => (b.today ?? Infinity) - (a.today ?? Infinity));
  if (!cases.length) return null;
  const both = cases.filter((one) => one.today !== null && one.before !== null);
  const differences = both.map((one) => one.today - one.before);
  const known = cases.filter((one) => one.today !== null);
  return {
    number: known.length && {
      name: `Випадок ${name}`, unit: 'с', count: cases.reduce((sum, { tries }) => sum + tries, 0),
      today: inSeconds(mean((both.length ? both : known).map((one) => one.today))),
      before: inSeconds(mean(both.map((one) => one.before))),
      start: null,
      change: changeOf(mean(differences) ?? 0, Math.sqrt(variance(differences) / differences.length), differences.length),
    },
    cases: cases.map((one) => ({ ...one, today: inSeconds(one.today), before: inSeconds(one.before) })),
  };
}

function solvesOf(cube, now, earlier) {
  const times = (list) => counted({ attempts: list }, 'solve', cube).map(({ time, result }) => (result.ok ? time : Infinity));
  const [today, before] = [times(now), times(earlier)];
  if (!today.length) return [];
  const best = (size) => {
    const lead = size > 1 ? before.slice(1 - size) : []; // an average of the day can begin the day before
    const [mine, old] = [averages([...lead, ...today], size).best, averages(before, size).best];
    return { time: inSeconds(mine), record: mine !== null && old !== null && mine < old };
  };
  return [{ cube: cube === 'smart' ? 'смарт' : 'звичайний', count: today.length, failed: today.filter((time) => time === Infinity).length, best: best(1), bestOf5: best(5), bestOf12: best(12) }];
}

const MODES = [['solve', 'Таймер'], ['plan', 'Прорахунок'], ['f2l', 'F2L без пауз'], ['lsll', 'LSLL'], ['oll', 'OLL'], ['pll', 'PLL'], ['wv', 'WV'], ['2gll', '2GLL']];
const DRILLS = [['OLL', 'oll'], ['PLL', 'pll'], ['WV', 'wv'], ['2GLL', '2gll']];

export function digest({ attempts, solves, summaries = [] }, day) {
  const kept = attempts.filter(({ excluded, at }) => !excluded && dayOf(at) <= day);
  const days = byDay(kept);
  const now = days.get(day) ?? [];
  const earlier = kept.filter(({ at }) => dayOf(at) < day);
  // Each kind of training is compared with the last days on which there was any of it.
  const recent = (mode) => [...byDay(earlier.filter((one) => one.mode === mode)).values()].slice(-BEFORE).flat();
  const drills = DRILLS.map(([name, mode]) => [mode, drillOf(name, mode, now, earlier)]).filter(([, one]) => one);
  const starts = now.map(({ at }) => Date.parse(at) / 60000);
  const slow = [['OLL', 'oll'], ['PLL', 'pll']].flatMap(([name, kind]) =>
    [...caseTimes(stagesOf({ attempts: kept, solves }, kind)).values()].map((one) => ({
      name: `${name} ${one.name}`, count: one.count, recognition: inSeconds(one.recognition), execution: inSeconds(one.execution), time: inSeconds(one.time),
    })),
  );
  return {
    day,
    previous: [...days.keys()].filter((one) => one < day).at(-1) ?? null,
    minutes: now.length && Math.ceil(starts.slice(1).reduce((sum, at, i) => sum + Math.min(at - starts[i], BREAK), 0.5)),
    done: MODES.flatMap(([mode, name]) => {
      const count = now.filter((one) => one.mode === mode).length;
      return count ? [{ name, count }] : [];
    }),
    plan: (planOf({ attempts, summaries }, day)?.items ?? []).map(({ name, cases, goal, done }) => ({ name, cases, goal, done })),
    solves: ['smart', 'plain'].flatMap((cube) => solvesOf(cube, now, earlier)),
    numbers: [...NUMBERS.flatMap((one) => numberOf(one, now, recent(one[1]), solves)), ...drills.flatMap(([, { number }]) => number || [])],
    cases: Object.fromEntries(drills.map(([mode, { cases }]) => [mode, cases])),
    slowest: slow.toSorted((a, b) => b.time - a.time).slice(0, 8),
  };
}
