// Trainers for single cases, Winter Variation and 2GLL. First the cases are chosen by their pictures, then there
// is only a scramble and the clock. Which case it was, how to know it and what to do is shown afterwards.

import { readDrill, topDone, turnsOf } from './analysis.js';
import { TWO_GLL, WV, WV_BASIC } from './algs.js';
import { f2lDone, stateBefore, winterPose } from './cases.js';
import { SOLVED, cubies, inHold, mirror, mirrorAlgorithm, outOfHold, readAlgorithm } from './cube.js';
import { choice, clock, count, h, openDialog, seconds } from './dom.js';
import { YELLOW_UP, pairStickers, sideView, swatch, topView } from './draw.js';
import { fact } from './f2l.js';
import { isToday } from './history.js';
import { crossChoice, pickHold } from './lsll.js';
import { cornerFacts, edgeFacts, looksOf, poseOf } from './recognition.js';
import { caseTime, drillCases, mean } from './stats.js';
import { drillState, fitted, shuffled } from './targets.js';

const AWAY = 20000; // ms; nobody thinks that long, so the time says nothing
const GIVEN_UP = 2000; // ms of rest with both layers whole and the case not done

const flat = (state) => f2lDone(cubies(state)) && topDone(cubies(state));
const solved = (state) => state === SOLVED;

// The pair goes in on the right, or on the left: then everything is as in a mirror.
const SIDES = { right: 'справа', left: 'зліва' };
const winterCases = WV.flatMap((algorithms, i) => {
  const key = `WV${i + 1}`;
  const right = { key, name: key, side: 'right', group: i < WV_BASIC ? 'Базові' : 'Решта', algorithms, pose: winterPose(stateBefore(algorithms[0])) };
  return [right, { ...right, name: `${key} ${SIDES.left}`, side: 'left', algorithms: algorithms.map(mirrorAlgorithm), pose: mirror(right.pose) }];
});
function winterPicture({ name, side, pose }) {
  const left = side === 'left';
  const lit = pairStickers(pose, left ? 1 : 0);
  return sideView(pose, YELLOW_UP, { from: left ? 'left' : 'front', blank: (i) => !lit.has(i) && pose[i] !== 'U' && i % 9 !== 4, label: name });
}

// Two stickers next to what they are to one another, in the picture and in words.
const factRows = (state, facts) =>
  h('ul', { className: 'signs' }, facts.map(({ text, places, same }) =>
    h('li', null, h('span', { className: 'swatches' }, places.map((i) => swatch(YELLOW_UP[state[i]]))), h('span', null, `${text}: `, h('b', { className: same ? 'same' : 'opposite' }, same ? 'однакові' : 'опозит')))));
const signs = (title, state, facts, label) =>
  h('figure', { className: 'look' }, h('figcaption', null, title), sideView(state, YELLOW_UP, { lit: new Set(facts.flatMap(({ places }) => places)), links: facts, label }), factRows(state, facts));

// `key` names a case whichever side it is done on, `name` tells the side as well: each side has its own times.
const KINDS = {
  wv: {
    title: 'Winter Variation',
    about: 'Пару вже складено, ребра вгорі орієнтовані. Встав пару так, щоб верх одразу став одного кольору.',
    done: flat,
    failed: 'Верх не став одного кольору',
    cases: winterCases,
    usual: ({ group }) => group === 'Базові',
    picture: winterPicture,
    group(name, [{ side }]) {
      const [near, far] = side === 'left' ? ['L', 'R'] : ['R', 'L'];
      return h('p', null, name === 'Базові' ? `Лише ${near} і U, до дев’яти ходів.` : `Довші, або з ходами F, ${far} і D.`);
    },
    looks: (one) => h('figure', { className: 'look' }, winterPicture(one)),
  },
  '2gll': {
    title: '2GLL',
    about: 'Ребра вгорі орієнтовані, кути стоять по порядку. Один алгоритм до зібраного кубика.',
    done: solved,
    failed: 'Кубик не зібрано',
    cases: TWO_GLL.map(([name, colour, ...algorithms]) => {
      const group = name.replace(/U?\d+$/, '');
      return { key: name, name, colour, algorithms, group, pose: looksOf(group, algorithms[0])[0] };
    }),
    usual: ({ colour }) => colour === 'blue',
    picture: ({ name, pose }) => topView(pose, YELLOW_UP, { label: name }),
    how: [
      'Постав верх так, як написано біля групи.',
      'Дві ознаки кутів підтвердять, що це 2GLL: суцільна лінія означає однакові кольори, пунктир опозит.',
      'Далі дивись лише на правий передній кут і два ребра біля нього. Кожне ребро або однакове з наліпкою кута, або опозит до неї, і це вже називає випадок.',
    ],
    group(name, cases) {
      const [state] = looksOf(name, cases[0].algorithms[0]);
      return [h('p', null, `${poseOf(name)}.`), signs(null, state, cornerFacts(name, state), `Кути групи ${name}`)];
    },
    looks({ name, group, algorithms: [main] }, withCorners) {
      const [first, second] = looksOf(group, main);
      return [
        withCorners && signs('Кути: чи це 2GLL', first, cornerFacts(group, first), `${name}, кути`),
        signs('Ребра: який саме випадок', first, edgeFacts(group, first), `${name}, ребра`),
        second && signs('Він же після U2', second, edgeFacts(group, second), `${name} з іншого боку`),
      ];
    },
  },
};
const COLOURS = [['blue', 'сині'], ['green', 'зелені'], ['orange', 'помаранчеві'], ['grey', 'сірі'], ['', 'без кольору']];

export function drill(kind, store, { trainer, recorder, watch, isSmart, redraw }) {
  const { title, about, done, failed, cases, usual, picture, how, group, looks } = KINDS[kind];
  const byName = new Map(cases.map((one) => [one.name, one]));
  const sided = cases.some(({ side }) => side);
  const left = () => sided && store.settings.side === 'left';
  const heading = () => (sided ? `${kind.toUpperCase()} ${SIDES[store.settings.side]}` : title);
  const here = () => cases.filter(({ side }) => !side || side === store.settings.side);
  // The keys of the chosen cases. The left has a choice of its own, at first the same as on the right.
  const setting = () => (left() ? `${kind}Left` : kind);
  const taken = () => new Set(store.settings[setting()] ?? store.settings[kind] ?? cases.filter(usual).map(({ key }) => key));
  const choose = (keys) => store.set({ [setting()]: here().map(({ key }) => key).filter((key) => keys.has(key)) });
  function chosen() {
    const keys = taken();
    return here().filter(({ key }) => keys.has(key)).map(({ name }) => name);
  }
  const button = (text, onclick) => h('button', { type: 'button', className: 'quiet', onclick }, text);
  const written = (one) => h('div', { className: 'algorithms' }, one.algorithms.map((text) => h('p', null, fitted(one.pose, text, done))));

  let round = null; // cases left when each comes once, null when they come at random
  let current = null; // the case on the cube, until it is done

  // Everything about one case.
  function openCase(name) {
    const one = byName.get(name);
    const known = drillCases(store.counted(kind)).get(name);
    const twin = cases.find((other) => other.key === one.key && other !== one);
    const dialog = openDialog(
      twin ? `${one.key} ${SIDES[one.side]}` : name,
      h('div', { className: 'looks' }, looks(one, true)),
      written(one),
      known && h('dl', { className: 'facts row' }, fact('спроб', known.tries), known.failed > 0 && fact('не вийшло', known.failed), known.now !== null && fact('зараз', `${seconds(known.now)} с`), known.times.length > 5 && fact('спочатку', `${seconds(known.first)} с`)),
      twin && h('p', null, button(`Показати ${SIDES[twin.side]}`, () => (dialog.close(), openCase(twin.name)))),
    );
  }
  const nameButton = (name, text = name) => h('button', { type: 'button', className: 'name', title: 'Показати картку випадку', onclick: () => openCase(name) }, text);

  // The first screen: click a picture to take a case or leave it out, click a name to read about it.
  function page() {
    const list = here();
    const picked = taken();
    const known = drillCases(store.counted(kind));
    const tiles = new Map();
    const heads = [];
    const total = h('b');
    const begin = [['train', 'Тренувати навмання'], ['once', 'Пройти по разу']].map(([step, text], i) =>
      h('button', { type: 'button', className: i ? 'quiet' : '', onclick: () => (location.hash = `${kind}/${step}`) }, text));
    const show = () => {
      tiles.forEach((tile, key) => tile.setAttribute('aria-pressed', String(picked.has(key))));
      heads.forEach(({ head, cases: own }) => (head.textContent = `вибрано ${own.filter(({ key }) => picked.has(key)).length} з ${own.length}`));
      total.textContent = `Вибрано ${picked.size} з ${list.length}`;
      begin.forEach((button) => (button.disabled = !picked.size));
    };
    const change = (some, on) => {
      some.forEach(({ key }) => picked[on ? 'add' : 'delete'](key));
      choose(picked);
      show();
    };
    // All of them, or none when all are taken already.
    const flip = (some) => change(some, !some.every(({ key }) => picked.has(key)));

    const tile = (one) => {
      const button = h('button', { type: 'button', 'aria-label': one.name, onclick: () => change([one], !picked.has(one.key)) }, picture(one));
      tiles.set(one.key, button);
      const now = known.get(one.name)?.now ?? null;
      return h('div', { className: 'tile' }, button, h('p', null, one.colour && h('i', { className: `mark ${one.colour}`, title: 'Колір комірки у твоєму файлі' }), nameButton(one.name, one.key)), h('small', { title: 'Середнє з останніх п’яти' }, now === null ? '' : seconds(now)));
    };
    const section = ([name, own]) => {
      const head = h('small');
      heads.push({ head, cases: own });
      return h(
        'section',
        { className: 'group' },
        h('div', null, h('button', { type: 'button', className: 'group-name', title: 'Вибрати всю групу або зняти', onclick: () => flip(own) }, name, head), group(name, own)),
        h('div', { className: 'tiles' }, own.map(tile)),
      );
    };
    const content = [
      h('h1', null, title),
      h('p', { className: 'about' }, about),
      sided && h('div', { className: 'start' }, choice('side', 'Випадки', Object.entries(SIDES), store.settings.side, (side) => (store.set({ side }), redraw()))),
      h('div', { className: 'start' }, h('div', { className: 'begin' }, begin, total), button('Усі або жодного', () => flip(list)), crossChoice(store, () => {})),
      kind === '2gll' && h('p', { className: 'presets' }, 'Лише за кольором у твоєму файлі:', COLOURS.map(([colour, text]) =>
        h('button', { type: 'button', className: 'quiet', onclick: () => (picked.clear(), change(list.filter((one) => one.colour === colour), true)) }, colour && h('i', { className: `mark ${colour}` }), text))),
      how && h('details', { className: 'how', open: true }, h('summary', null, 'Як упізнавати'), h('ol', null, how.map((text) => h('li', null, text)))),
      [...Map.groupBy(list, (one) => one.group)].map(section),
    ];
    show();
    return content;
  }

  // The case is not known: show it. That counts as a try that did not work out.
  function reveal() {
    if (recorder.phase === 'solving') return recorder.giveUp();
    recorder.unload();
    watch.reset();
    trainer.finish({ id: crypto.randomUUID(), at: new Date().toISOString(), time: null, reached: false });
  }

  const mode = {
    id: kind,
    fromLook: true, // the clock of a smart cube starts when the scramble is done
    ready: () => 'Впізнавай і виконуй: час уже йде',
    none: () => (round ? 'Усі вибрані випадки пройдено' : 'Вибери хоча б один випадок'),
    waiting: 'Виконай алгоритм, тоді з’явиться наступний скрамбл',
    head: () => [h('a', { href: `#${kind}` }, '← Вибір випадків'), h('span', null, round ? `${heading()}: лишилося ${round.length + (current ? 1 : 0)}` : `${heading()}: ${count(chosen().length, 'випадок', 'випадки', 'випадків')}`)],

    next() {
      if (round && current) round.push(current); // skipped, so it comes again later
      current = round ? (round.shift() ?? null) : (chosen()[Math.floor(Math.random() * chosen().length)] ?? null);
      if (!current) return null;
      const held = pickHold(store.settings.cross);
      const state = drillState({ kind, algorithm: byName.get(current).algorithms[0], endSolved: !isSmart() });
      return { name: current, held, lead: 1, target: outOfHold(state, held), goal: (actual) => done(inHold(actual, held)) };
    },

    finish(attempt, { name, held }) {
      current = null;
      const read = attempt.moves && readDrill(attempt.start, turnsOf(attempt), held, attempt.inspection, byName.get(name).algorithms.map(readAlgorithm));
      const recognition = read && read.recognition > AWAY ? null : read?.recognition;
      return {
        result: { ...read, name, ok: attempt.reached && (!read || read.looks === 1), ...(read && { recognition }) },
        until: (state) => done(inHold(state, held)),
      };
    },

    // Both layers are whole again, the hands rest and the case is not done: it did not work out.
    live({ phase, state, quiet, attempt }, { held }) {
      return (
        phase === 'solving' && Boolean(state) && quiet > GIVEN_UP &&
        attempt.moves.some(({ move }) => move[0] !== held.actual.U) && f2lDone(cubies(inHold(state, held)))
      );
    },

    buttons(phase) {
      if (!trainer.task) return round ? button('Пройти ще раз', () => start('once')) : null;
      if (trainer.until) return button('Далі', () => trainer.proceed());
      const unknown = button('Не знаю, покажи', reveal);
      const another = button('Інший випадок', () => trainer.renew());
      if (isSmart()) return phase === 'ready' || phase === 'solving' ? unknown : another;
      return phase === 'solving' ? null : [phase === 'scramble' && unknown, another];
    },

    shown({ record }) {
      const { name, ok, recognition, execution, looks: steps } = record.result;
      const one = byName.get(name);
      const time = caseTime(record);
      const why = ok || record.time === null ? '' : steps === 2 ? 'У два етапи замість одного.' : record.reached ? '' : `${failed}.`;
      const inSet = chosen().includes(name);
      function leaveOut() {
        const keys = taken();
        keys.delete(one.key);
        choose(keys);
        redraw();
      }
      return h(
        'div',
        { className: 'panel case' },
        h('header', null, h('h3', { className: ok ? 'good' : 'bad' }, ok ? `✓ ${name}` : `✗ ${name}`), ok && time !== null && h('b', null, `${clock(time)} с`), why && h('span', null, why),
          inSet && button('Прибрати з набору', leaveOut)),
        execution !== undefined && h('dl', { className: 'facts row' }, recognition !== null && fact('впізнавання', seconds(recognition)), fact('виконання', seconds(execution))),
        written(one),
        h('div', { className: 'looks' }, looks(one, false)),
      );
    },

    // The times of today, case by case, the slowest first.
    side() {
      const today = store.attempts.filter((one) => one.mode === kind && isToday(one));
      const good = today.filter(({ excluded }) => !excluded).length;
      const last = today.at(-1);
      const averageOf = (list) => mean(list.filter(({ excluded, result }) => !excluded && result.ok).map(caseTime).filter((time) => time !== null));
      const rows = [...Map.groupBy(today, ({ result }) => result.name)].map(([name, list]) => ({ name, list, average: averageOf(list) }));
      const time = (record) => {
        const { id, excluded, result } = record;
        return h('button', { type: 'button', className: `try${excluded ? ' excluded' : ''}${record === last ? ' last' : ''}`, title: excluded ? 'Рахувати' : 'Не рахувати', onclick: () => (store.exclude(id, !excluded), redraw()) }, result.ok ? clock(caseTime(record) ?? record.time) : '✗');
      };
      return h(
        'section',
        null,
        h('h2', null, today.length ? `Сьогодні: ${count(good, 'спроба', 'спроби', 'спроб')}` : 'Сьогодні ще не було спроб'),
        today.length > 0 && h('ul', { className: 'tries' }, rows.toSorted((a, b) => (b.average ?? Infinity) - (a.average ?? Infinity)).map(({ name, list, average }) =>
          h('li', null, nameButton(name), h('b', null, average === null ? '—' : seconds(average)), h('p', null, list.map(time))))),
        today.length > 0 && h('p', { className: 'quiet' }, 'Поруч із назвою середнє за сьогодні. Натисни на час, щоб його не рахувати.'),
      );
    },
  };

  // Starts a training: at random until one has had enough, or every chosen case once.
  function start(step) {
    const names = chosen();
    round = step === 'once' ? shuffled(names.length).map((i) => names[i]) : null;
    current = null;
    trainer.use(mode);
  }
  return { page, start };
}
