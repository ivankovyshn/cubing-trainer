import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossLength, shortestCrosses } from '../public/cross.js';
import { SOLVED, applyMoves, cubies, facelets, formatMoves, hold, inHold, invertMoves, readAlgorithm, renameMoves } from '../public/cube.js';
import { readPlan, readTurns } from '../public/planning.js';
import { mixedState } from '../public/targets.js';
import { solveCfop } from './robot.mjs';

let seed = 3;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const read = (text) => readTurns(text).turns.join(' ');

test('turns are read however they are typed', () => {
  assert.equal(read("z2 D R' F2 L U2'"), "z2 D R' F2 L U2");
  assert.equal(read('RUR’U’ R‘ F3'), "R U R' U' R' F'");
  assert.equal(read('к г кє гє'), "R U R' U'"); // the keyboard was left in Ukrainian
  assert.equal(read('Я2 В КЄ а'), "z2 D R' f");
  assert.equal(read("z2 d r' f"), "z2 D R' F"); // all small: nobody means wide turns
  assert.equal(read("Rw U r' m2 E"), "r U r' M2 E");
  assert.equal(read("z2 // inspection\nD R' F // cross\n(U R U' R')"), "z2 D R' F U R U' R'");
  assert.equal(readTurns('R U q F').unknown, 'q');
  assert.deepEqual(readTurns('  '), { turns: [], unknown: null });
});

test('the shortest crosses are right and no longer than anything else', () => {
  assert.equal(crossLength(SOLVED), 0);
  const lengths = [];
  for (let i = 0; i < 60; i++) {
    const state = mixedState(random);
    const length = crossLength(state);
    lengths.push(length);
    const ways = shortestCrosses(state);
    assert.ok(ways.length && ways.every((way) => way.length === length && crossLength(applyMoves(state, way)) === 0));
    assert.equal(new Set(ways.map(formatMoves)).size, ways.length);
    // One turn changes the distance by one at most.
    assert.ok(['U', 'R', 'F', 'D'].every((face) => Math.abs(crossLength(applyMoves(state, [{ face, n: 1 }])) - length) <= 1));
  }
  assert.ok(Math.max(...lengths) <= 8);
  assert.ok(Math.abs(lengths.reduce((a, b) => a + b) / 60 - 5.8) < 0.3, `average ${lengths.reduce((a, b) => a + b) / 60}`); // 5.81 is known
});

// A plan of a person who solves the cross on `down` and looks at the cube with `front` in front.
function plan(start, up, front, parts = ['cross', 'pair1']) {
  const solution = solveCfop(inHold(start, hold(up, front)));
  return { text: formatMoves(parts.flatMap((part) => solution[part])), cross: solution.cross.length };
}

test('a cross and a pair are found, whichever way the cube was held', () => {
  for (const [up, front, before] of [['D', 'F', ''], ['D', 'F', 'z2'], ['D', 'B', 'x2'], ['D', 'B', ''], ['U', 'F', ''], ['U', 'R', 'y'], ['D', 'R', '']]) {
    const start = mixedState(random);
    const { text, cross } = plan(start, up, front);
    const result = readPlan(start, readTurns(`${before} ${text}`).turns);
    assert.deepEqual([result.hold, result.cross, result.broken], [up + front, cross, false], `${up}${front} ${before}`);
    assert.equal(result.face, { D: 'U', U: 'D' }[up]);
    assert.ok(result.pairs.length >= 1);
    assert.equal(result.best, cross); // the robot takes the shortest way
    assert.equal(result.other, crossLength(inHold(start, hold(result.face, 'F'))));
  }
});

test('a cross that comes apart after a wrong pair still counts', () => {
  const start = mixedState(random);
  const { text, cross } = plan(start, 'D', 'F', ['cross']);
  const result = readPlan(start, readTurns(`${text} R U`).turns);
  assert.deepEqual([result.cross, result.broken, result.pairs], [cross, true, []]);
});

test('an unfinished cross is told by its edges', () => {
  // A cube whose white cross is done and the rest is mixed, held with yellow up; then a few turns back.
  const held = hold('D', 'F');
  const mixed = mixedState(random);
  const crossed = applyMoves(mixed, renameMoves(solveCfop(inHold(mixed, held)).cross, held.actual));
  const from = (state, text) => applyMoves(state, renameMoves(invertMoves(readAlgorithm(text)), held.actual));

  const turned = readPlan(from(crossed, "R F L' D"), readTurns("R F L'").turns);
  assert.deepEqual([turned.hold, turned.cross, turned.missing, turned.wrong], ['DF', null, { face: 'D', n: 1 }, []]);

  const lacking = readPlan(from(crossed, "R F L' D R2"), readTurns("R F L' D").turns);
  // Yellow up and green in front puts orange on the right.
  assert.deepEqual([lacking.cross, lacking.missing, lacking.wrong], [null, null, [{ colours: ['U', 'L'], flipped: false }]]);

  const pieces = cubies(crossed);
  const other = pieces.ep.findIndex((piece) => piece > 3);
  const flip = facelets({ ...pieces, eo: pieces.eo.map((twist, i) => (i === 1 || i === other ? 1 - twist : twist)) });
  assert.deepEqual(readPlan(from(flip, 'U'), ['U']).wrong, [{ colours: ['U', 'F'], flipped: true }]);
});

test('a plan that comes to nothing is about the cross at the bottom, unless the other one is much closer', () => {
  const faces = Array.from({ length: 60 }, () => readPlan(mixedState(random), readTurns('R U F').turns).face);
  assert.ok(faces.filter((face) => face === 'U').length > 50, faces.join(''));
  const turnedOver = Array.from({ length: 60 }, () => readPlan(mixedState(random), readTurns("x2 R U F").turns));
  assert.ok(turnedOver.filter(({ face, hold }) => face === 'U' && hold === 'DB').length > 50);
  assert.equal(readPlan(mixedState(random), ['z2']).hold, 'DF'); // nothing but a rotation
});
