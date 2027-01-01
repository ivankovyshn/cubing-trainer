// Asks GitHub through its own program, `gh`, which is signed in on this computer. So no key is kept here.

import { spawn } from 'node:child_process';
import { Trouble } from './public/shared.js';

const PATIENCE = 20000; // ms for one question

export const askThroughGh = (repo) => (method, path, { body, file } = {}) =>
  new Promise((resolve, reject) => {
    const accept = `Accept: application/vnd.github${file ? '.raw' : ''}+json`;
    const child = spawn('gh', ['api', `repos/${repo}/${path}`, '--method', method, '--include', '-H', accept, ...(body ? ['--input', '-'] : [])]);
    const tired = setTimeout(() => child.kill(), PATIENCE);
    const said = { stdout: [], stderr: [] };
    for (const name of ['stdout', 'stderr']) child[name].on('data', (chunk) => said[name].push(chunk));
    child.on('error', (error) => {
      clearTimeout(tired);
      reject(new Trouble(error.code === 'ENOENT' ? 'program' : 'offline', error.message));
    });
    child.on('close', (code) => {
      clearTimeout(tired);
      const [out, problem] = Object.values(said).map((chunks) => Buffer.concat(chunks).toString('utf8'));
      const [, status, text] = /^HTTP\/\S+ (\d+)[\s\S]*?\r?\n\r?\n([\s\S]*)$/.exec(out) ?? [];
      // Code 4 means that nobody is signed in; otherwise there was no answer at all.
      if (!status) return reject(new Trouble(code === 4 ? 'key' : 'offline', problem.trim()));
      try {
        resolve({ status: Number(status), body: file && status < 300 ? text : JSON.parse(text || 'null') });
      } catch (error) {
        reject(new Trouble('offline', error.message));
      }
    });
    child.stdin.on('error', () => {}); // it ended before it has read everything
    child.stdin.end(body && JSON.stringify(body));
  });
