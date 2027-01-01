// What the connection tests share. The library finds its cube in navigator.bluetooth, one for the whole
// process, so each cube has a file of its own and the files run side by side.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSolve } from '../public/analysis.js';
import { SOLVED, formatMove, parseMoves } from '../public/cube.js';
import { linkCube } from '../public/link.js';
import { Recorder } from '../public/recorder.js';
import { EXAMPLES, buildSolve, quarters } from './human.mjs';

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function setup(cube, handlers = {}) {
  Object.defineProperty(globalThis.navigator, 'bluetooth', { value: cube.bluetooth, configurable: true });
  const saved = [];
  const events = { info: [], lost: [], log: [], changes: 0 };
  const recorder = new Recorder({ onFinish: (record) => saved.push(record) });
  const { scramble, moves, ends } = buildSolve(EXAMPLES.whiteCross);
  const link = await linkCube(recorder, {
    savedAddress: async () => null,
    askAddress: async () => assert.fail('asked for the address'),
    onChange: () => events.changes++,
    onInfo: (event) => events.info.push(event),
    onLost: (interrupted) => events.lost.push(interrupted),
    onLog: (text) => events.log.push(text),
    ...handlers,
  });
  recorder.load({ moves: parseMoves(scramble), goal: (state) => state === SOLVED });
  return { cube, recorder, link, saved, events, moves, ends, scramble: quarters(parseMoves(scramble)).map(formatMove) };
}

// What every cube must be able to do.
export function commonTests({ model, create, address, protocol, battery }) {
  test(`${model}: connects, follows the scramble and records the solve`, async () => {
    const { cube, recorder, link, saved, events, moves, ends, scramble } = await setup(create());
    assert.equal(link.address, address);
    assert.equal(link.protocol, protocol);
    assert.equal(recorder.phase, 'scramble');
    assert.ok(events.info.some((event) => event.type === 'battery' && event.battery === battery));

    for (const move of scramble) await cube.turn(move);
    await wait(50);
    assert.equal(recorder.phase, 'ready');
    for (const move of moves) await cube.turn(move, { after: 150 });
    await wait(50);

    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0].moves.map(([move]) => move), moves);
    assert.equal(saved[0].time, (moves.length - 1) * 150);
    assert.equal(readSolve(saved[0]).f2l.cross, (ends.cross - 1) * 150);
    assert.equal(saved[0].gaps, 0);
  });

  test(`${model}: turns lost on the way are recovered from the next packet`, async () => {
    const { cube, recorder, saved, moves, scramble } = await setup(create());
    for (const [i, move] of scramble.entries()) await cube.turn(move, { dropped: i % 5 === 3 });
    await wait(50);
    assert.equal(recorder.phase, 'ready');
    for (const [i, move] of moves.entries()) await cube.turn(move, { dropped: i % 7 === 4 && i < moves.length - 1 });
    await wait(50);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].moves.length, moves.length);
    assert.equal(saved[0].time, (moves.length - 1) * 100);
    assert.ok(saved[0].moves.some(([, , , , recovered]) => recovered === 1));
  });

  test(`${model}: a lost final turn is found by asking the cube for its state`, async () => {
    const { cube, recorder, link, saved, moves, scramble } = await setup(create());
    for (const move of scramble) await cube.turn(move);
    for (const [i, move] of moves.entries()) await cube.turn(move, { dropped: i === moves.length - 1 });
    assert.equal(saved.length, 0);
    await link.refresh();
    await wait(1400);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].gaps, 1);

    // The next packet brings the lost turn along; it must not be counted again.
    recorder.load({ moves: parseMoves("R' F2"), goal: () => false });
    await cube.turn("R'");
    await wait(50);
    assert.equal(recorder.state, cube.state);
    assert.deepEqual(recorder.progress, ['done', 'now']);

    // Turns recovered much later, when turn numbers have moved on, still count.
    for (let i = 0; i < 40; i++) for (const move of ['R', 'U', "R'", "U'"]) await cube.turn(move, { dropped: move === 'U' });
    await wait(50);
    assert.equal(recorder.state, cube.state);
  });

  test(`${model}: marking the cube as solved brings a confused cube back`, async () => {
    const cube = create();
    await cube.turn("F'");
    await cube.turn('D');
    const { recorder, link } = await setup(cube);
    assert.notEqual(recorder.state, SOLVED);
    await link.markSolved();
    await wait(50);
    assert.equal(recorder.state, SOLVED);
  });
}
