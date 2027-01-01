// The real Bluetooth library against a software cube that speaks the QiYi protocol.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSolve } from '../public/analysis.js';
import { FakeQiyi } from './fake-qiyi.mjs';
import { commonTests, setup, wait } from './link-setup.mjs';

commonTests({ model: 'QiYi', create: () => new FakeQiyi(), address: 'CC:A3:00:01:4D:2F', protocol: 'qiyi', battery: 64 });

test('QiYi: a remembered address is tried first', async () => {
  const { events } = await setup(new FakeQiyi({ mac: 'CC:A3:00:00:25:13' }), { savedAddress: async () => 'CC:A3:00:00:25:13' });
  assert.ok(!events.log.some((text) => text.startsWith('no answer')));
});

test('QiYi: turns that share a packet, as in fast slice turns, are counted once', async () => {
  const { cube, saved, moves, scramble } = await setup(new FakeQiyi());
  for (const move of scramble) await cube.turn(move);
  // Long enough for a disagreement to be noticed: no packet here shows the cube as it is.
  for (let i = 0; i < moves.length; i += 2) {
    await cube.turn(moves[i], { joined: moves.slice(i + 1, i + 2).map((move) => [move, 15]) });
    await wait(60);
  }
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].moves.map(([move]) => move), moves);
  assert.equal(saved[0].gaps, 0);
  assert.ok(readSolve(saved[0]).whole);
});
