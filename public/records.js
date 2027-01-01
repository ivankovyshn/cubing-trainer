// What the devices write down, as files: the attempts of a day on one device, the choices made on a device, the
// summaries, and the solves before training. Every device writes only files of its own, so two of them never
// change the same one. The page, the program on a computer and the nightly summary all read them here.

// One record on a line. A line that was cut short is left out.
export function readLines(text, onBroken = () => {}) {
  return text.split('\n').flatMap((line) => {
    if (!line) return [];
    try {
      return [JSON.parse(line)];
    } catch {
      onBroken(line);
      return [];
    }
  });
}
const writeLines = (entries) => entries.map((entry) => `${JSON.stringify(entry)}\n`).join('');

// The turns of an attempt stay on the device where they were made: nobody else needs them, and they are long.
export const withoutTurns = ({ moves, start, ...entry }) => entry;

// Attempts, oldest first, from everything that was written down in any order and maybe more than once.
export function gather(entries) {
  const attempts = new Map();
  const replaced = new Set();
  const marks = new Map(); // the last word on whether an attempt counts
  for (const { type, replaces, ...entry } of entries.map(withoutTurns)) {
    if (type === 'attempt') {
      attempts.set(entry.id, entry);
      replaced.add(replaces); // put right by this one
    } else if (type === 'exclude' && !(marks.get(entry.id)?.at > (entry.at ?? ''))) {
      marks.set(entry.id, { at: entry.at ?? '', value: entry.value });
    }
  }
  return [...attempts.values()]
    .filter(({ id }) => !replaced.has(id))
    .map((one) => ({ ...one, excluded: marks.get(one.id)?.value ?? false }))
    .toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

// Choices are { setting: { value, at } }. Of several devices, the one that chose last is right.
export function latest(list) {
  const chosen = {};
  for (const [name, choice] of list.flatMap(Object.entries)) {
    if (!(chosen[name]?.at > choice.at)) chosen[name] = choice;
  }
  return chosen;
}
// Settings used to be kept without the time when they were chosen.
export const asChoices = (settings, at = '') =>
  Object.fromEntries(Object.entries(settings).map(([name, one]) => [name, typeof one?.at === 'string' ? one : { value: one, at }]));
// Which cube is in the hands depends on the device, so the others need not know.
const shared = ({ cube, ...choices }) => choices;

// The files one device is in charge of, by their paths.
export function filesOf(device, entries, choices) {
  const days = Map.groupBy(entries.filter(({ at }) => at).map(withoutTurns), ({ at }) => at.slice(0, 10));
  return new Map([
    ...[...days].map(([day, list]) => [`attempts/${day}.${device}.jsonl`, writeLines(list)]),
    [`settings/${device}.json`, `${JSON.stringify(shared(choices), null, 1)}\n`],
  ]);
}

// All that the files of all devices say.
export function readFiles(files) {
  const from = (folder) => [...files].filter(([path]) => path.startsWith(`${folder}/`));
  return {
    baseline: readLines(files.get('baseline.jsonl') ?? ''),
    entries: from('attempts').flatMap(([, text]) => readLines(text)),
    choices: latest(from('settings').map(([, text]) => JSON.parse(text))),
    summaries: from('summaries')
      .map(([path, text]) => ({ day: path.slice('summaries/'.length, -'.md'.length), text }))
      .toSorted((a, b) => (a.day < b.day ? 1 : -1)),
  };
}
