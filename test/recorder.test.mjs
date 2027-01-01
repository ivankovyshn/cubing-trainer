import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FACES, SOLVED, addMove, applyMoves, formatMove, formatMoves, invertMoves, parseMoves, turn } from '../public/cube.js';
import { Recorder, scramblePath, timeline } from '../public/recorder.js';
import { EXAMPLES, buildSolve, quarters } from './human.mjs';

const after = (text, state = SOLVED) => applyMoves(state, parseMoves(text));
const solved = (state) => state === SOLVED;
const SCRAMBLES = [
  "R2 U' F2 D' L2 U B2 L2 D R2 D2 B' L D' R' F D2 B' U R'",
  "L2 R F2 R2 L' U2 D' B U' D F' L R2 B2 U F2 U' D2 L2 D'",
];

function recorderAt(state, scramble, { onFinish = assert.fail, goal = solved, now = () => 0 } = {}) {
  const recorder = new Recorder({ onFinish, now });
  recorder.connect(state);
  recorder.load({ moves: parseMoves(scramble), goal });
  return recorder;
}
const turnAll = (recorder, moves) => moves.forEach((move, i) => recorder.turn({ move, local: i }));

test('turns match the published GAN example and basic identities', () => {
  assert.equal(after('F R'), 'UUFUUFLLFUUURRRRRRFFRFFDFFDRRBDDBDDBLLDLLDLLDLBBUBBUBB');
  for (const face of FACES) assert.equal(turn(SOLVED, face, 4), SOLVED);
  assert.equal(after("R U R' U' ".repeat(6)), SOLVED);
  assert.notEqual(after("R U R' U' ".repeat(5)), SOLVED);
});

test('merging and inverting moves', () => {
  const merge = (text) => formatMoves(parseMoves(text).reduce(addMove, []));
  assert.equal(merge('R R'), 'R2');
  assert.equal(merge("R L R'"), 'L');
  assert.equal(merge("R U R'"), "R U R'");
  assert.equal(formatMoves(invertMoves(parseMoves("R U2 F'"))), "F U2 R'");
});

test('a scramble can be followed quarter by quarter from any state', () => {
  for (const scramble of SCRAMBLES) {
    for (const from of [SOLVED, after('F2 L D B')]) {
      const recorder = recorderAt(from, scramble);
      for (const move of quarters(parseMoves(scramble)).map(formatMove)) {
        assert.equal(recorder.phase, 'scramble');
        recorder.turn({ move, local: 0 });
        assert.deepEqual(recorder.undo, []);
      }
      assert.equal(recorder.phase, 'ready');
      assert.ok(recorder.progress.every((status) => status === 'done'));
    }
  }
});

test('opposite faces may be turned in any order, double turns in either direction', () => {
  const { path, target } = scramblePath(SOLVED, parseMoves("U2 D' R2"));
  assert.ok(path.has(after('U')) && path.has(after("U'")) && path.has(after("D'")) && path.has(after("D' U")));
  assert.equal(target, after("D' U2 R2"));
  const recorder = recorderAt(SOLVED, "U2 D' R2");
  recorder.turn({ move: "D'", local: 0 });
  assert.deepEqual(recorder.progress, ['now', 'done', 'todo']);
});

test('a few wrong turns are listed for undoing, more of them ask for a new scramble', () => {
  const recorder = recorderAt(SOLVED, "R U2 F'");
  turnAll(recorder, ['R', 'B', 'L', 'L']);
  assert.equal(formatMoves(recorder.undo), "L2 B'");
  assert.deepEqual(recorder.progress, ['done', 'now', 'todo']);
  turnAll(recorder, ["L'", "L'", "B'"]);
  assert.deepEqual(recorder.undo, []);
  turnAll(recorder, ['B', 'L', 'D']);
  assert.equal(recorder.phase, 'scramble');
  turnAll(recorder, ['F']);
  assert.equal(recorder.phase, 'idle');
  recorder.load({ moves: parseMoves("F' D'"), goal: solved });
  turnAll(recorder, ["F'", "D'"]);
  assert.equal(recorder.phase, 'ready');
});

test('the timeline follows the cube clock, corrected for its speed', () => {
  const truth = Array.from({ length: 60 }, (_, i) => i * 200);
  const jitter = (i) => [0, 25, 5, 40, 10][i % 5];
  const moves = truth.map((t, i) => ({ cube: 5000 + t * 1.04, local: 90000 + t + jitter(i) }));
  const times = timeline(moves);
  assert.ok(Math.abs(times.at(-1) - truth.at(-1)) < 40, `got ${times.at(-1)}`);

  moves[30] = { cube: null, local: null };
  assert.ok(Math.abs(timeline(moves)[30] - truth[30]) < 40);
  assert.deepEqual(timeline([{ cube: null, local: 10 }, { cube: null, local: 260 }]), [0, 250]);
});

test('an attempt is recorded from the first turn to the goal', () => {
  const { scramble, start, moves } = buildSolve(EXAMPLES.whiteCross);
  const saved = [];
  let clock = 0;
  const recorder = recorderAt(SOLVED, scramble, { onFinish: (attempt) => saved.push(attempt), now: () => clock });
  turnAll(recorder, quarters(parseMoves(scramble)).map(formatMove));
  assert.equal(recorder.phase, 'ready');
  clock = 8000;
  moves.forEach((move, i) => recorder.turn({ move, cube: 8000 + i * 100, local: 8000 + i * 100 }));

  assert.equal(saved.length, 1);
  const [attempt] = saved;
  assert.equal(attempt.start, start);
  assert.equal(attempt.reached, true);
  assert.equal(attempt.time, (moves.length - 1) * 100);
  assert.equal(attempt.inspection, 8000);
  assert.deepEqual(attempt.moves.map(([move]) => move), moves);
  assert.equal(attempt.gaps, 0);
  assert.equal(recorder.phase, 'idle');
});

test('turning a face and back before the start does not start the clock', () => {
  let clock = 0;
  const recorder = recorderAt(SOLVED, 'R U', { now: () => clock });
  turnAll(recorder, ['R', 'U']);
  assert.equal(recorder.phase, 'ready');
  clock = 3000;
  recorder.turn({ move: 'D', local: 500 });
  assert.equal(recorder.phase, 'solving');
  recorder.turn({ move: "D'", local: 700 });
  assert.equal(recorder.phase, 'ready');
  recorder.turn({ move: "U'", local: 4000 });
  assert.equal(recorder.attempt.inspection, 4000);
  assert.equal(recorder.attempt.moves.length, 1);
});

test('a lost last turn is noticed through the state the cube reports', () => {
  const saved = [];
  const recorder = recorderAt(SOLVED, 'R U', { onFinish: (attempt) => saved.push(attempt) });
  turnAll(recorder, ['R', 'U', "U'"]);
  assert.equal(recorder.check(recorder.state), false);
  assert.equal(recorder.check(SOLVED), true);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].gaps, 1);
});

test('an attempt can be given up, and a lost connection drops it', () => {
  const saved = [];
  const recorder = recorderAt(SOLVED, 'R U', { onFinish: (attempt) => saved.push(attempt) });
  turnAll(recorder, ['R', 'U', "U'", 'F']);
  recorder.giveUp();
  assert.equal(saved[0].reached, false);
  assert.equal(recorder.phase, 'idle');

  const other = recorderAt(SOLVED, 'R U');
  turnAll(other, ['R', 'U', "U'"]);
  assert.equal(other.disconnect(), true);
  other.connect(after('R'));
  assert.equal(other.phase, 'scramble'); // still on the way
  assert.equal(other.disconnect(), false);
  other.connect(after('B'));
  assert.equal(other.phase, 'idle');
});
