// A finger instead of the keyboard: the clock under it, and the keys that write turns.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kindOf } from '../public/device.js';
import { typed } from '../public/pad.js';
import { Stopwatch } from '../public/stopwatch.js';
import { timeByTouch } from '../public/touch.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The fingers on the screen stand in `touches`, the ones this event is about in `changedTouches`.
function touch(type, { x = 0, y = 0, others = 0 } = {}) {
  const one = { clientX: x, clientY: y };
  const event = new Event(type, { cancelable: true });
  event.changedTouches = [one];
  event.touches = type === 'touchend' ? Array(others).fill(one) : [one, ...Array(others).fill(one)];
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function begin() {
  globalThis.window = new EventTarget();
  const times = [];
  let clock = 0;
  let isFree = true;
  const watch = new Stopwatch({ onChange: () => {}, onStop: (time) => times.push(time), now: () => clock });
  timeByTouch({ watch, mayStart: () => isFree });
  return { watch, times, pass: (ms) => (clock += ms), busy: () => (isFree = false) };
}

test('a finger that holds and lets go starts the clock, the next touch stops it', async () => {
  const { watch, times, pass } = begin();
  assert.equal(touch('touchstart'), false);
  await wait(350);
  assert.equal(watch.phase, 'set');
  assert.equal(touch('touchend'), true);
  assert.equal(watch.phase, 'running');
  pass(9870);
  assert.equal(touch('touchstart'), true); // so that no button under the finger is pressed
  assert.deepEqual(times, [9870]);

  touch('touchstart', { others: 1 }); // the other hand comes down a moment later
  touch('touchend', { others: 1 });
  touch('touchend');
  assert.equal(watch.phase, 'idle');
});

test('a short touch, a scrolling finger and a button start nothing', async () => {
  const { watch, busy } = begin();
  touch('touchstart');
  touch('touchend');
  assert.equal(watch.phase, 'idle');

  touch('touchstart', { y: 100 });
  touch('touchmove', { y: 95 });
  assert.equal(watch.phase, 'holding');
  touch('touchmove', { y: 60 });
  assert.equal(watch.phase, 'idle');
  await wait(350);
  touch('touchend', { y: 60 });
  assert.equal(watch.phase, 'idle');

  touch('touchstart');
  touch('touchcancel');
  assert.equal(watch.phase, 'idle');

  busy();
  touch('touchstart');
  assert.equal(watch.phase, 'idle');
});

test('keys write turns, and the last ones change the turn before', () => {
  const write = (text, ...keys) => keys.reduce(typed, text);
  assert.equal(write('', 'R', "U'", 'F2', 'L', 'w', 'x', 'D', '⌫', "B'", '2'), "R U' F2 Lw x B2 ");
  assert.equal(write('', 'R', "'", "'", '2', 'w', 'w'), 'R2 ');
  assert.equal(write('', 'M', 'w', "'", 'y', '2'), "M' y2 ");
  assert.equal(write('', 'w', '2', '⌫'), '');
  // What was written by hand stays what it meant.
  assert.equal(write('r u', 'F'), 'R U F ');
  assert.equal(write('R l', "'"), "R Lw' ");
  assert.equal(write('R ?', 'U'), 'R ?');
  assert.equal(write('R ?', '⌫'), 'R ');
});

test('a device is told by what its browser says', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  assert.equal(kindOf({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 }), 'iphone');
  assert.equal(kindOf({ userAgent: mac, maxTouchPoints: 5 }), 'ipad');
  assert.equal(kindOf({ userAgent: mac, maxTouchPoints: 0 }), 'mac');
  assert.equal(kindOf({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', maxTouchPoints: 0 }), 'windows');
  assert.equal(kindOf({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36', maxTouchPoints: 5 }), 'android');
  assert.equal(kindOf({ userAgent: 'something else' }), 'device');
});
