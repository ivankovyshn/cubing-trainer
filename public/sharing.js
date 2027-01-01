// What is told about the data that all devices have in common, and how this one joins them.

import { wantsIcon } from './device.js';
import { h } from './dom.js';
import { dayOf } from './history.js';
import { SHARED } from './place.js';

const TROUBLES = {
  offline: () => 'Немає зв’язку з GitHub. Усе збережено тут і піде далі, щойно з’явиться зв’язок.',
  busy: () => 'Саме зараз записує інший пристрій. Спробую ще раз за дві хвилини.',
  limit: () => 'GitHub просить зачекати: забагато запитів за годину. Спробую пізніше.',
  key: () => (SHARED ? 'GitHub не приймає цей ключ: його скопійовано не повністю або минув його строк.' : 'Програма gh на цьому комп’ютері не ввійшла в GitHub. Виконай у терміналі gh auth login.'),
  rights: (repo) => `${SHARED ? 'Ключ' : 'Вхід у gh'} не дозволяє записувати в ${repo}.${SHARED ? ' Створи новий і вибери саме цей репозиторій.' : ''}`,
  missing: (repo) => `На GitHub не видно репозиторію ${repo}.`,
  program: () => 'На цьому комп’ютері немає програми gh, через яку йде обмін із GitHub.',
};
// Trouble that does not pass by itself.
export const isStuck = ({ trouble }) => ['key', 'rights', 'missing', 'program'].includes(trouble);

// One line above everything, as long as something has to be done. Gives its text and the name of its button.
export function noticeOf(shared) {
  if (!shared) return null;
  if (isStuck(shared)) return ['Обмін між пристроями не працює.', 'Чому'];
  if (!SHARED || shared.key) return null;
  if (wantsIcon()) return ['Додай тренер на початковий екран, щоб він відкривався як програма.', 'Показати як'];
  return ['Нові спроби лишаються тільки на цьому пристрої.', 'Зробити спільними'];
}

const time = (at) => {
  const clock = new Date(at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
  return dayOf(at) === dayOf(Date.now()) ? `о ${clock}` : `${new Date(at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })} о ${clock}`;
};
const shortName = (repo) => repo.split('/')[1];

// GitHub fills its form from the address; only the repository has to be chosen by hand.
function keyPage({ repo, device }) {
  const wanted = { name: `${shortName(repo)} ${device}`.slice(0, 40), description: 'Тренер 3×3 записує сюди спроби', target_name: repo.split('/')[0], expires_in: 366, contents: 'write' };
  return `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams(wanted)}`;
}

// `input` is made once, so that what was typed survives when the rest is drawn anew.
export const keyInput = () => h('input', { type: 'password', id: 'key', name: 'key', autocomplete: 'current-password', required: true, placeholder: 'github_pat_…' });

function joining(store, input) {
  const { shared, isBusy } = store;
  return [
    h('p', null, `Без ключа GitHub нові спроби лишаються тільки на цьому пристрої${shared.own ? `, зараз їх ${shared.own}` : ''}.`),
    h(
      'ol',
      null,
      h('li', null, h('a', { href: keyPage(shared), target: '_blank', rel: 'noopener' }, 'Відкрий сторінку ключа на GitHub'), '. Назву, строк і дозвіл там уже заповнено.'),
      h('li', null, 'У «Repository access» вибери «Only select repositories», а в списку ', h('b', null, shortName(shared.repo)), '.'),
      h('li', null, 'Натисни «Generate token», скопіюй ключ і встав його сюди:'),
    ),
    shared.trouble && h('p', { className: 'bad', role: 'alert' }, TROUBLES[shared.trouble](shared.repo)),
    h(
      'form',
      {
        className: 'key-form',
        onsubmit: (event) => {
          event.preventDefault();
          store.useKey(input.value.trim());
        },
      },
      // Lets the browser remember the key together with a name.
      h('input', { type: 'text', name: 'username', autocomplete: 'username', value: shortName(shared.repo), readOnly: true, hidden: true }),
      h('label', { htmlFor: 'key' }, 'Ключ'),
      input,
      h('button', { type: 'submit', disabled: isBusy }, isBusy ? 'Перевіряю…' : 'Додати'),
    ),
    h('p', { className: 'quiet' }, 'Той самий ключ підійде й до інших твоїх пристроїв.'),
  ];
}

export function sharingView(store, input) {
  const { shared, isBusy } = store;
  if (!shared) return [h('p', { className: 'quiet' }, 'Спроби зберігаються на цьому комп’ютері.')];
  const title = h('h3', null, 'Спільні дані');
  if (SHARED && !shared.key) {
    if (!wantsIcon()) return [title, joining(store, input)];
    return [
      title,
      h('p', null, 'Спершу додай тренер на початковий екран:'),
      h('ol', null, h('li', null, 'У Safari торкни «Поширити» (Share). У новіших версіях ця кнопка схована за «⋯».'), h('li', null, 'Вибери «На Початковий екран» (Add to Home Screen) і «Додати».'), h('li', null, 'Відкрий тренер із нової іконки й додай ключ уже там.')),
      h('p', { className: 'quiet' }, 'Так він працює на весь екран і без інтернету. До того ж Safari стирає дані сторінок, які тиждень не відкривали, а в програми з іконкою вони лишаються.'),
      h('details', { open: Boolean(input.value) }, h('summary', null, 'Додати ключ просто тут'), h('div', null, joining(store, input))),
    ];
  }
  return [
    title,
    h('p', null, `${SHARED ? 'Цей пристрій' : 'Цей комп’ютер'} обмінюється спробами й підсумками з рештою твоїх пристроїв через GitHub.`),
    shared.trouble ? h('p', { className: isStuck(shared) ? 'bad' : 'quiet', role: 'alert' }, TROUBLES[shared.trouble](shared.repo)) : shared.at && h('p', { className: 'quiet' }, `Останній обмін ${time(shared.at)}.`),
    h(
      'p',
      { className: 'row' },
      h('button', { type: 'button', className: 'quiet', disabled: isBusy, onclick: () => store.refresh(true) }, isBusy ? 'Обмінююся…' : 'Обміняти зараз'),
      SHARED && h('button', { type: 'button', className: 'quiet', onclick: () => store.dropKey() }, 'Прибрати ключ'),
    ),
  ];
}
