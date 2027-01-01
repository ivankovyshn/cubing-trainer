// The analysis against 30 real solves, whose numbers were worked out separately before the app existed.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { f2lFace, readDrill, readF2l, readLast, readSolve, tidy } from '../public/analysis.js';
import { PLL, TWO_GLL } from '../public/algs.js';
import { OPPOSITE, SOLVED, applyMoves, formatMoves, hold, inHold, invertMoves, parseMoves, readAlgorithm, renameMoves } from '../public/cube.js';
import { mixedState } from '../public/targets.js';
import { EXAMPLES, buildSolve } from './human.mjs';
import { solveCfop } from './robot.mjs';

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const near = (value, expected, slack = 5) => assert.ok(Math.abs(value - expected) <= slack, `${value}, expected ${expected}`);
const timed = (moves, gap = 100) => moves.map((move, i) => ({ ...move, t: i * gap }));
const quarters = (moves) => moves.flatMap(({ face, n }) => (n === 2 ? [{ face, n: 1 }, { face, n: 1 }] : [{ face, n }]));

const lines = readFileSync(new URL('./solves.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse);
const solves = lines.map(readSolve);
const whole = solves.filter((solve) => solve.whole);

test('the 30 recorded solves give the numbers found before', () => {
  assert.equal(solves.length, 30);
  assert.deepEqual(solves.flatMap((solve, i) => (solve.whole ? [] : [i + 1])), [3]);
  near(mean(solves.map((solve) => solve.time)), 14160, 10);
  near(mean(whole.map((solve) => solve.f2l.cross)), 1910);
  const pauses = whole.flatMap((solve) => solve.f2l.pairs.map((pair) => pair.pause));
  assert.equal(pauses.length, 113);
  near(mean(pauses), 820);
  near(mean(whole.map((solve) => solve.last.oll.recognition)), 880);
  near(mean(whole.map((solve) => solve.last.oll.execution)), 1070);
  near(mean(whole.map((solve) => solve.last.pll.recognition)), 960);
  near(mean(whole.map((solve) => solve.last.pll.execution)), 1520);
  assert.equal(solves.filter((solve) => solve.f2l.face === 'U').length, 22); // white cross
});

test('every OLL and PLL of those solves is named', () => {
  const names = '16/Ub 38/E 43/Ga 25/H 11/Rb 26/T 32/Aa 5/T 31/Ua 38/Z 10/Aa 32/Ab 9/Ua 12/Z 49/Gb 53/Ja 44/Ab 41/Jb 29/Rb 52/T 10/F 22/Ja 22/Ub 37/E 38/Gd 13/Jb 9/Y 32/Ua 57/Ga 14/Jb';
  assert.equal(solves.map(({ last }) => `${last.oll.name}/${last.pll.name}`).join(' '), names);
});

for (const [name, parts] of Object.entries(EXAMPLES)) {
  test(`stages are found where they were put: ${name}`, () => {
    const { start, moves, ends } = buildSolve(parts);
    const turns = timed(parseMoves(moves.join(' ')));
    const at = (count) => (count - 1) * 100;
    const f2l = readF2l(start, turns);
    assert.equal(f2l.face, name === 'whiteCross' ? 'U' : 'D');
    assert.equal(f2l.cross, at(ends.cross));
    assert.equal(f2l.time, at(ends.pair4));
    assert.deepEqual(f2l.pairs.map(({ pause }) => pause), [100, 100, 100, 100]);
    assert.deepEqual(f2l.pairs.map(({ time }) => time), [ends.pair1 - ends.cross, ends.pair2 - ends.pair1, ends.pair3 - ends.pair2, ends.pair4 - ends.pair3].map((n) => n * 100));
    assert.equal(new Set(f2l.pairs.map(({ slot }) => slot)).size, 4);
    const { last } = readSolve({ start, moves: moves.map((move, i) => [move, i * 100, i]) });
    assert.equal(last.oll.recognition + last.oll.execution, (ends.oll - ends.pair4) * 100);
    assert.equal(last.pll.recognition + last.pll.execution, (ends.pll - ends.oll) * 100);
    assert.equal(last.last, (ends.end - ends.pll) * 100);
  });
}

test('the last pair, OLL and PLL are read with yellow on top as well', () => {
  const held = hold('D', 'F');
  const solution = readAlgorithm(`U2 R U' R' U R U' R' U' F R U R' U' F' U2 ${PLL.Ja} U'`);
  const turns = timed(renameMoves(quarters(solution), held.actual));
  const start = applyMoves(SOLVED, invertMoves(turns));
  assert.equal(f2lFace(start), undefined);
  const { pair, oll, pll, last, time } = readLast(start, turns, held);
  assert.equal(pair.slot, 0);
  assert.equal(pair.way, "R U' R' U R U' R'");
  assert.equal(oll.name, '45');
  assert.equal(oll.recognition, 200); // one turn of the top, then F
  assert.equal(pll.name, 'Ja');
  assert.equal(pll.way, formatMoves(tidy(readAlgorithm(PLL.Ja))));
  assert.equal(last, 100);
  assert.equal(time, (turns.length - 1) * 100);
});

test('a drill measures recognition from the end of the scramble and notices two looks', () => {
  const held = hold('D', 'F');
  const drill = (text, known, inspection = 0) => {
    const moves = readAlgorithm(text);
    const start = applyMoves(SOLVED, renameMoves(invertMoves(moves), held.actual));
    return readDrill(start, timed(renameMoves(quarters(moves), held.actual)), held, inspection, known.map(readAlgorithm));
  };
  const one = drill("U' R U R' U' R U' R' U2 R U' R' U2 R U R'", ["R U R' U' (R U' R' U2)2 R U R'"], 700);
  assert.equal(one.recognition, 800); // U' first, then R
  assert.equal(one.looks, 1);

  // A Sune and then the edges, against an algorithm that does both at once.
  assert.equal(drill(`R U R' U R U2 R' ${PLL.Ua}`, ["R U R' U' (R U' R' U2)2 R U R'"]).looks, 2);
  // Some taught algorithms are two known ones in a row, and they may be done from any side.
  for (const [name, , ...algorithms] of TWO_GLL) {
    for (const algorithm of algorithms) assert.equal(drill(`y ${algorithm} U`, algorithms).looks, 1, name);
  }
  assert.equal(drill('U', ['R']), null); // nothing but the top was turned

  // The own algorithm may make both layers whole on the way: only a stop there means a second look.
  const twoParts = (stop) => {
    const [first, second] = ["R U R' U R U2 R'", PLL.Ua].map((text) => quarters(readAlgorithm(text)));
    const start = applyMoves(SOLVED, invertMoves([...first, ...second]));
    const turns = [...timed(first), ...timed(second).map((turn) => ({ ...turn, t: turn.t + first.length * 100 - 100 + stop }))];
    return readDrill(start, turns, hold('U'), 0, [], 700).looks;
  };
  assert.deepEqual([300, 900].map(twoParts), [1, 2]);
});

test('whole solves of mixed cubes are read pair by pair, on any cross colour', () => {
  let seed = 11;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const up of ['U', 'D', 'R']) {
    for (let i = 0; i < 4; i++) {
      const held = hold(up);
      const start = mixedState(random);
      const parts = solveCfop(inHold(start, held));
      const names = Object.keys(parts);
      const lengths = names.map((name) => quarters(parts[name]).length);
      const end = (name) => 100 * (lengths.slice(0, names.indexOf(name) + 1).reduce((a, b) => a + b) - 1);
      const turns = timed(renameMoves(quarters(Object.values(parts).flat()), held.actual));
      const read = readF2l(start, turns);
      assert.equal(read.face, OPPOSITE[up]);
      assert.equal(read.cross, end('cross'));
      assert.equal(read.time, end('pair4'));
      assert.equal(read.pairs.length, 4);
      const { last } = readSolve({ start, moves: turns.map(({ face, n, t }, k) => [formatMoves([{ face, n }]), t, k]) });
      assert.equal(last.oll.recognition + last.oll.execution, end('oll') - end('pair4'));
      assert.equal(last.pll.recognition + last.pll.execution, end('pll') - end('oll'));
    }
  }
});
