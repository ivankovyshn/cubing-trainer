// Every algorithm the app teaches or builds scrambles with is checked by calculation.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { F2L, OLL, PLL, TWO_GLL, WV, WV_BASIC } from '../public/algs.js';
import {
  OLL_ODDS, PAIRS, PLL_ODDS, f2lDone, ollOf, pairOf, pllOf, stateBefore, twoGllOf, winterOf,
} from '../public/cases.js';
import { topDone } from '../public/analysis.js';
import { FACES, SOLVED, applyMoves, cubies, hold, inHold, invertMoves, mirror, mirrorAlgorithm, outOfHold, readAlgorithm, renameMoves, turn } from '../public/cube.js';

const cubeBefore = (algorithm) => cubies(stateBefore(algorithm));
const total = (odds) => Object.values(odds).reduce((sum, value) => sum + value, 0);

test('pieces, products of states and holds agree with turning the cube', () => {
  const moves = readAlgorithm("R U2 F' L D B2 R' U F D' L2 B");
  const state = applyMoves(SOLVED, moves);
  for (const up of FACES) {
    const held = hold(up);
    assert.equal(inHold(SOLVED, held), SOLVED);
    assert.equal(inHold(state, held), applyMoves(SOLVED, renameMoves(moves, held.shown)));
    assert.equal(outOfHold(inHold(state, held), held), state);
  }
  assert.equal(hold('D', 'F').actual.R, 'L'); // yellow up, green in front: orange on the right
});

test('all 57 OLL and 21 PLL are told apart, whichever way they are seen', () => {
  assert.equal(Object.keys(OLL).length, 57);
  assert.equal(Object.keys(PLL).length, 21);
  for (const [cases, nameOf] of [[OLL, ollOf], [PLL, pllOf]]) {
    for (const [name, algorithm] of Object.entries(cases)) {
      const state = stateBefore(algorithm);
      assert.ok(f2lDone(cubies(state)), name);
      for (const front of ['F', 'R', 'B', 'L']) {
        for (const u of [0, 1, 2, 3]) assert.equal(String(nameOf(cubies(turn(inHold(state, hold('U', front)), 'U', u)))), name);
      }
    }
  }
  assert.equal(ollOf(cubies(SOLVED)), 'skip');
  assert.equal(pllOf(cubies(turn(SOLVED, 'U'))), 'skip');
  // 216 ways to orient the last layer and 72 to permute it, less the solved ones.
  assert.equal(total(OLL_ODDS), 215);
  assert.equal(total(PLL_ODDS), 71);
});

test('all 41 pairs are told apart in every slot and solved without spoiling the rest', () => {
  assert.equal(F2L.length, 41);
  assert.equal(PAIRS.size, 41);
  for (const algorithm of F2L) {
    const { cp, co, ep, eo } = cubeBefore(algorithm);
    assert.ok([5, 6, 7].every((i) => cp[i] === i && !co[i]) && [4, 5, 6, 7, 9, 10, 11].every((i) => ep[i] === i && !eo[i]), algorithm);
    ['F', 'L', 'B', 'R'].forEach((front, slot) => {
      const moves = renameMoves(invertMoves(readAlgorithm(algorithm)), hold('U', front).actual);
      assert.equal(PAIRS.get(pairOf(applyMoves(SOLVED, moves), slot)), algorithm);
    });
  }
});

test('all 27 Winter Variation cases differ and every algorithm orients the top while the pair goes in', () => {
  assert.equal(WV.length, 27);
  WV.forEach((algorithms, i) => {
    for (const algorithm of algorithms) {
      assert.equal(winterOf(stateBefore(algorithm)), `WV${i + 1}`, algorithm);
      assert.equal(winterOf(turn(stateBefore(algorithm), 'U')), `WV${i + 1}`, algorithm);
    }
    if (i < WV_BASIC) assert.ok(/^[RU2' ]+$/.test(algorithms[0]) && algorithms[0].replace(/^U\S* /, '').split(' ').length <= 9);
  });
  assert.equal(winterOf(SOLVED), undefined);
  assert.equal(winterOf(stateBefore("R U' R' F R U R' U' F'")), undefined); // edges come out flipped
});

test('every Winter Variation works in the mirror, with the pair on the left', () => {
  assert.equal(mirror(SOLVED), SOLVED);
  assert.equal(mirrorAlgorithm("R2 D' F U2' L'"), "L2 D F' U2 R");
  WV.forEach((algorithms, i) => {
    for (const algorithm of algorithms) {
      const other = mirrorAlgorithm(algorithm);
      assert.equal(mirrorAlgorithm(other), algorithm);
      const state = stateBefore(other);
      assert.equal(state, mirror(stateBefore(algorithm)), algorithm);
      assert.equal(winterOf(mirror(state)), `WV${i + 1}`);
      assert.equal(winterOf(state), undefined, 'a pair for the left does not go in from the right');
      // Only the front left slot is open, and the top comes out in one colour.
      const { cp, co, ep, eo } = cubies(state);
      assert.ok([4, 6, 7].every((place) => cp[place] === place && !co[place]) && [4, 5, 6, 7, 8, 10, 11].every((place) => ep[place] === place && !eo[place]), other);
      const end = cubies(applyMoves(state, readAlgorithm(other)));
      assert.ok(f2lDone(end) && topDone(end), other);
    }
  });
});

test('the 56 cases from the 2GLL file differ, and all algorithms listed for a case solve that case', () => {
  assert.equal(TWO_GLL.length, 56);
  assert.equal(new Set(TWO_GLL.map(([name]) => name)).size, 56);
  const corners = { UU: '23', TU: '24', LU: '25', HU: '21', Pi: '22' };
  for (const [name, , ...algorithms] of TWO_GLL) {
    for (const algorithm of algorithms) {
      const cube = cubeBefore(algorithm);
      assert.equal(twoGllOf(cube), name, algorithm);
      assert.equal(String(ollOf(cube)), corners[name.slice(0, 2)], name);
    }
  }
  assert.equal(twoGllOf(cubeBefore(PLL.T)), undefined);
  assert.equal(twoGllOf(cubeBefore(OLL[27])), undefined); // left out of the file: already known as a Sune
});
