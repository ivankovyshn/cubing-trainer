// What the attempts hold, for the page and for the summary of a day. `data` is { attempts, solves }:
// everything done in the trainer, oldest first, and the solves recorded before training.

export const dayOf = (at) => new Date(at).toLocaleDateString('sv-SE'); // 2026-12-29, in local time
export const isToday = ({ at }) => dayOf(at) === dayOf(Date.now());
export const byDay = (attempts) => Map.groupBy(attempts, ({ at }) => dayOf(at));

export const counted = ({ attempts }, mode, cube) =>
  attempts.filter((one) => one.mode === mode && (!cube || one.cube === cube) && !one.excluded);

export const pausesOf = (attempts) => attempts.flatMap(({ result }) => (result.pairs ?? []).map(({ pause }) => pause));
export const baselinePauses = ({ solves }) => solves.flatMap(({ f2l }) => f2l.pairs.map(({ pause }) => pause));

// Every time a stage was done, oldest first: before training, in LSLL and in timed solves.
export const stagesOf = ({ attempts, solves }, kind) => [
  ...solves.map(({ last }) => last[kind]),
  ...attempts.filter(({ mode, cube, excluded }) => cube === 'smart' && !excluded && ['lsll', 'solve'].includes(mode)).map(({ result }) => result[kind]),
].filter(Boolean);
