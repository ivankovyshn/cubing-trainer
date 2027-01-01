// The library gives up on a wrong address only after several seconds, so this test has a file of its own.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOLVED } from '../public/cube.js';
import { FakeQiyi } from './fake-qiyi.mjs';
import { setup } from './link-setup.mjs';

test('QiYi: a cube from the other batch connects on the second try, without questions', async () => {
  const { link, recorder } = await setup(new FakeQiyi({ mac: 'CC:A3:00:00:25:13' }));
  assert.equal(link.address, 'CC:A3:00:00:25:13');
  assert.equal(recorder.state, SOLVED);
  assert.equal(recorder.phase, 'scramble');
});
