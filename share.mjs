// Exchanges the data of this computer with the other devices right now.
// Run: node share.mjs [--repo owner/name] [--after 2026-12-29 ...]
//   --repo   the repository on GitHub to do it through, needed once
//   --after  waits first until the summaries of these days are written: the nightly run starts it this way

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DataFolder } from './data.mjs';

const PATIENCE = 20 * 60000; // ms to wait for the summaries
const { values: options, positionals } = parseArgs({ options: { repo: { type: 'string' }, after: { type: 'string' } }, allowPositionals: true });
const folder = join(import.meta.dirname, 'data');

const missing = [options.after, ...positionals].filter((day) => day && !existsSync(join(folder, 'summaries', `${day}.md`)));
const until = Date.now() + PATIENCE;
while (missing.some((day) => !existsSync(join(folder, 'summaries', `${day}.md`))) && Date.now() < until) {
  await new Promise((resolve) => setTimeout(resolve, 5000));
}

const data = new DataFolder(folder);
if (options.repo) data.share(options.repo);
if (!data.shared) {
  console.log('Спільного репозиторію ще немає. Назви його: node share.mjs --repo власник/назва');
  process.exit(1);
}
await data.exchange();
const { repo, trouble } = data.shared;
console.log(trouble ? `Не вийшло обмінятися з ${repo}: ${trouble}` : `Дані цього комп'ютера й ${repo} однакові`);
process.exitCode = trouble ? 1 : 0;
