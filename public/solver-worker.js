// Works out scrambles away from the page, so that the clock never stutters.

import { route } from './solver.js';

self.onmessage = ({ data: { id, from, to, options } }) => {
  try {
    self.postMessage({ id, moves: route(from, to, options) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
