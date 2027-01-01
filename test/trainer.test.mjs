// The training loop with a real recorder and real scrambles, without the page.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLL } from '../public/algs.js';
import { stateBefore } from '../public/cases.js';
import { SOLVED, applyMoves, formatMove, hold, outOfHold, parseMoves, readAlgorithm, renameMoves } from '../public/cube.js';
import { Recorder } from '../public/recorder.js';
import { route } from '../public/solver.js';
import { Trainer } from '../public/trainer.js';
import { quarters } from './human.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const REST = 60;
route(SOLVED, stateBefore(PLL.T)); // the first search takes longer: it builds its tables
const held = hold('D', 'F');

function setup({ smart = true, delay = 0 } = {}) {
  const records = [];
  const seen = { tasks: 0, smart, changes: 0 };
  const recorder = new Recorder({ onFinish: (attempt) => trainer.finish(attempt) });
  const trainer = new Trainer({
    recorder,
    rest: REST,
    isSmart: () => seen.smart,
    route: async (from, to, options) => (await wait(delay), route(from, to, { ...options, budget: 30 })),
    onRecord: (record) => records.push(record),
    onChange: () => seen.changes++,
  });
  const names = ['T', 'Ja', 'Y', 'E'];
  const mode = {
    id: 'test',
    next: () => {
      const name = names[seen.tasks++ % names.length];
      return { name, held, lead: 1, target: outOfHold(stateBefore(PLL[name]), held), goal: (state) => state === SOLVED };
    },
    finish: (attempt, { name }) => ({ result: { name, ok: attempt.reached } }),
  };
  const turn = (moves) => {
    for (const { face, n } of quarters(moves)) {
      recorder.turn({ move: formatMove({ face, n }), local: performance.now() });
      trainer.turned();
    }
  };
  const scramble = () => turn(renameMoves(trainer.scramble, held.actual));
  // The search takes as long as it takes.
  const ready = async () => {
    for (let i = 0; i < 300 && !trainer.scramble; i++) await wait(10);
    assert.ok(trainer.scramble, 'no scramble came');
  };
  return { recorder, trainer, mode, records, seen, turn, scramble, ready };
}

test('one attempt after another, each scramble starting where the cube is', async () => {
  const { recorder, trainer, mode, records, turn, scramble, ready } = setup();
  trainer.use(mode);
  assert.equal(trainer.scramble, null); // no cube yet
  recorder.connect(applyMoves(SOLVED, parseMoves('R U F2'))); // not solved, and need not be
  trainer.turned();
  await ready();
  for (const name of ['T', 'Ja']) {
    assert.equal(trainer.task.name, name);
    scramble();
    assert.equal(recorder.phase, 'ready');
    assert.equal(recorder.state, trainer.task.target);
    turn(renameMoves(readAlgorithm(PLL[name]), held.actual));
    assert.deepEqual(records.at(-1).result, { name, ok: true });
    await ready();
  }
  assert.deepEqual([records[0].mode, records[0].cube, records[0].reached], ['test', 'smart', true]);
  assert.ok(records[0].moves.length && records[0].start);
});

test('a cube that has strayed gets a new scramble to the same case, another case is another task', async () => {
  const { recorder, trainer, mode, seen, turn, scramble, ready } = setup();
  recorder.connect(SOLVED);
  trainer.use(mode);
  await ready();
  turn(renameMoves(trainer.scramble, held.actual).slice(0, 2));
  turn(parseMoves('F U B L D R F'));
  assert.equal(recorder.phase, 'idle');
  assert.equal(trainer.scramble, null);
  await ready();
  assert.equal(seen.tasks, 1);
  scramble();
  assert.equal(recorder.state, trainer.task.target);

  trainer.renew();
  await ready();
  assert.equal(seen.tasks, 2);
  scramble();
  assert.equal(recorder.state, trainer.task.target);
});

test('a turn made while the scramble is worked out is taken into account', async () => {
  const { recorder, trainer, mode, turn, scramble, ready } = setup({ delay: 80 });
  recorder.connect(SOLVED);
  trainer.use(mode);
  await wait(20);
  turn(parseMoves('B'));
  await wait(REST + 30);
  assert.equal(trainer.scramble, null); // the way from the old state is of no use
  await ready();
  scramble();
  assert.equal(recorder.state, trainer.task.target);
});

test('a regular cube is scrambled from solved and its attempts have no turns', async () => {
  const { trainer, mode, records, seen, ready } = setup({ smart: false });
  trainer.use(mode);
  await ready();
  const { scramble, task } = trainer;
  assert.equal(applyMoves(SOLVED, renameMoves(scramble, held.actual)), task.target);
  const { changes } = seen;
  trainer.finish({ id: 'x', at: 'now', time: 2500, reached: true });
  assert.equal(seen.changes, changes + 1); // the time is on the screen before the next scramble is
  assert.deepEqual([records[0].cube, records[0].time, records[0].moves], ['plain', 2500, undefined]);
  await ready();
  assert.notEqual(trainer.task, task);
  assert.ok(trainer.scramble);
});

test('an attempt the mode cannot read is not kept', async () => {
  const { recorder, trainer, mode, records, scramble, turn, ready } = setup();
  mode.finish = () => null;
  recorder.connect(SOLVED);
  trainer.use(mode);
  await ready();
  scramble();
  turn(parseMoves('U'));
  recorder.giveUp();
  assert.equal(records.length, 0);
  assert.equal(trainer.last, null);
});
