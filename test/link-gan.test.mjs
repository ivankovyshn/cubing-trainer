// The real Bluetooth library against a software cube that speaks the GAN protocol.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeCube } from './fake-cube.mjs';
import { commonTests, setup, wait } from './link-setup.mjs';

commonTests({ model: 'GAN', create: () => new FakeCube(), address: 'AB:12:34:CD:56:EF', protocol: 'gan-v1', battery: 85 });

test('GAN: asks for the address when the browser cannot read it', async () => {
  let asked = 0;
  const { recorder } = await setup(new FakeCube({ advertises: false }), { askAddress: async () => (asked++, 'ab:12:34:cd:56:ef') });
  assert.equal(asked, 1);
  assert.equal(recorder.phase, 'scramble');
});

test('GAN: a saved address is used without asking', async () => {
  const { link } = await setup(new FakeCube({ advertises: false }), { savedAddress: async () => 'AB:12:34:CD:56:EF' });
  assert.equal(link.address, 'AB:12:34:CD:56:EF');
});

test('a dropped connection reports whether a solve was cut short', async () => {
  const { cube, recorder, events, moves, scramble } = await setup(new FakeCube());
  for (const move of scramble) await cube.turn(move);
  for (const move of moves.slice(0, 5)) await cube.turn(move);
  cube.gatt.disconnect();
  assert.deepEqual(events.lost, [true]);
  assert.equal(recorder.phase, 'offline');
});

test('state reports that keep coming do not hide a disagreement', async () => {
  const { cube, recorder, link, scramble } = await setup(new FakeCube());
  await cube.turn(scramble[0], { dropped: true });
  for (let i = 0; i < 8; i++) {
    await link.refresh();
    await wait(200);
  }
  assert.equal(recorder.state, cube.state);
});
