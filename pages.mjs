// Makes the copy of the page for GitHub. It does without the program on a computer: what is done is kept in the
// browser and goes to the other devices through a repository with the data.
// Run: node pages.mjs [--repo owner/name] [--out _site] [--api https://…] [--raw https://…]

import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { GITHUB_REPOSITORY } = process.env; // there when GitHub itself runs this
const { values: options } = parseArgs({
  options: {
    repo: { type: 'string', default: GITHUB_REPOSITORY && `${GITHUB_REPOSITORY}-data` },
    out: { type: 'string', default: '_site' },
    api: { type: 'string', default: 'https://api.github.com' },
    raw: { type: 'string', default: 'https://raw.githubusercontent.com' },
  },
});
if (!options.repo) throw new Error('Вкажи репозиторій із даними: node pages.mjs --repo власник/назва');
const { repo, out, api, raw } = options;

rmSync(out, { recursive: true, force: true });
cpSync(join(import.meta.dirname, 'public'), out, { recursive: true });
writeFileSync(join(out, 'place.js'), `// Written by pages.mjs.\nexport const SHARED = ${JSON.stringify({ repo, api, raw })};\n`);

// The library for Bluetooth is large and no use on most phones: it is kept once it was needed.
const files = readdirSync(out).filter((name) => /\.(html|css|js|svg|webmanifest|png)$/.test(name) && name !== 'icon-512.png').toSorted();
const checksums = Object.fromEntries(files.map((name) => [name === 'index.html' ? './' : name, `sha256-${createHash('sha256').update(readFileSync(join(out, name))).digest('base64')}`]));
const worker = readFileSync(join(import.meta.dirname, 'sw.js'), 'utf8');
const version = createHash('sha256').update(JSON.stringify(checksums) + worker).digest('hex').slice(0, 12);
writeFileSync(join(out, 'sw.js'), `const VERSION = '${version}';\nconst FILES = ${JSON.stringify(checksums, null, 1)};\n${worker}`);
console.log(`${out}: ${files.length} файлів, версія ${version}, дані в ${repo}`);
