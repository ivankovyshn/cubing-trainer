// Two charts: the pauses of one attempt and a value from day to day.

import { decimal, h, seconds, svg } from './dom.js';

const tip = h('div', { className: 'tip', hidden: true });

function showTip(rows, x, y) {
  if (!tip.isConnected) document.body.append(tip);
  tip.replaceChildren(...rows.map(([value, text, key]) => h('div', null, key && h('i', { className: `key ${key}` }), h('b', null, value), ' ', text)));
  tip.hidden = false;
  const { width, height } = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - width - 8))}px`;
  tip.style.top = `${Math.max(8, y - height - 12)}px`;
}
const hideTip = () => (tip.hidden = true);
// A finger has no place over the page while it does not touch it, so what it has shown stays until the next touch.
const byMouse = (leave) => ({ pointerType }) => pointerType !== 'touch' && leave();
document.addEventListener('pointerdown', ({ target }) => !target.closest('.plot, .bar-row') && hideTip());

// How long the hands stood still before each pair, against the limit.
export function pauseBars(pairs, limit) {
  const most = 1.18 * Math.max(1.2 * limit, ...pairs.map(({ pause }) => pause));
  const share = (ms) => `${((100 * ms) / most).toFixed(1)}%`;
  return h(
    'div',
    { className: 'bars', role: 'group', 'aria-label': 'Паузи перед парами' },
    pairs.map(({ number, pause, time }, i) => {
      const rows = [[`${seconds(pause)} с`, 'пауза'], [`${seconds(time)} с`, 'уся пара разом із паузою']];
      return h(
        'div',
        {
          className: 'bar-row',
          style: `grid-row: ${i + 1}`,
          tabIndex: 0,
          'aria-label': `Пара ${number}: пауза ${seconds(pause)} с, уся пара ${seconds(time)} с`,
          onpointerdown: (event) => showTip(rows, event.clientX, event.clientY),
          onpointermove: (event) => showTip(rows, event.clientX, event.clientY),
          onpointerleave: byMouse(hideTip),
          onfocus: ({ target }) => {
            const box = target.getBoundingClientRect();
            showTip(rows, box.left + box.width / 2, box.top);
          },
          onblur: hideTip,
        },
        h('span', { className: 'bar-name' }, `Пара ${number}`),
        h('span', { className: 'bar-track' }, h('i', { className: pause > limit ? 'over' : '', style: `width: ${share(pause)}` }), h('b', { style: `left: ${share(pause)}` }, seconds(pause))),
      );
    }),
    h('div', { className: 'bar-limit', style: `grid-row: 1 / span ${pairs.length}` }, h('i', { style: `left: ${share(limit)}` }, h('span', null, `межа ${seconds(limit)}`))),
  );
}

const LINE = 16; // px between two texts, one under the other
// Heights for the texts at the ends of the lines: each at its own line, but not on one another or on the goal.
function spread(heights, goal) {
  if (heights.length < 2 && !goal) return heights;
  const places = [...heights];
  const middle = goal ?? (Math.min(...heights) + Math.max(...heights)) / 2;
  for (const side of [-1, 1]) {
    let free = middle + side * (goal ? LINE : LINE / 2);
    const own = [...heights.keys()].filter((i) => heights[i] <= middle === side < 0).toSorted((a, b) => side * (heights[a] - heights[b]));
    for (const i of own) {
      places[i] = side < 0 ? Math.min(heights[i], free) : Math.max(heights[i], free);
      free = places[i] + side * LINE;
    }
  }
  return places;
}

const STEPS = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20];

// `series` are { name, key, points: [{ day, value, note }] } over the same days, values in seconds or null.
// The axis starts at zero, unless the values are large and what matters is how they change.
export function trend({ title, series, goal, zero = true }) {
  const plot = h('div', { className: 'plot' });
  const days = series[0].points.map(({ day }) => day);
  const values = [...series.flatMap(({ points }) => points.map(({ value }) => value)), goal ?? null].filter((value) => value !== null);
  const [least, most] = [Math.min(...values), Math.max(...values)];
  const margin = Math.max(0.1, (most - least) / 4);
  const [low, high] = zero ? [0, 1.1 * most] : [least - margin, most + margin];
  const step = STEPS.find((size) => (high - low) / size <= 5) ?? 50;
  const [bottom, top] = [Math.floor(low / step), Math.ceil(high / step)].map((n) => n * step);
  const height = 230;

  const draw = (width) => {
    const roomy = width > 480; // otherwise the names of the lines are only above
    const ends = series.map(({ points }) => points.findLast(({ value }) => value !== null).value);
    const words = ends.map((value, i) => `${decimal(value, 2)}${series.length > 1 && roomy ? ` ${series[i].name}` : ''}`);
    const longest = Math.max(...words.map(({ length }) => length));
    const edge = { left: 44, right: Math.max(goal ? 78 : 50, 14 + 7.4 * longest), top: 14, bottom: 30 };
    const inner = width - edge.left - edge.right;
    const x = (i) => edge.left + (days.length > 1 ? (inner * i) / (days.length - 1) : inner / 2);
    const y = (value) => height - edge.bottom - ((height - edge.top - edge.bottom) * (value - bottom)) / (top - bottom);
    const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step);
    const every = Math.ceil(days.length / Math.max(2, Math.floor(inner / 70)));
    const places = spread(ends.map(y), goal && y(goal));
    const cursor = svg('line', { class: 'cursor', y1: edge.top, y2: height - edge.bottom, visibility: 'hidden' });

    let at = days.length - 1;
    const point = (i, clientX, clientY) => {
      at = i;
      cursor.setAttribute('x1', x(i));
      cursor.setAttribute('x2', x(i));
      cursor.setAttribute('visibility', 'visible');
      const rows = series.filter(({ points }) => points[i].value !== null).map(({ name, key, points }) => [`${decimal(points[i].value, 2)} с`, `${name}, ${points[i].note}`, key]);
      showTip([...rows, ['', days[i]]], clientX, clientY);
    };
    const leave = () => {
      cursor.setAttribute('visibility', 'hidden');
      hideTip();
    };
    const follow = ({ clientX, clientY }) => {
      const place = clientX - picture.getBoundingClientRect().left;
      point(days.reduce((best, _, i) => (Math.abs(x(i) - place) < Math.abs(x(best) - place) ? i : best), 0), clientX, clientY);
    };
    const picture = svg(
      'svg',
      {
        width,
        height,
        tabindex: 0,
        role: 'img',
        'aria-label': `${title}. Значення є в таблиці нижче.`,
        onpointerdown: (event) => follow(event),
        onpointermove: (event) => follow(event),
        onpointerleave: byMouse(leave),
        onblur: leave,
        onkeydown: (event) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (!move) return;
          event.preventDefault();
          const box = picture.getBoundingClientRect();
          const next = Math.min(days.length - 1, Math.max(0, at + move));
          point(next, box.left + x(next), box.top + 40);
        },
      },
      ticks.map((value) => [
        svg('line', { class: 'grid', x1: edge.left, x2: width - edge.right, y1: y(value), y2: y(value) }),
        svg('text', { class: 'tick', x: edge.left - 8, y: y(value) + 4, 'text-anchor': 'end' }, decimal(value, step % 0.5 ? 2 : 1)),
      ]),
      days.map((day, i) => (i % every === 0 || i === days.length - 1) && !(i !== days.length - 1 && days.length - 1 - i < every) &&
        svg('text', { class: 'tick', x: x(i), y: height - 8, 'text-anchor': 'middle' }, day)),
      cursor,
      goal && [
        svg('line', { class: 'goal', x1: edge.left, x2: width - edge.right, y1: y(goal), y2: y(goal) }),
        svg('text', { class: 'tick', x: width - edge.right + 10, y: y(goal) + 4 }, `ціль ${decimal(goal, 2)}`),
      ],
      series.map(({ key, points }) => {
        const known = points.flatMap(({ value }, i) => (value === null ? [] : [[x(i), y(value)]]));
        return [
          svg('polyline', { class: `line ${key}`, points: known.map((spot) => spot.join(',')).join(' ') }),
          known.map(([cx, cy]) => svg('circle', { class: `dot ${key}`, cx, cy, r: 4.5 })),
        ];
      }),
      words.map((text, i) => svg('text', { class: 'end', x: width - edge.right + 10, y: places[i] + 4 }, text)),
    );
    plot.replaceChildren(picture);
  };
  new ResizeObserver(([{ contentRect }]) => contentRect.width && draw(contentRect.width)).observe(plot);

  return h(
    'figure',
    { className: 'chart' },
    h('figcaption', null, title),
    series.length > 1 && h('p', { className: 'legend' }, series.map(({ name, key }) => h('span', null, h('i', { className: `key ${key}` }), name))),
    plot,
    h(
      'details',
      null,
      h('summary', null, 'Таблиця'),
      h(
        'table',
        null,
        h('tr', null, h('th', null, 'День'), series.map(({ name }) => h('th', null, name)), h('th', null, 'Скільки')),
        days.map((day, i) => h('tr', null, h('td', null, day), series.map(({ points }) => h('td', null, points[i].value === null ? '—' : decimal(points[i].value, 2))), h('td', null, series.flatMap(({ points }) => (points[i].value === null ? [] : [points[i].note])).join(', ')))),
      ),
    ),
  );
}
