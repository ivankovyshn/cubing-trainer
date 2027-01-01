// F2L without pauses: slow solves to a metronome, then the pause before every pair.

import { f2lFace, readF2l, turnsOf } from './analysis.js';
import { SLOT_FRONTS } from './cases.js';
import { pauseBars } from './charts.js';
import { SOLVED, hold, seen } from './cube.js';
import { choice, count, decimal, h, seconds, toggle } from './dom.js';
import { colourName, pairStickers, sideView } from './draw.js';
import { baselinePauses, isToday, pausesOf } from './history.js';
import { mean, nextPace, pauseLimit } from './stats.js';
import { mixedState } from './targets.js';

export const GOAL = 500; // ms, a pause that no longer costs anything
const PATIENCE = 30000; // ms the metronome goes on when nobody starts
const SIDES = [['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R']]; // the two colours of the pair in each slot

export function f2lMode(store, metronome, { redraw }) {
  const settings = () => store.settings.f2l;
  const change = (changes) => {
    store.set({ f2l: { ...settings(), ...changes } });
    redraw();
  };
  const paceNow = () => (settings().metronome ? settings().pace : null);
  let stood = false; // the sound for this pause has been made

  return {
    id: 'f2l',
    another: 'Інший скрамбл',
    about: 'Збирай повільно, один хід на удар. Поки руки вставляють пару, очі вже шукають наступну.',
    ready: () => 'Можна збирати. Час піде з першого ходу',

    next: () => ({
      target: mixedState(),
      held: hold('U', 'F'),
      lead: 0,
      goal: (state) => state === SOLVED || (settings().only && f2lFace(state) !== undefined),
    }),

    finish(attempt) {
      const pace = paceNow();
      if (!attempt.moves) return { result: { pace } };
      const read = attempt.reached && readF2l(attempt.start, turnsOf(attempt));
      if (!read) return null;
      const limit = pauseLimit(pace);
      const missed = read.gaps.filter((gap) => gap > limit).length;
      if (pace) store.set({ f2l: { ...settings(), pace: nextPace(pace, missed) } });
      const pairs = read.pairs.map(({ number, pause, time }) => ({ number, pause, time }));
      return { result: { time: read.time, cross: read.cross, pairs, pace, limit, missed }, view: read };
    },

    // Called many times a second.
    live({ phase, state, quiet, waited }) {
      const turning = phase === 'solving' && (!state || f2lFace(state) === undefined);
      if (paceNow() && (turning || (phase === 'ready' && waited < PATIENCE))) metronome.start(paceNow());
      else metronome.stop();
      const late = turning && state && quiet > pauseLimit(paceNow());
      if (late && !stood && settings().alarm) metronome.low();
      stood = late;
    },

    shown({ record: { result }, view }) {
      if (!result.pairs) return h('p', { className: 'quiet' }, 'Паузи видно лише зі смарт-кубиком.');
      const { pairs, limit, missed, pace, cross, time } = result;
      const worst = view.pairs.toSorted((a, b) => b.pause - a.pause)[0];
      const next = pace && nextPace(pace, missed);
      const verdict = missed ? `${count(missed, 'зупинка довша', 'зупинки довші', 'зупинок довших')} за межу.` : 'Жодної зупинки, довшої за межу.';
      const change = !pace ? '' : next === pace ? ` Темп лишається ${decimal(pace)}.` : ` Далі темп ${decimal(next)}.`;
      return [
        h('div', { className: 'panel' }, h('h3', null, 'Паузи перед парами, секунди'), pauseBars(pairs, limit), h('p', { className: 'quiet' }, verdict + change), h('dl', { className: 'facts row' }, fact('хрест', seconds(cross)), fact('пари', seconds(time - cross)))),
        worst?.pause > limit && worstPause(worst, view.held),
      ];
    },

    side() {
      const today = pausesOf(store.counted('f2l').filter(isToday));
      return [
        h(
          'section',
          null,
          h('h2', null, 'Пауза перед парою'),
          h(
            'dl',
            { className: 'facts' },
            fact('Сьогодні', today.length ? `${seconds(mean(today))} с` : '—'),
            store.solves.length > 0 && fact('До тренувань', `${seconds(mean(baselinePauses(store)))} с`),
            fact('Ціль', `${seconds(GOAL)} с`),
          ),
        ),
        h(
          'section',
          null,
          toggle('Метроном', settings().metronome, (metronome) => change({ metronome })),
          settings().metronome &&
            h(
              'div',
              { className: 'stepper' },
              h('button', { type: 'button', className: 'quiet', 'aria-label': 'Повільніше', onclick: () => change({ pace: Math.max(1.5, (settings().pace * 10 - 1) / 10) }) }, '−'),
              h('output', null, h('b', null, decimal(settings().pace)), ' ходу за секунду'),
              h('button', { type: 'button', className: 'quiet', 'aria-label': 'Швидше', onclick: () => change({ pace: Math.min(6, (settings().pace * 10 + 1) / 10) }) }, '+'),
            ),
          settings().metronome && h('p', { className: 'quiet' }, 'Без зупинок темп росте сам, після трьох і більше спадає.'),
          store.settings.cube === 'smart' && toggle('Звук, коли пауза довша за межу', settings().alarm, (alarm) => change({ alarm })),
          store.settings.cube === 'smart' &&
            choice('only', 'Збирати', [['only', 'лише F2L'], ['whole', 'увесь кубик']], settings().only ? 'only' : 'whole', (value) => change({ only: value === 'only' })),
        ),
      ];
    },
  };
}

export const fact = (name, value) => h('div', null, h('dt', null, name), h('dd', null, value));

// The cube at the longest pause, with the pair that was solved next.
function worstPause({ number, slot, pause, state }, held) {
  // Turned so that the slot of the pair is in front on the right; the letters keep their meaning.
  const facing = hold('U', SLOT_FRONTS[slot]);
  const lit = pairStickers(state, slot);
  const moved = new Set(facing.places.flatMap((place, i) => (lit.has(place) ? [i] : [])));
  const turned = seen(state, facing);
  const [a, b] = SIDES[slot].map((face) => colourName(held.actual[face]));
  return h(
    'div',
    { className: 'panel' },
    h('h3', null, `Найдовша пауза: ${seconds(pause)} с перед парою ${number}`),
    h('div', { className: 'views' }, sideView(turned, held.actual, { lit: moved, label: 'Кубик спереду' }), sideView(turned, held.actual, { from: 'back', lit: moved, label: 'Кубик ззаду' })),
    h('p', { className: 'quiet' }, `Наступна пара в ту мить: ${a} і ${b}. Ліворуч вигляд спереду, праворуч ззаду.`),
  );
}
