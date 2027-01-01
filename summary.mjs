// Prints what the summary of a day is written from. Run: node summary.mjs
//   days     training days before today that have no summary yet, three at most
//   earlier  the last summaries, to see whether the advice was followed
// Summaries are kept in data/summaries, one file for a day, such as 2026-12-29.md.

import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { DataFolder } from './data.mjs';
import { readSolve } from './public/analysis.js';
import { digest } from './public/digest.js';
import { byDay, dayOf } from './public/history.js';
import { gather } from './public/records.js';

const PATIENCE = 60000; // ms

const data = new DataFolder(join(import.meta.dirname, 'data'));
// What was done on the phone counts as well. Without a connection, or with a very slow one, what is here has to do.
await Promise.race([data.exchange(), new Promise((resolve) => setTimeout(resolve, PATIENCE).unref())]);
const { baseline, entries, summaries } = data.read();
const all = {
  attempts: gather(entries),
  solves: baseline.filter(({ type }) => type === 'solve').map(readSolve).filter((solve) => solve?.whole),
  summaries,
};

const written = new Set(summaries.map(({ day }) => day));
const waiting = [...byDay(all.attempts.filter(({ excluded }) => !excluded)).keys()].filter((day) => day < dayOf(Date.now()) && !written.has(day)).slice(-3);
const weekday = (day) => new Date(`${day}T12:00`).toLocaleDateString('uk-UA', { weekday: 'long' });

const text = JSON.stringify({ days: waiting.map((day) => ({ weekday: weekday(day), ...digest(all, day) })), earlier: summaries.slice(0, 5) });
await new Promise((resolve) => process.stdout.write(`${text}\n`, resolve));

// The summaries are written after this. Once they are there, they go to the other devices too.
if (waiting.length && data.shared) {
  spawn(process.execPath, [join(import.meta.dirname, 'share.mjs'), '--after', ...waiting], { detached: true, stdio: 'ignore' }).unref();
}
process.exit(); // an exchange that still goes on must not hold up the answer
