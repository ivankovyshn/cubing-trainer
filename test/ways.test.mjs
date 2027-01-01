// The algorithms of OLL and PLL: the person's own ones out of the turns of a smart cube, and what the trainers show.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fingerprints, readSolve, topDone } from '../public/analysis.js';
import { OLL, PLL, TWO_GLL, WV } from '../public/algs.js';
import { PAIRS, f2lDone, stateBefore } from '../public/cases.js';
import { SOLVED, applyMoves, cubies, formatMoves, parseMoves, readAlgorithm, turn, writeAlgorithm } from '../public/cube.js';
import { pathsOf } from '../public/draw.js';
import { KINDS, OLL_GROUPS, PLL_GROUPS } from '../public/kinds.js';
import { algorithmsOf, waysOf } from '../public/ways.js';

const solves = readFileSync(new URL('solves.jsonl', import.meta.url), 'utf8').trim().split('\n').map((line) => readSolve(JSON.parse(line))).filter((solve) => solve?.whole);
const same = (one, two) => fingerprints(one).slice(0, 4).includes(fingerprints(two)[0]);
const store = (attempts = []) => ({ attempts, solves, counted: (mode) => attempts.filter((one) => one.mode === mode) });
const tried = (mode, name, time, way) => ({ mode, cube: 'smart', excluded: false, time, result: { name, ok: true, recognition: 500, way } });

test('turns are written the way hands do them', () => {
  // A cube tells only which outer layers turned: no wide turn, no slice, no turn of the whole cube.
  for (const text of ["R U R' U R U2 R'", "r U R' U' r' F R F'", "M2 U' M2 U2 M2 U' M2", "M U R U R' U' R' F R F' M'", "S R U R' U' R' F R f'", "R' F' U' F U' R U R' U R", "D' R2 U R' U R' U' R U' R2 D U' R' U R"]) {
    assert.equal(writeAlgorithm(parseMoves(formatMoves(readAlgorithm(text)))), text);
  }
});

test('every algorithm of the sheets comes back to the same turns', () => {
  for (const text of [...Object.values(OLL), ...Object.values(PLL), ...WV.flat(), ...TWO_GLL.flatMap(([, , ...list]) => list)]) {
    const moves = readAlgorithm(text);
    assert.equal(fingerprints(readAlgorithm(writeAlgorithm(moves, ['F'])))[0], fingerprints(moves)[0], text);
  }
});

test('the own algorithm of a case comes first, and it solves the case', () => {
  for (const kind of ['oll', 'pll']) {
    const ways = waysOf({ attempts: [], solves }, kind);
    assert.ok(Object.keys(ways).length >= 5, `${kind}: ${Object.keys(ways)}`);
    for (const [name, way] of Object.entries(ways)) {
      const [own, usual] = algorithmsOf(kind, name, way);
      const state = stateBefore((kind === 'oll' ? OLL : PLL)[name]);
      const isDone = (after) => f2lDone(cubies(after)) && topDone(cubies(after)) && (kind === 'oll' || [0, 1, 2, 3].some((n) => turn(after, 'U', n) === SOLVED));
      assert.ok([0, 1, 2, 3].some((n) => isDone(applyMoves(turn(state, 'U', n), readAlgorithm(own)))), `${kind} ${name}: ${own}`);
      if (usual) assert.ok(!same(readAlgorithm(own), readAlgorithm(usual)), `${kind} ${name} is there twice`);
    }
  }
});

test('turns that do not solve the case are not taken for an algorithm', () => {
  const attempts = [tried('pll', 'PLL Aa', 1500, "R U R' U'")];
  assert.equal(waysOf({ attempts, solves: [] }, 'pll').Aa, undefined);
  const good = formatMoves(readAlgorithm(PLL.Aa));
  assert.equal(waysOf({ attempts: [...attempts, tried('pll', 'PLL Aa', 1500, good)], solves: [] }, 'pll').Aa, good);
  assert.deepEqual(algorithmsOf('pll', 'Aa', good), [PLL.Aa]); // the same as in the sheet, so only once
});

test('the groups hold every OLL and PLL once, and what is said about them is true', () => {
  for (const [groups, all] of [[OLL_GROUPS, OLL], [PLL_GROUPS, PLL]]) {
    assert.deepEqual(groups.flatMap(([, keys]) => keys.split(' ')).toSorted(), Object.keys(all).toSorted());
  }
  const look = (key) => {
    const { co, eo } = cubies(stateBefore(OLL[key]));
    return { corners: co.slice(0, 4).filter((twist) => !twist).length, edges: eo.slice(0, 4).map((flip) => !flip) };
  };
  const words = {
    'Хрест угорі': ({ edges }) => edges.every(Boolean),
    Точка: ({ edges }) => !edges.some(Boolean),
    Лінія: ({ corners, edges: [a, b, c, d] }) => !corners && a === c && b === d && a !== b,
    Кутик: ({ corners, edges }) => !corners && edges.filter(Boolean).length === 2 && edges.some((good, i) => good && edges[(i + 1) % 4]),
    'Кути вже орієнтовані': ({ corners }) => corners === 4,
  };
  for (const [name, keys] of OLL_GROUPS) for (const key of keys.split(' ')) assert.ok(words[name]?.(look(key)) ?? true, `${name}: OLL ${key}`);

  // Headlights: the two corner stickers of a side look the same.
  const headlights = (state) => [[9, 11], [18, 20], [36, 38], [45, 47]].filter(([a, b]) => state[a] === state[b]).length;
  const moved = (key) => Object.values(pathsOf(stateBefore(PLL[key]))).map((list) => list.filter((to, from) => to !== from).length);
  const facts = {
    'Лише ребра': (key, lights) => lights === 4 && moved(key)[0] === 0,
    'Лише кути': (key) => moved(key)[1] === 0,
    'Сусідні кути': (key, lights) => lights === 1,
    G: (key, lights) => lights === 1 && moved(key).join() === '3,3',
    'Кути навхрест': (key, lights) => lights === 0,
  };
  for (const [name, keys] of PLL_GROUPS) for (const key of keys.split(' ')) assert.ok(facts[name](key, headlights(stateBefore(PLL[key]))), `${name}: PLL ${key}`);
});

test('the arrows of a PLL lead every piece home', () => {
  for (const [name, text] of Object.entries(PLL)) {
    const state = stateBefore(text);
    const { corners, edges } = pathsOf(state);
    const { cp, ep } = cubies(state);
    const turned = [...corners.map((to, i) => (cp[i] - to + 4) % 4), ...edges.map((to, i) => (ep[i] - to + 4) % 4)];
    assert.equal(new Set(turned).size, 1, name); // all but for one turn of the whole top
  }
  assert.deepEqual(pathsOf(stateBefore(PLL.H)), { corners: [0, 1, 2, 3], edges: [2, 3, 0, 1] });
});

test('OLL and PLL begin with the slowest cases of the solves, later with those of the training', () => {
  for (const kind of ['oll', 'pll']) {
    const { casesOf, usual, before, presets } = KINDS[kind];
    const cases = casesOf(store());
    const times = before(store());
    const begun = cases.filter(usual(store()));
    assert.equal(begun.length, Math.min(8, times.size));
    const fastest = Math.min(...begun.map(({ name }) => times.get(name)));
    assert.ok(cases.every((one) => begun.includes(one) || !(times.get(one.name) > fastest)));

    const [, [slowest, fresh]] = presets(store());
    assert.deepEqual(cases.filter(slowest.fits), begun);
    assert.equal(cases.filter(fresh.fits).length, cases.length - times.size);
    const unseen = cases.find(({ name }) => !times.has(name)).name;
    const [, [slowestNow, freshNow]] = presets(store([tried(kind, unseen, 60000)]));
    assert.ok(cases.filter(slowestNow.fits).some(({ name }) => name === unseen));
    assert.ok(!cases.filter(freshNow.fits).some(({ name }) => name === unseen));
    assert.deepEqual(cases.filter(usual(store([tried(kind, unseen, 60000)]))), begun); // the first choice stays
  }
});

test('every case of every trainer is solved by each algorithm on its card', () => {
  for (const [kind, { casesOf, done }] of Object.entries(KINDS)) {
    const cases = casesOf(store());
    assert.equal(new Set(cases.map(({ name }) => name)).size, cases.length);
    for (const { name, pose, algorithms } of cases) {
      for (const text of algorithms) {
        const ends = [0, 1, 2, 3].flatMap((first) => [0, 1, 2, 3].map((last) => turn(applyMoves(turn(pose, 'U', first), readAlgorithm(text)), 'U', last)));
        assert.ok(ends.some(done), `${kind} ${name}: ${text}`);
      }
    }
  }
});

test('a pair is written for the slot in front on the right', () => {
  const [name, usual] = [...PAIRS][0];
  assert.deepEqual(algorithmsOf('pair', name), [usual]);
  const ways = waysOf({ attempts: [], solves }, 'pair');
  for (const [pair, way] of Object.entries(ways)) {
    const [own] = algorithmsOf('pair', pair, way);
    assert.ok([0, 1, 2, 3].some((n) => f2lDone(cubies(applyMoves(turn(stateBefore(PAIRS.get(pair)), 'U', n), readAlgorithm(own))))), `${pair}: ${own}`);
  }
});
