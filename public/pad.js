// Keys to write turns with a finger: no keyboard of a phone has them at hand.

import { h } from './dom.js';
import { readTurns } from './planning.js';

const FACES = ['R', 'U', 'F', 'L', 'D', 'B'];
const KEYS = [...FACES, ...FACES.map((face) => `${face}'`), ...FACES.map((face) => `${face}2`), 'x', 'y', 'z', 'M', 'w', "'", '2', '⌫'];
const NAMES = { w: 'Широкий хід', "'": 'Проти годинникової', 2: 'Двічі', '⌫': 'Стерти останній хід' };

// A wide turn is read as a small letter, which means something else when there is nothing but small letters.
const written = (turn) => turn.replace(/^[urfdlb]/, (face) => `${face.toUpperCase()}w`);

// The text after a key. The last four keys change the last turn, pressed once more they change it back.
export function typed(text, key) {
  const { turns: read, unknown } = readTurns(text);
  if (unknown) return key === '⌫' ? text.trimEnd().slice(0, -1) : text;
  const turns = read.map(written);
  if (/^[A-Zxyz]/.test(key)) turns.push(key);
  else if (turns.length) {
    const [, letter, wide, times] = /^(.)(w?)(.*)$/.exec(turns.pop());
    if (key === 'w') turns.push(letter + (wide || !FACES.includes(letter) ? '' : 'w') + times);
    else if (key !== '⌫') turns.push(letter + wide + (times === key ? '' : key));
  }
  return turns.map((turn) => `${turn} `).join('');
}

export function pad(input, onType) {
  const press = (key) => {
    const before = typed(input.value.slice(0, input.selectionStart), key);
    input.value = before + input.value.slice(input.selectionEnd).trimStart();
    input.setSelectionRange(before.length, before.length);
    onType();
  };
  // The caret stays in the field.
  return h('div', { className: 'pad', onpointerdown: (event) => event.preventDefault() }, KEYS.map((key) =>
    h('button', { type: 'button', className: 'quiet', 'aria-label': NAMES[key] ?? null, onclick: () => press(key) }, key)));
}
