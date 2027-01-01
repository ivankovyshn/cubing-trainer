import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLL } from '../public/algs.js';
import { stateBefore } from '../public/cases.js';
import { FACES, SOLVED, applyMoves, sameAxis } from '../public/cube.js';
import { route } from '../public/solver.js';

// The same "random" states every time.
let seed = 20;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const mixed = () => applyMoves(SOLVED, Array.from({ length: 40 }, () => ({ face: FACES[Math.floor(random() * 6)], n: 1 + Math.floor(random() * 3) })));

test('a way is found between any two states, short and without pointless turns', () => {
  for (let i = 0; i < 12; i++) {
    const [from, to] = [i % 3 ? mixed() : SOLVED, mixed()];
    const moves = route(from, to, { budget: 80, random });
    assert.equal(applyMoves(from, moves), to);
    assert.ok(moves.length <= 22, `${moves.length} turns`);
    moves.forEach((move, k) => k && assert.notEqual(move.face, moves[k - 1].face));
    moves.forEach((move, k) => k > 1 && assert.ok(!(sameAxis(move.face, moves[k - 1].face) && sameAxis(move.face, moves[k - 2].face))));
  }
});

test('random first turns make the way to one case different every time', () => {
  const target = stateBefore(PLL.T);
  const ways = Array.from({ length: 8 }, () => route(SOLVED, target, { lead: 1, budget: 60, random }));
  for (const moves of ways) assert.equal(applyMoves(SOLVED, moves), target);
  assert.ok(new Set(ways.map((moves) => JSON.stringify(moves))).size >= 5);
  assert.ok(ways.every((moves) => moves.length <= 18 && !sameAxis(moves[0].face, moves[1].face)));
});

test('nothing to do gives an empty way', () => {
  assert.deepEqual(route(SOLVED, SOLVED), []);
});
