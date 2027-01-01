// What the attempts say: averages, which cases are slow, which algorithms are the person's own.

export const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length ? (sorted[middle] + sorted.at(-1 - middle)) / 2 : null;
}
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const RECENT = 5; // tries of a case that count

// Stages are { name, recognition, execution, way }, oldest first.
export function caseTimes(stages) {
  const by = Map.groupBy(stages.filter((stage) => stage && stage.name !== 'skip' && stage.name !== 'null'), ({ name }) => name);
  return new Map(
    [...by].map(([name, all]) => {
      const last = all.slice(-RECENT);
      const recognition = mean(last.map((stage) => stage.recognition));
      const execution = mean(last.map((stage) => stage.execution));
      return [name, { name, count: all.length, recognition, execution, time: recognition + execution }];
    }),
  );
}

// How much more often a case should come up than by itself. One never seen counts as slow.
export function slowness(times) {
  const usual = median([...times.values()].map(({ time }) => time));
  return (name) => (times.has(name) && usual ? clamp((times.get(name).time / usual) ** 2, 0.5, 4) : 2);
}

// The way the person does each case: the latest that is not a rescue after a mistake.
export function ownWays(stages, longest) {
  const ways = {};
  for (const stage of stages) {
    if (stage?.way && stage.way.split(' ').length <= longest) ways[stage.name] = stage.way;
  }
  return ways;
}

// Tries of a single case. With a smart cube the clock starts at the first look, not at the first turn;
// null when the person was away for a while.
export const caseTime = ({ time, inspection = 0, result }) => (result.recognition === null ? null : time + inspection);
export function drillCases(attempts) {
  return new Map(
    [...Map.groupBy(attempts, ({ result }) => result.name)].map(([name, tries]) => {
      const good = tries.filter(({ result }) => result.ok);
      const times = good.map(caseTime).filter((time) => time !== null);
      return [name, { name, tries: tries.length, failed: tries.length - good.length, times, first: mean(times.slice(0, RECENT)), now: mean(times.slice(-RECENT)) }];
    }),
  );
}

// An average as timers count it: the best and the worst twentieth are left out, at least one of each.
// A solve that did not work out is Infinity; with too many of those the average is Infinity as well.
export function averageOf(times) {
  const cut = Math.ceil(times.length / 20);
  return mean([...Float64Array.from(times).sort().slice(cut, times.length - cut)]);
}
// The last average of so many solves and the best one, null before there are enough.
export function averages(times, size) {
  if (times.length < size) return { now: null, best: null };
  const all = Array.from({ length: times.length - size + 1 }, (_, i) => (size === 1 ? times[i] : averageOf(times.slice(i, i + size))));
  return { now: all.at(-1), best: Math.min(...all) };
}

// The pace of the metronome after an attempt: faster when no beat was missed, slower after several.
export function nextPace(pace, missed) {
  const step = missed === 0 ? 0.1 : missed >= 3 ? -0.1 : 0;
  return clamp(Math.round((pace + step) * 10) / 10, 1.5, 6);
}

// A pause longer than this breaks the flow.
export const pauseLimit = (pace) => (pace ? Math.max(500, 1500 / pace) : 500);
