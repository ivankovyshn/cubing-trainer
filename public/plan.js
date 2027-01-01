// Planning: a scramble, a look at the cube, and the solution written down as far as it is seen.

import { shortestCrosses } from './cross.js';
import { OPPOSITE, formatMove, formatMoves, hold, inHold } from './cube.js';
import { clock, count, decimal, h, seconds } from './dom.js';
import { colourName } from './draw.js';
import { fact } from './f2l.js';
import { isToday } from './history.js';
import { pad } from './pad.js';
import { readPlan, readTurns } from './planning.js';
import { mean } from './stats.js';
import { mixedState } from './targets.js';

const WAYS = 3; // shortest crosses to show
const FIRST = { U: 'біло', D: 'жовто', R: 'червоно', F: 'зелено', L: 'помаранчево', B: 'синьо' };
const SECOND = { U: 'біле', D: 'жовте', R: 'червоне', F: 'зелене', L: 'помаранчеве', B: 'синє' };
const capital = (text) => text.replace(/^./, (first) => first.toUpperCase());
const holdText = (name) => `${colourName(name[0])} догори, ${colourName(name[1])} до себе`;
const moves = (n) => count(n, 'хід', 'ходи', 'ходів');

export function planMode(store, { trainer, recorder, isSmart, isTouch, redraw }) {
  let begun = null; // when a regular cube was scrambled; a smart one tells itself
  let look = null; // ms until something was written
  let checked = null; // the solution that was read last

  const begunAt = () => (isSmart() ? recorder.readyAt : begun);

  function check(text, turns) {
    const before = checked === null ? null : trainer.last.record; // a slip of the pen is put right, not counted twice
    const time = before?.time ?? Math.round(performance.now() - begunAt());
    checked = text;
    trainer.record({ id: crypto.randomUUID(), replaces: before?.id, at: new Date().toISOString(), time, look, turns });
    redraw();
  }

  // One field and one button: check, check again after a change, or go on.
  function form() {
    const reading = h('p', { className: 'quiet' });
    const button = h('button', { type: 'submit' });
    const byTouch = isTouch();
    const input = h('input', { type: 'text', className: 'solution', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, inputMode: byTouch ? 'none' : '', 'aria-label': 'Твоє рішення', oninput: () => update() });
    const update = () => {
      const { turns, unknown } = readTurns(input.value);
      if (turns.length && look === null) look = Math.round(performance.now() - begunAt());
      reading.replaceChildren(
        ...(unknown ? [`Не розумію «${unknown}»`] : turns.length ? ['Читаю: ', h('b', { className: 'moves' }, turns.join(' '))] : [byTouch ? 'Клавіші w, ’ і 2 змінюють останній хід' : 'Пиши звичайними ходами: R, U2, F’, також x, y, z, r і M. Розкладка клавіатури не має значення']),
      );
      reading.classList.toggle('bad', Boolean(unknown));
      const done = checked !== null && input.value === checked;
      button.textContent = done ? 'Наступний скрамбл' : checked === null ? 'Перевірити' : 'Перевірити ще раз';
      button.disabled = !done && (Boolean(unknown) || !turns.length);
    };
    const onsubmit = (event) => {
      event.preventDefault();
      if (checked !== null && input.value === checked) return trainer.renew();
      check(input.value, readTurns(input.value).turns);
      update();
      if (byTouch) input.blur(); // the keys make room for the result until the field is touched again
    };
    update();
    setTimeout(() => input.focus());
    return h('form', { className: 'plan', onsubmit }, h('p', null, input, button), reading, byTouch && pad(input, update));
  }

  return {
    id: 'plan',
    begunAt,

    next() {
      begun = look = checked = null;
      trainer.last = null; // that was about another scramble
      return { target: mixedState(), held: hold('U', 'F'), lead: 0, goal: () => false };
    },

    // A regular cube cannot tell that it is scrambled, the person does.
    begin() {
      begun = performance.now();
      redraw();
    },
    phase(now) {
      if (now === 'offline') return now;
      if (checked !== null) return 'checked';
      if (isSmart()) return now === 'ready' || now === 'solving' ? 'planning' : now;
      return begun === null ? now : 'planning';
    },
    hint(phase) {
      if (phase === 'scramble' && !isSmart()) return `Зроби скрамбл на зібраному кубику й натисни ${isTouch() ? '«Скрамбл готовий»' : 'пробіл'}: піде час`;
      if (phase === 'planning') return `Запиши рішення так далеко, як бачиш${isTouch() ? '' : ', і натисни Enter'}`;
      return phase === 'checked' ? '' : null;
    },
    stage: (phase) => (phase === 'planning' || phase === 'checked' ? 'writing' : phase),
    before(task, phase) {
      if (phase === 'planning' || phase === 'checked') return form();
      return phase === 'scramble' && !isSmart() ? h('button', { type: 'button', onclick: () => this.begin() }, 'Скрамбл готовий') : null;
    },
    buttons: (phase) => phase !== 'checked' && h('button', { type: 'button', className: 'quiet', onclick: () => trainer.renew() }, 'Інший скрамбл'),

    finish({ turns }, { target, scramble }) {
      const plan = readPlan(target, turns, store.settings.hold);
      const written = 'xyz'.includes(turns[0][0]);
      if (plan.cross !== null && !written && plan.hold !== store.settings.hold) store.set({ hold: plan.hold });
      const held = plan.hold[0] === OPPOSITE[plan.face] ? hold(...plan.hold) : hold(OPPOSITE[plan.face]);
      const ways = shortestCrosses(inHold(target, held), WAYS).map(formatMoves);
      return { result: { ...plan, scramble }, view: { ways, held } };
    },

    shown({ record: { result, time, look: first }, view }) {
      const { cross, best, other, face, pairs, missing, wrong, broken, turns } = result;
      const extra = cross - best;
      const edge = ({ colours: [a, b], flipped }) => `${face === a ? FIRST[a] + '-' + SECOND[b] : FIRST[b] + '-' + SECOND[a]}${flipped ? ' (перевернуте)' : ''}`;
      const lacking = missing && formatMove(missing);
      const verdict =
        cross !== null
          ? [h('h3', { className: 'good' }, `✓ ${capital(colourName(face))} хрест за ${moves(cross)}`), h('p', null, extra ? `Найкоротший ${moves(best)}, зайвих ${extra}.` : 'Коротшого немає.')]
          : !wrong.length
            ? [h('h3', { className: 'bad' }, `Майже: бракує ${lacking}`), h('p', null, `Усі чотири ребра хреста стоять правильно одне щодо одного. Найкоротший хрест ${moves(best)}.`)]
            : [h('h3', { className: 'bad' }, `✗ ${capital(colourName(face))} хрест: ${4 - wrong.length} з 4 ребер`), h('p', null, `Не на місці: ${wrong.map(edge).join(', ')}.${lacking && wrong.length === 1 ? ` Решті бракує ${lacking}.` : ''} Найкоротший хрест ${moves(best)}.`)];
      const names = pairs.map(([a, b]) => `${FIRST[a]}-${SECOND[b].replace(/е$/, 'а').replace(/є$/, 'я')}`);
      return h(
        'div',
        { className: 'panel' },
        verdict,
        broken && h('p', null, 'Хрест складався, але після останніх ходів знову розібраний.'),
        pairs.length > 0 && h('p', { className: 'good' }, `✓ ${pairs.length > 1 ? 'Пари' : 'Пара'}: ${names.join(', ')}. Усього ${moves(turns)}`),
        other < best - 1 && h('p', null, `${capital(colourName(OPPOSITE[face]))} хрест тут був би коротший: ${moves(other)}.`),
        h('div', null, h('p', { className: 'quiet' }, `Найкоротші хрести, ${holdText(OPPOSITE[face] + view.held.actual.F)}:`), h('div', { className: 'ways' }, view.ways.map((way) => h('p', null, way)))),
        h('dl', { className: 'facts row' }, fact('перший хід записано на', `${seconds(first)} с`), fact('усього', `${clock(time)} с`)),
        h('p', { className: 'quiet' }, `Рахую, що перед першим ходом кубик стояв так: ${holdText(result.hold)}.`),
      );
    },

    side() {
      const today = store.counted('plan').filter(isToday);
      const numbers = (list) => {
        const done = list.filter(({ result }) => result.cross !== null);
        return [
          fact('Хрест склався', `${done.length} з ${list.length}`),
          fact('Зайвих ходів', done.length ? decimal(mean(done.map(({ result }) => result.cross - result.best))) : '—'),
          fact('Перша пара', `${list.filter(({ result }) => result.pairs.length).length} з ${list.length}`),
          fact('Час', `${seconds(mean(list.map(({ time }) => time)))} с`),
        ];
      };
      const earlier = store.counted('plan').filter((one) => !isToday(one));
      return [
        h('p', { className: 'about' }, 'Дивишся на скрамбл і пишеш рішення, не крутячи кубик: хрест, а якщо бачиш, то й першу пару.'),
        today.length > 0 && h('section', null, h('h2', null, 'Сьогодні'), h('dl', { className: 'facts' }, numbers(today))),
        earlier.length > 0 && h('section', null, h('h2', null, 'Раніше'), h('dl', { className: 'facts' }, numbers(earlier))),
      ];
    },
  };
}
