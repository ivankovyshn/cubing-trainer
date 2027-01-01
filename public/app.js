import './older.js';
import { openBox } from './box.js';
import { FACES, formatMove, formatMoves, hold, renameMoves, seen } from './cube.js';
import { daysView, planLine, planTiles } from './days.js';
import { isApple, isTouch } from './device.js';
import { choice, clock, h, openDialog } from './dom.js';
import { colourName, sideView } from './draw.js';
import { drill } from './drill.js';
import { f2lMode } from './f2l.js';
import { linkTimer } from './gan-timer.js';
import { BrowserHome, ServerHome } from './home.js';
import { icon } from './icons.js';
import { KINDS } from './kinds.js';
import { lsllMode } from './lsll.js';
import { Metronome } from './metronome.js';
import { keepCopy } from './offline.js';
import { SHARED } from './place.js';
import { planMode } from './plan.js';
import { progressView } from './progress.js';
import { Recorder } from './recorder.js';
import { keyInput, noticeOf, sharingView } from './sharing.js';
import { solveMode } from './solves.js';
import { Stopwatch } from './stopwatch.js';
import { Store } from './store.js';
import { timeByTouch } from './touch.js';
import { Trainer, makeRouter } from './trainer.js';

const TABS = [['timer', 'Таймер'], ['plan', 'Прорахунок'], ['f2l', 'F2L без пауз'], ['lsll', 'LSLL'], ['oll', 'OLL'], ['pll', 'PLL'], ['wv', 'WV'], ['2gll', '2GLL'], ['progress', 'Прогрес'], ['days', 'Підсумки']];
const DRILLS = ['f2l', 'lsll', 'oll', 'pll', 'wv', '2gll']; // on a phone they share one tab
const LAST_DRILL = 'trainer.drill'; // the one that tab opens
const FIRST_LOOK = 8000; // ms to wait for the solves on a device that has none yet
const $ = (id) => document.getElementById(id);

const TROUBLE = SHARED
  ? ['Браузер не зберіг останню спробу. Перевір, чи є на пристрої вільне місце.', 'Браузер не дає сторінці зберігати дані. Відкрий її не в приватній вкладці.']
  : ['Спроби поки що чекають у браузері: програма в терміналі не відповідає. Запусти її ще раз, і вони збережуться.', 'Програма в терміналі не відповідає. Запусти її ще раз і онови сторінку.'];
function trouble(isThere, text = TROUBLE[0]) {
  $('trouble').hidden = !isThere;
  $('trouble').textContent = text;
}
let hasBegun = false;
const home = SHARED ? new BrowserHome(openBox('cubing-trainer'), SHARED, { onTrouble: trouble }) : new ServerHome(trouble);
const store = await Store.open(home, {
  defaults: { cube: navigator.bluetooth ? 'smart' : 'plain' },
  onChange: () => hasBegun && draw(),
}).catch((error) => {
  trouble(true, TROUBLE[1]);
  throw error;
});

let link = null;
let device = null; // remembered so that reconnecting needs no device list
let details = {}; // what the cube says about itself
let timer = null; // the GAN timer
let lastEvent = 0;
let lastTurn = 0;
let readySince = 0;

const isSmart = () => store.settings.cube === 'smart';
const metronome = new Metronome();
const recorder = new Recorder({ onFinish: (attempt) => trainer.finish(attempt) });
const trainer = new Trainer({ recorder, route: makeRouter(), isSmart, onRecord: (record) => store.add(record), onChange: () => draw() });
const watch = new Stopwatch({
  onChange: () => draw(),
  onStop: (time) => trainer.finish({ id: crypto.randomUUID(), at: new Date().toISOString(), time, reached: true }),
});

const hands = { trainer, recorder, watch, isSmart, isTouch, renew: () => trainer.renew(), redraw: () => draw() };
const modes = { timer: solveMode(store, hands), plan: planMode(store, hands), f2l: f2lMode(store, metronome, hands), lsll: lsllMode(store, hands) };
const drills = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, drill(kind, store, hands)]));
const pages = { progress: progressView, days: daysView, ...Object.fromEntries(Object.entries(drills).map(([kind, { page }]) => [kind, page])) };

// A tab is a page to read or a mode to train in; single cases are both, one after the other: #2gll, then #2gll/train.
function place() {
  const [tab, step] = location.hash.slice(1).split('/');
  return TABS.some(([id]) => id === tab) ? { tab, step } : { tab: 'timer' };
}

function phase() {
  const { mode, scramble } = trainer;
  let now;
  if (isSmart()) now = recorder.phase;
  else if (watch.phase === 'running') now = 'solving';
  else if (watch.phase !== 'idle') now = 'ready';
  else now = scramble ? 'scramble' : 'idle';
  return mode?.phase?.(now) ?? now;
}

// Connecting

function say(text, detail) {
  $('message').replaceChildren(text, detail ? h('small', null, detail) : '');
}

function askAddress() {
  const form = $('address');
  say('');
  form.hidden = false;
  $('address-input').focus();
  return new Promise((resolve) => {
    const close = (value) => {
      form.hidden = true;
      resolve(value);
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      close($('address-input').value);
    };
    $('address-cancel').onclick = () => close(null);
  });
}

// Large, and of no use without Bluetooth.
const loadLink = () => import('./link.js');
const reasonOf = (error) => error?.message ?? String(error); // not every browser throws an Error
const cancelled = (error) => error?.name === 'NotFoundError' && /cancel/i.test(reasonOf(error));

async function connect() {
  const button = $('connect-button');
  button.disabled = true;
  say('З’єднуюся. Покрути грань, якщо це триває довше кількох секунд.');
  try {
    const { linkCube } = await loadLink();
    link = await linkCube(recorder, {
      device,
      savedAddress: async ({ name }) => localStorage.getItem(`address:${name}`),
      askAddress,
      onChange: () => {
        lastEvent = lastTurn = performance.now();
        trainer.turned();
        draw();
      },
      onInfo: ({ type, ...info }) => {
        if (type === 'battery') details.battery = info.battery;
        draw();
      },
      onLog: (text) => store.note(text),
      onLost: (interrupted) => {
        store.note('disconnected');
        link = null;
        say(`${interrupted ? 'Кубик від’єднався посеред спроби, її не записано.' : 'Кубик від’єднався або заснув.'} Крутни його й підключи знову.`);
        trainer.turned();
        draw();
      },
    });
    device = link.device;
    if (link.address) localStorage.setItem(`address:${link.name}`, link.address);
    store.note(`connected, ${link.protocol}`);
    say('');
    keepAwake();
  } catch (error) {
    store.note(`failed: ${reasonOf(error)}`);
    link = null;
    device = null;
    if (cancelled(error)) say('');
    else say('Не вийшло з’єднатися. Крутни грань, щоб кубик прокинувся, і спробуй ще раз.', reasonOf(error));
  } finally {
    button.disabled = false;
    draw();
  }
}

let timerNote = '';
async function connectTimer() {
  try {
    timerNote = 'З’єднуюся…';
    draw();
    timer = await linkTimer({
      onEvent: (event) => !isSmart() && trainer.scramble && !trainer.mode.begin && watch.follow(event),
      onLost: () => {
        timer = null;
        timerNote = 'Таймер від’єднався';
        watch.reset();
        draw();
      },
    });
    timerNote = '';
    keepAwake();
  } catch (error) {
    timer = null;
    timerNote = cancelled(error) ? '' : 'Не вийшло. Увімкни таймер і спробуй ще раз';
  }
  draw();
}

// Nobody touches the keyboard while training, so the screen must not fall asleep.
async function keepAwake() {
  if (document.visibilityState === 'visible') await navigator.wakeLock?.request('screen').catch(() => {});
}

// Drawing

const drawn = new WeakMap();
// Fills an element anew only when something it depends on has changed.
function fill(element, keys, make) {
  const before = drawn.get(element);
  if (before?.length === keys.length && before.every((key, i) => key === keys[i])) return;
  drawn.set(element, keys);
  const controls = () => [...element.querySelectorAll('button, input, a')];
  const focused = controls().indexOf(document.activeElement);
  element.replaceChildren(...[make()].flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  if (focused >= 0) controls()[focused]?.focus();
}

function pickCube(cube) {
  store.set({ cube });
  show();
}

// The cube and the timer stand at the top of the page; on a phone, in the dialog about the device.
function drawDevice() {
  const name = isSmart() ? link?.name.trim() : timer?.name;
  const controls = (group) => [
    choice(group, 'Кубик', [['smart', 'смарт'], ['plain', 'звичайний']], store.settings.cube, pickCube),
    isSmart()
      ? h('span', null, name ? `${name}${details.battery === undefined ? '' : ` · ${details.battery} %`}` : 'не підключено')
      : name
        ? h('span', null, name)
        : [timerNote && h('span', null, timerNote), h('button', { type: 'button', className: 'quiet', onclick: connectTimer, hidden: !navigator.bluetooth }, 'Підключити GAN-таймер')],
  ];
  const keys = [isSmart(), name, details.battery, timerNote];
  fill($('device'), keys, () => controls('cube'));
  if (about) fill(about.controls, keys, () => controls('cube-here'));
}

let about = null; // the parts of the dialog about the device while it is open
function openAbout() {
  const input = keyInput();
  about = { controls: h('div', { className: 'row' }), sharing: h('div', { className: 'sharing' }), input };
  openDialog('Цей пристрій', about.controls, about.sharing).addEventListener('close', () => (about = null));
  draw();
}

function drawSharing() {
  const { shared, isBusy } = store;
  const [text, button] = noticeOf(shared) ?? [];
  $('notice').hidden = !text;
  fill($('notice'), [text], () => text && [text, ' ', h('button', { type: 'button', className: 'quiet', onclick: openAbout }, button)]);
  if (about) fill(about.sharing, [shared?.key, shared?.trouble, shared?.at, shared?.own, isBusy], () => sharingView(store, about.input));
}

// With a smart cube the clock of some modes starts at the first look, when the scramble is done.
const fromLook = () => isSmart() && Boolean(trainer.mode?.fromLook);
const isRunning = (now) => now === 'solving' || now === 'planning' || (now === 'ready' && fromLook());

function hint(now) {
  const { mode, task } = trainer;
  const own = mode.hint?.(now) ?? null;
  if (own !== null) return own;
  if (!task) return mode.none();
  if (!isSmart()) {
    if (now === 'scramble') {
      if (timer) return 'Зроби скрамбл на зібраному кубику й поклади руки на таймер';
      return isTouch() ? 'Зроби скрамбл, тоді притримай екран і відпусти, щоб почати' : 'Зроби скрамбл на зібраному кубику. Далі тримай пробіл і відпусти, щоб почати';
    }
    if (now === 'ready') return watch.phase === 'set' ? 'Відпускай' : 'Тримай';
    return now === 'solving' ? (timer ? '' : isTouch() ? 'Торкнися екрана, щоб зупинити час' : 'Будь-яка клавіша зупинить час') : 'Рахую скрамбл…';
  }
  if (now === 'scramble' && recorder.undo.length) return ['Не той хід. Поверни: ', h('b', null, formatMoves(renameMoves(recorder.undo, task.held.shown)))];
  if (now === 'idle') return trainer.until ? mode.waiting : 'Скрамбл з’явиться, щойно кубик зупиниться';
  return now === 'ready' ? mode.ready(task) : '';
}

function drawTime(now) {
  const { mode, last } = trainer;
  let text = clock(0);
  if (isRunning(now)) {
    const since = mode.begunAt?.() ?? (!isSmart() ? watch.begunAt : fromLook() ? recorder.readyAt : recorder.attempt.begunAt);
    text = clock(Math.max(0, performance.now() - since)).slice(0, -1);
  } else if (now !== 'ready' && last) {
    const { time, inspection = 0, result } = last.record;
    if (mode.id === 'solve' && !result.ok) text = 'DNF';
    else text = time === null ? '—' : clock(time + (mode.fromLook ? inspection : 0));
  }
  $('time').textContent = text;
}

function drawResult() {
  const { last, mode } = trainer;
  fill($('result'), [last, store.version], () => {
    if (!last) return [];
    const { record } = last;
    const excluded = store.attempts.find(({ id }) => id === record.id)?.excluded;
    const failed = () => {
      const again = { ...record, id: crypto.randomUUID(), replaces: record.id, result: { ...record.result, ok: false } };
      trainer.last = { ...last, record: again };
      store.add(again);
      draw();
    };
    return [
      ...[mode.shown(last)].flat(),
      h(
        'p',
        { className: 'after' },
        record.cube === 'plain' && record.result.ok && !excluded && h('button', { type: 'button', className: 'quiet', onclick: failed }, 'Не вийшло'),
        h('button', { type: 'button', className: 'quiet', onclick: () => (store.exclude(record.id, !excluded), draw()) }, excluded ? 'Рахувати цю спробу' : 'Не рахувати цю спробу'),
      ),
    ];
  });
}

function buttons(now) {
  const { mode, task } = trainer;
  if (mode.buttons) return mode.buttons(now);
  const button = (text, onclick) => h('button', { type: 'button', className: 'quiet', onclick }, text);
  if (!task) return null;
  if (now !== 'solving') return button(mode.another ?? 'Інший скрамбл', () => trainer.renew());
  if (!isSmart()) return null;
  // A timed solve that is given up has failed, other attempts are just dropped.
  return mode.id === 'solve' ? button('Не вийшло', () => recorder.giveUp()) : button('Скасувати спробу', () => trainer.renew());
}

function drawWork(now) {
  const { task, mode, scramble, until } = trainer;
  $('hold').textContent = task && !until ? `${colourName(task.held.actual.U).replace(/^./, (first) => first.toUpperCase())} догори, ${colourName(task.held.actual.F)} до себе` : '';
  fill($('scramble'), [scramble], () => (scramble ?? []).map((move) => h('span', null, formatMove(move))));
  if (isSmart()) [...$('scramble').children].forEach((move, i) => (move.className = now === 'scramble' ? (recorder.progress[i] ?? '') : 'done'));
  $('hint').replaceChildren(...[hint(now)].flat());
  fill($('before'), [task, mode.stage?.(now)], () => (task && mode.before?.(task, now)) ?? []);
  fill($('buttons'), [mode, now, task, until], () => buttons(now) ?? []);
  drawTime(now);
  drawResult();
  fill($('below'), [mode, store.version], () => mode.below?.() ?? []);
}

// On a wide screen every mode has a tab of its own. On a phone the drills are behind one, and then side by side.
function drawTabs(tab) {
  const current = (isIt) => (isIt ? 'page' : null);
  const isDrill = DRILLS.includes(tab);
  if (isDrill) localStorage.setItem(LAST_DRILL, tab);
  fill($('tabs'), [tab], () => TABS.flatMap(([id, name]) => [
    id === DRILLS[0] && h('a', { href: `#${localStorage.getItem(LAST_DRILL) ?? id}`, className: 'all', 'aria-current': current(isDrill) }, icon('drills'), 'Вправи'),
    h('a', { href: `#${id}`, className: DRILLS.includes(id) ? 'one' : '', 'aria-current': current(id === tab) }, !DRILLS.includes(id) && icon(id), name.split(' ')[0], h('span', { className: 'long' }, name.slice(name.split(' ')[0].length))),
  ]));
  $('title').textContent = isDrill ? '' : TABS.find(([id]) => id === tab)[1];
  fill($('drills'), [tab], () => isDrill && TABS.filter(([id]) => DRILLS.includes(id)).map(([id, name]) => h('a', { href: `#${id}`, 'aria-current': current(id === tab) }, name.split(' ')[0])));
}

let before = null; // the phase drawn last
let visits = 0; // a page is drawn anew each time it is opened
function draw() {
  const { tab, step } = place();
  const { mode } = trainer;
  const now = phase();
  if (now !== before && now === 'ready') readySince = performance.now();
  before = now;
  document.body.dataset.phase = now;
  document.body.dataset.cube = store.settings.cube;
  document.body.dataset.watch = watch.phase;
  drawTabs(tab);
  drawDevice();
  drawSharing();
  $('training').hidden = !mode;
  $('page').hidden = Boolean(mode);
  if (!mode) {
    // Choosing cases changes the settings with every click: that page keeps itself up to date.
    fill($('page'), [visits, store.settings.side, drills[tab] ? null : store.version], () => pages[tab](store));
    return;
  }
  const offline = now === 'offline';
  $('connect').hidden = !offline;
  $('work').hidden = $('below').hidden = offline;
  $('connect-button').textContent = device ? 'Підключити знову' : 'Підключити кубик';
  fill($('head'), [mode, trainer.task, step, store.version], () => [mode.head?.(), mode.id === 'solve' ? planTiles(store) : planLine(store, mode.id)]);
  fill($('side'), [mode, store.version], () => [mode.about && h('p', { className: 'about' }, mode.about), mode.side()]);
  $('check').hidden = !isSmart() || offline;
  if (!offline) drawWork(now);
  if (isSmart() && !offline && now !== 'solving') {
    const held = trainer.task?.held ?? hold('U', 'F');
    fill($('seen'), [recorder.state, held], () => {
      const state = seen(recorder.state, held);
      const own = Object.fromEntries(FACES.map((face) => [face, face]));
      return [sideView(state, own, { label: 'Спереду' }), sideView(state, own, { from: 'back', label: 'Ззаду' })];
    });
  }
  if (!ticking) tick();
}

let ticking = false;
function tick() {
  const now = phase();
  ticking = Boolean(trainer.task) && isRunning(now);
  if (!ticking) return;
  drawTime(now);
  requestAnimationFrame(tick);
}

// Start

$('connect-button').onclick = connect;
$('about').append(icon('device'));
$('about').onclick = openAbout;
$('differs').onclick = () => ($('repair').hidden = !$('repair').hidden);
$('mark-solved').onclick = () => {
  $('repair').hidden = true;
  recorder.unload(); // an attempt under way must not end as a solved one
  trainer.turned();
  link?.markSolved().catch((error) => console.warn(error));
};

function show() {
  const { tab, step } = place();
  visits++;
  document.querySelector('dialog[open]')?.close();
  metronome.stop();
  watch.reset();
  if (step && drills[tab]) drills[tab].start(step);
  else trainer.use(modes[tab] ?? null);
  draw();
  scrollTo(0, 0);
  if (!trainer.mode) store.refresh();
}
window.addEventListener('hashchange', show);
document.addEventListener('visibilitychange', () => {
  keepAwake();
  // The page may have been left open for the night, and something may have been done on another device.
  if (document.visibilityState === 'visible') store.refresh();
  else if (store.isWaiting) store.refresh(true);
});
window.addEventListener('online', () => store.refresh(true));

// The space bar or a finger times a regular cube.
const free = ({ target }) => !isSmart() && trainer.mode && !document.querySelector('dialog[open]') && !target.closest?.('input[type="text"]');
timeByTouch({
  watch,
  mayStart: (target) => free({ target }) && Boolean(trainer.scramble) && !trainer.mode.begin && Boolean(target.closest('#stage')) && !target.closest('button, a, input, summary, .panel'),
});
// A phone keeps its screen on and lets a page make sounds only when it is touched.
window.addEventListener('touchend', () => {
  keepAwake();
  if (trainer.mode?.id === 'f2l' && store.settings.f2l.metronome) metronome.wake();
});
window.addEventListener('keydown', (event) => {
  if (!free(event) || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  const { mode, scramble } = trainer;
  if (watch.phase !== 'running' && (event.code !== 'Space' || !scramble)) return;
  event.preventDefault();
  if (!mode.begin) watch.press();
  else if (phase() === 'scramble') mode.begin();
  keepAwake();
});
window.addEventListener('keyup', (event) => {
  if (!free(event) || event.code !== 'Space') return;
  event.preventDefault(); // otherwise a button in focus would be pressed
  watch.release();
});

setInterval(() => {
  const now = performance.now();
  const { mode, task } = trainer;
  const at = phase();
  if (mode?.live && task) {
    const state = isSmart() && at === 'solving' ? recorder.state : null;
    const stuck = mode.live({ phase: at, state, quiet: now - lastTurn, waited: now - readySince, attempt: recorder.attempt }, task);
    if (stuck) recorder.giveUp();
  }
  // A long pause in an attempt can mean that the last turn never arrived: ask the cube how it looks.
  if (isSmart() && at === 'solving' && now - lastEvent > 3000) {
    lastEvent = now;
    link?.refresh().catch(() => {});
  }
}, 50);

const supported = Boolean(navigator.bluetooth);
$('unsupported').hidden = supported;
$('steps').hidden = !supported;
if (supported) loadLink().catch(() => {});
else $('unsupported').append(...withoutBluetooth());

function withoutBluetooth() {
  const plain = h('p', null, h('button', { type: 'button', onclick: () => pickCube('plain') }, 'Узяти звичайний кубик'));
  const address = `${location.host}${location.pathname}`.replace(/\/$/, '');
  if (!isApple) return [h('p', null, 'Цей браузер не вміє працювати з Bluetooth. Відкрий ', h('b', null, address), ' у Google Chrome або Microsoft Edge.'), plain];
  return [
    h('p', null, 'Safari і Chrome на iPhone та iPad не мають доступу до Bluetooth, тому смарт-кубик тут не під’єднається. Зі звичайним час зупиняє палець.'),
    plain,
    h('p', { className: 'quiet' }, 'Доступ до Bluetooth має безплатний браузер ', h('a', { href: 'https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055', target: '_blank', rel: 'noopener' }, 'Bluefy'), `. Відкрий у ньому ${address} і ще раз встав ключ, щоб спроби були спільними. З цим кубиком він ще не перевірений.`),
  ];
}

// A device that has nothing yet waits for the solves of the others, but not for long.
const arrived = store.refresh(true);
if (SHARED && !store.solves.length) {
  $('loading').hidden = false;
  await Promise.race([arrived, new Promise((resolve) => setTimeout(resolve, FIRST_LOOK))]);
  $('loading').hidden = true;
}
hasBegun = true;
show();
if (SHARED) {
  keepCopy(() => ['offline', 'idle', 'scramble'].includes(phase()) && !trainer.last && !link && !timer && !document.querySelector('dialog[open]'));
  navigator.storage?.persist?.();
}
