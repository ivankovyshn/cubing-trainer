import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readLast, readSolve } from '../public/analysis.js';
import { OLL, PLL, TWO_GLL, WV } from '../public/algs.js';
import { PAIRS, SLOT_FRONTS, f2lDone, ollOf, pairOf, pllOf, twoGllOf, winterOf } from '../public/cases.js';
import { SOLVED, applyMoves, cubies, hold, invertMoves, mirror, mirrorAlgorithm, readAlgorithm, renameMoves, turn } from '../public/cube.js';
import { averages, caseTimes, drillCases, nextPace, ownWays, pauseLimit, slowness } from '../public/stats.js';
import { drillState, fitted, lastSlotState, mixedState, pick } from '../public/targets.js';
import { lastSlotOf, waysOf } from '../public/ways.js';

let seed = 5;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const solved = (state) => state === SOLVED;
const some = (list) => list[Math.floor(random() * list.length)];
const usual = hold('U', 'F');

test('mixed states are possible cubes and differ', () => {
  const states = Array.from({ length: 200 }, () => mixedState(random));
  assert.equal(new Set(states).size, 200);
  const odd = (list) => list.flatMap((a, i) => list.slice(i + 1).filter((b) => b < a)).length % 2;
  for (const state of states) {
    const { cp, co, ep, eo } = cubies(state);
    assert.equal(co.reduce((a, b) => a + b) % 3, 0);
    assert.equal(eo.reduce((a, b) => a + b) % 2, 0);
    assert.equal(odd(cp), odd(ep));
  }
});

test('weights are respected', () => {
  const counts = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 4000; i++) counts[pick({ a: 1, b: 3, c: 0 }, random)]++;
  assert.equal(counts.c, 0);
  assert.ok(Math.abs(counts.b / 4000 - 0.75) < 0.04, `b came up ${counts.b} times`);
});

// Solves a last slot like a person who knows only these algorithms, and reads what it was made of.
function solveLastSlot(state, slot, wanted, algorithms) {
  const moves = [];
  let now = state;
  const play = (list) => list.forEach((move) => ((now = turn(now, move.face, move.n)), moves.push(move)));
  const until = (algorithm, fronts, test) => {
    for (const front of fronts) {
      for (const n of [0, 1, 2, 3]) {
        const list = [...(n ? [{ face: 'U', n }] : []), ...renameMoves(readAlgorithm(algorithm), hold('U', front).actual)];
        if (test(applyMoves(now, list))) return play(list);
      }
    }
    assert.fail(`${algorithm} does not work`);
  };
  const oriented = (s) => f2lDone(cubies(s)) && pllOf(cubies(s)) !== undefined;
  // With both pieces already in the slot any turn of the top will do for the pair, but not for what follows.
  until(algorithms.pair, [SLOT_FRONTS[slot]], (s) => f2lDone(cubies(s)) && ollOf(cubies(s)) === wanted.oll);
  until(algorithms.oll, SLOT_FRONTS, (s) => oriented(s) && pllOf(cubies(s)) === wanted.pll);
  until(algorithms.pll, SLOT_FRONTS, (s) => pllOf(cubies(s)) === 'skip');
  const read = readLast(state, moves.map((move, t) => ({ ...move, t: t * 100 })), usual);
  assert.deepEqual([read.pair.slot, read.pair.name, read.oll.name, read.pll.name], [slot, wanted.pair, wanted.oll, wanted.pll]);
}

test('a last slot has the pair, OLL and PLL asked for when solved the way it was built', () => {
  const pairs = [...PAIRS.keys()];
  for (let i = 0; i < 150; i++) {
    const wanted = { pair: some(pairs), oll: some(Object.keys(OLL)), pll: some(Object.keys(PLL)) };
    const { state, slot } = lastSlotState(wanted, random);
    solveLastSlot(state, slot, wanted, { pair: PAIRS.get(wanted.pair), oll: OLL[wanted.oll], pll: PLL[wanted.pll] });
  }
});

test('the algorithms shown after a last slot lead through it, the own ones too', () => {
  const solves = readFileSync(new URL('./solves.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse).map(readSolve).filter((solve) => solve?.whole);
  const data = { attempts: [], solves };
  const own = { pair: waysOf(data, 'pair'), oll: waysOf(data, 'oll') };
  for (let i = 0; i < 150; i++) {
    const wanted = { pair: some(Object.keys(i % 2 ? own.pair : Object.fromEntries(PAIRS))), oll: some(Object.keys(i % 3 ? own.oll : OLL)), pll: some(Object.keys(PLL)) };
    const { state, algorithms } = lastSlotOf(data, wanted, random);
    const slot = [0, 1, 2, 3].find((one) => pairOf(state, one) === wanted.pair);
    solveLastSlot(state, slot, wanted, algorithms);
  }
});

test("the person's own algorithms from the 30 solves are used, and useless ones are not", () => {
  const solves = readFileSync(new URL('./solves.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse).map(readSolve);
  const ways = {
    pair: ownWays(solves.map(({ last }) => last.pair), 12),
    oll: ownWays(solves.map(({ last }) => last.oll), 16),
  };
  assert.ok(Object.keys(ways.oll).length >= 20, `${Object.keys(ways.oll).length} own OLL`);
  for (const oll of Object.keys(ways.oll)) {
    const { state, slot, own } = lastSlotState({ pair: some([...PAIRS.keys()]), oll, pll: 'T', ways }, random);
    assert.ok(pairOf(state, slot));
    assert.ok(own, `OLL ${oll}`);
  }
  assert.equal(lastSlotState({ pair: some([...PAIRS.keys()]), oll: '27', pll: 'T', ways: { oll: { 27: 'R U' } } }, random).own, false);
});

test('drills bring up their case, and the algorithm shown solves the cube as it lies', () => {
  const flat = (state) => f2lDone(cubies(state)) && pllOf(cubies(state)) !== undefined;
  for (const [name, , ...algorithms] of TWO_GLL) {
    const begun = drillState({ kind: '2gll', algorithm: algorithms[0] }, random);
    assert.equal(twoGllOf(cubies(begun)), name);
    // However the top is turned before and after, also where the algorithm leaves the cube rolled over, as in TU10.
    for (const n of [0, 1, 2, 3]) {
      const state = turn(begun, 'U', n);
      for (const algorithm of algorithms) assert.equal(applyMoves(state, readAlgorithm(fitted(state, algorithm, solved))), SOLVED, name);
    }
  }
  const rolled = TWO_GLL.find(([name]) => name === 'TU10')[2];
  for (const n of [0, 1, 2, 3]) {
    const state = applyMoves(turn(SOLVED, 'U', n), invertMoves(readAlgorithm(rolled)));
    assert.equal(applyMoves(state, readAlgorithm(fitted(state, rolled, solved))), SOLVED);
  }
  WV.forEach((algorithms, i) => {
    for (const endSolved of [true, false]) {
      for (const [side, look] of [[(algorithm) => algorithm, (state) => state], [mirrorAlgorithm, mirror]]) {
        const own = algorithms.map(side);
        const state = drillState({ kind: 'wv', algorithm: own[0], endSolved }, random);
        assert.equal(winterOf(look(state)), `WV${i + 1}`);
        for (const algorithm of own) assert.ok(flat(applyMoves(state, readAlgorithm(fitted(state, algorithm, flat)))));
        if (endSolved) assert.equal(applyMoves(state, readAlgorithm(fitted(state, own[0], solved))), SOLVED);
      }
    }
  });
});

test('an OLL comes with some PLL, unless the cube has to end solved', () => {
  const endings = new Set();
  for (const [name, algorithm] of Object.entries(OLL)) {
    for (const endSolved of [true, false]) {
      const state = drillState({ kind: 'oll', algorithm, endSolved }, random);
      assert.equal(ollOf(cubies(state)), name);
      const flat = (after) => f2lDone(cubies(after)) && pllOf(cubies(after)) !== undefined;
      const after = pllOf(cubies(applyMoves(state, readAlgorithm(fitted(state, algorithm, endSolved ? solved : flat)))));
      if (endSolved) assert.equal(after, 'skip');
      else endings.add(after);
    }
  }
  assert.ok(endings.size > 8, [...endings].join());
  for (const [name, algorithm] of Object.entries(PLL)) {
    const state = drillState({ kind: 'pll', algorithm, endSolved: false }, random);
    assert.equal(pllOf(cubies(state)), name);
    assert.equal(applyMoves(state, readAlgorithm(fitted(state, algorithm, solved))), SOLVED);
  }
});

test('slow and unseen cases come up more often', () => {
  const stage = (name, time) => ({ name, recognition: time / 2, execution: time / 2 });
  const weight = slowness(caseTimes([stage('a', 2000), stage('b', 2000), stage('c', 4000), null, stage('skip', 0)]));
  assert.deepEqual(['a', 'c', 'never'].map(weight), [1, 4, 2]);
  assert.equal(slowness(caseTimes([]))('a'), 2);
});

test('a case is judged by its last five good tries, and the clock starts at the first look', () => {
  const attempt = (name, time, { ok = true, inspection, recognition } = {}) => ({ time, inspection, result: { name, ok, recognition } });
  const cases = drillCases([
    ...[5000, 4000, 3000, 3000, 3000, 2000, 2000].map((time) => attempt('a', time)),
    attempt('a', null, { ok: false }),
    attempt('b', 1500, { inspection: 700, recognition: 900 }),
    attempt('b', 1500, { inspection: 60000, recognition: null }), // away from the cube for a while
    attempt('c', 900, { ok: false }),
  ]);
  const { a, b, c } = Object.fromEntries(cases);
  assert.deepEqual([a.tries, a.failed, a.times.length, a.first, a.now], [8, 1, 7, 3600, 2600]);
  assert.deepEqual([b.tries, b.times], [2, [2200]]);
  assert.deepEqual([c.tries, c.failed, c.now], [1, 1, null]);
});

test('averages leave out the best and the worst, and a failed solve is the worst', () => {
  assert.deepEqual(averages([12, 10], 5), { now: null, best: null });
  assert.deepEqual(averages([12, 10, 11], 1), { now: 11, best: 10 });
  assert.deepEqual(averages([10, 11, 12, 13, 90], 5), { now: 12, best: 12 });
  assert.deepEqual(averages([9, 9, 9, 10, 11, 12, Infinity], 5), { now: 11, best: 28 / 3 });
  assert.deepEqual(averages([10, Infinity, 12, Infinity, 11], 5), { now: Infinity, best: Infinity });
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(averages(hundred, 100).now, 50.5); // without 1–5 and 96–100
  assert.equal(averages([...hundred.slice(0, 95), ...Array(5).fill(Infinity)], 100).now, 50.5);
});

test('the metronome follows how the solve went', () => {
  assert.deepEqual([0, 1, 2, 3].map((missed) => nextPace(2.5, missed)), [2.6, 2.5, 2.5, 2.4]);
  assert.equal(nextPace(6, 0), 6);
  assert.equal(nextPace(1.5, 9), 1.5);
  assert.deepEqual([null, 2.5, 5].map(pauseLimit), [500, 600, 500]);
});
