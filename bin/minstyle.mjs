#!/usr/bin/env node
/* Development CLI. Never loaded by a page: the framework has no runtime JavaScript. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { report, check } from '../tools/check.mjs';
import { init } from '../tools/init.mjs';

const [command, ...args] = process.argv.slice(2);

if (command === 'init') {
  const written = init(process.cwd());
  if (written.length) {
    console.log(`Wrote:\n${written.map((f) => `  ${f}`).join('\n')}`);
  } else {
    console.log('Already up to date, nothing changed.');
  }
  process.exit(0);
}

if (command !== 'check') {
  console.error('usage: minstyle check [paths...]\n       minstyle init');
  process.exit(2);
}

// The packaged manifest, not one looked up in the working directory: that is
// the consumer's project.
const manifest =
  args.find((a) => a.startsWith('--manifest='))?.slice(11) ??
  fileURLToPath(new URL('../dist/minstyle.classes.json', import.meta.url));
const targets = args.filter((a) => !a.startsWith('--'));

if (!existsSync(manifest)) {
  console.error(`Manifest not found: ${manifest}\nRun "npm run manifest" first.`);
  process.exit(2);
}

// Usage error is 2, grammar violation is 1: a path that doesn't exist must
// not read as "the file is invalid".
let problems;
try {
  problems = check(targets.length ? targets : ['.'], JSON.parse(readFileSync(manifest, 'utf8')));
} catch (e) {
  console.error(e.usage ? e.message : e);
  process.exit(2);
}

process.exit(report(problems) > 0 ? 1 : 0);
