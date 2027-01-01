// Bluefy, the browser with Bluetooth for iPhone and iPad, finds no cube when the search names services.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeQiyi } from './fake-qiyi.mjs';
import { setup } from './link-setup.mjs';

// The chooser of Bluefy: only names count, and a page may use only the services it has named.
class InBluefy extends FakeQiyi {
  searches = 0;
  get bluetooth() {
    return {
      requestDevice: async ({ filters, optionalServices = [] }) => {
        this.searches++;
        const fits = filters.every((filter) => !filter.services) && filters.some(({ namePrefix }) => this.name.startsWith(namePrefix));
        if (!fits || !optionalServices.includes(0xfff0)) throw new DOMException('Nothing found', 'NotFoundError');
        return this;
      },
    };
  }
}
const browser = (userAgent) => Object.defineProperty(globalThis.navigator, 'userAgent', { value: userAgent, configurable: true });

test('the cube is found and connects in Bluefy, and comes back without another search', async () => {
  browser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Bluefy/3.9.3');
  const cube = new InBluefy();
  const { link, recorder } = await setup(cube);
  assert.equal(link.protocol, 'qiyi');
  assert.equal(recorder.phase, 'scramble');
  cube.gatt.disconnect();
  await new Promise((resolve) => setTimeout(resolve, 400));
  await setup(cube, { device: link.device });
  assert.equal(cube.searches, 1);
});

test('the search of the library finds nothing there, so other browsers are told apart', async () => {
  browser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36');
  await assert.rejects(setup(new InBluefy()), { name: 'NotFoundError' });
});
