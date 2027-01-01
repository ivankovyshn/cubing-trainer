import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TWO_GLL } from '../public/algs.js';
import { twoGllOf } from '../public/cases.js';
import { OPPOSITE, SOLVED, cubies, facelets, turn } from '../public/cube.js';
import { cornerFacts, edgeFacts, looksOf } from '../public/recognition.js';

const groupOf = (name) => name.replace(/U?\d+$/, '');
const groups = Map.groupBy(TWO_GLL, ([name]) => groupOf(name));
const key = (facts) => facts.map(({ text, same }) => `${text} ${same}`).join(' | ');
const isTrue = (state) => ({ places, same }) => places.slice(1).every((b, i) => state[b] === (same ? state[places[i]] : OPPOSITE[state[places[i]]]));

test('what is said about the edges is true and tells every case of a group apart', () => {
  for (const [group, list] of groups) {
    const names = new Map();
    for (const [name, , ...algorithms] of list) {
      for (const algorithm of algorithms) {
        for (const state of looksOf(group, algorithm)) {
          assert.equal(twoGllOf(cubies(state)), name);
          const facts = edgeFacts(group, state);
          assert.ok(facts.every(isTrue(state)), name);
          names.set(key(facts), new Set([...(names.get(key(facts)) ?? []), name]));
        }
      }
    }
    assert.ok([...names.values()].every(({ size }) => size === 1), group);
    assert.equal(names.size, 12, group); // every arrangement of the edges is one of the pictures
  }
});

test('only H cases can look different from two sides', () => {
  const twice = TWO_GLL.filter(([name, , algorithm]) => looksOf(groupOf(name), algorithm).length > 1).map(([name]) => name);
  assert.equal(twice.length, 4);
  assert.ok(twice.every((name) => name.startsWith('HU')));
});

const arrangements = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => arrangements(list.toSpliced(i, 1)).map((rest) => [x, ...rest])));

test('what is said about the corners is true for a 2GLL and for no other order of the corners', () => {
  for (const [group, list] of groups) {
    const [state] = looksOf(group, list[0][2]);
    const expected = cornerFacts(group, state);
    assert.ok(expected.every(isTrue(state)), group);
    const { ep, eo } = cubies(SOLVED);
    const twists = cubies(state).co;
    for (const order of arrangements([0, 1, 2, 3])) {
      const other = facelets({ cp: [...order, 4, 5, 6, 7], co: twists, ep, eo });
      const inOrder = order.every((piece, i) => (piece - i + 4) % 4 === order[0]);
      assert.equal(expected.every(isTrue(other)), inOrder, `${group} ${order}`);
    }
  }
});

test('the usual pose of a group is the same for all its cases', () => {
  for (const [group, list] of groups) {
    const poses = new Set(list.map(([, , algorithm]) => cubies(looksOf(group, algorithm)[0]).co.slice(0, 4).join('')));
    assert.equal(poses.size, 1, group);
    // Turning the top must not change what the case is.
    assert.ok(list.every(([name, , algorithm]) => twoGllOf(cubies(turn(looksOf(group, algorithm)[0], 'U', 1))) === name));
  }
});
