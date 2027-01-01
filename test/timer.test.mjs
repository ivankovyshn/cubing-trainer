// A GAN timer made of software, and the stopwatch that follows it or the space bar.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkTimer, readPacket } from '../public/gan-timer.js';
import { Stopwatch } from '../public/stopwatch.js';
import { FakeTimer, packet } from './fake-timer.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('packets are read, broken ones are ignored', () => {
  assert.deepEqual(readPacket(packet(6)), { event: 'on' });
  assert.deepEqual(readPacket(packet(4, 83456)), { event: 'stopped', time: 83456 });
  const broken = packet(4, 9870);
  broken.setUint8(5, 1);
  assert.equal(readPacket(broken), null);
  assert.equal(readPacket(new DataView(new ArrayBuffer(0))), null);
});

test('a GAN timer drives the stopwatch and gives the time', async () => {
  const timer = new FakeTimer();
  Object.defineProperty(globalThis.navigator, 'bluetooth', { value: timer.bluetooth, configurable: true });
  const phases = [];
  const times = [];
  let lost = 0;
  const watch = new Stopwatch({ onChange: () => phases.push(watch.phase), onStop: (time) => times.push(time) });
  const link = await linkTimer({ onEvent: (event) => watch.follow(event), onLost: () => lost++ });
  assert.equal(link.name, 'GAN Timer Test');

  await timer.solve(12345);
  assert.deepEqual(phases, ['holding', 'set', 'running', 'idle']);
  assert.deepEqual(times, [12345]);

  timer.send(6); // hands on and off too early
  timer.send(2);
  assert.equal(watch.phase, 'idle');
  timer.gatt.disconnect();
  assert.equal(lost, 1);
});

test('the space bar starts after being held and any press stops', async () => {
  let clock = 0;
  const times = [];
  const watch = new Stopwatch({ onChange: () => {}, onStop: (time) => times.push(time), now: () => clock });
  watch.press();
  watch.release();
  assert.equal(watch.phase, 'idle');
  watch.press();
  await wait(350);
  assert.equal(watch.phase, 'set');
  watch.release();
  assert.equal(watch.phase, 'running');
  clock = 9870;
  watch.press();
  watch.release();
  assert.deepEqual(times, [9870]);
  assert.equal(watch.phase, 'idle');
});
