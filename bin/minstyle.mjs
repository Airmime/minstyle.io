#!/usr/bin/env node
/* Development CLI. Never loaded by a page: the framework has no runtime JavaScript. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { report, check } from '../tools/check.mjs';
import { init } from '../tools/init.mjs';

const [command, ...args] = process.argv.slice(2);
const usage = `usage: minstyle check [paths...]   check class names in files, folders or globs (default: .)
       minstyle init               write the rules for coding agents into this project

  --manifest=<file>   check against another manifest
  -h, --help          show this help`;

// Before any command: asking for help must not write files.
if ([command, ...args].some((a) => a === '--help' || a === '-h')) {
  console.log(usage);
  process.exit(0);
}

// An option ignored in silence reads as an option obeyed.
const unexpected = args.find((a) => (command === 'init' ? true : a.startsWith('-') && !a.startsWith('--manifest=')));
if (['init', 'check'].includes(command) && unexpected !== undefined) {
  console.error(`unexpected argument: ${unexpected}\n\n${usage}`);
  process.exit(2);
}

if (command === 'init') {
  let written;
  try {
    written = init(process.cwd());
  } catch (e) {
    console.error(e.usage ? e.message : e);
    process.exit(2);
  }
  if (written.length) {
    console.log(`Wrote:\n${written.map((f) => `  ${f}`).join('\n')}`);
  } else {
    console.log('Already up to date, nothing changed.');
  }
  process.exit(0);
}

if (command !== 'check') {
  console.error(usage);
  process.exit(2);
}

// The packaged manifest, not one looked up in the working directory: that is
// the consumer's project.
const manifest =
  args.find((a) => a.startsWith('--manifest='))?.slice(11) ??
  fileURLToPath(new URL('../dist/minstyle.classes.json', import.meta.url));
const targets = args.filter((a) => !a.startsWith('-'));

if (!existsSync(manifest)) {
  console.error(`manifest not found: ${manifest}`);
  process.exit(2);
}

// Usage error is 2, grammar violation is 1: a path that doesn't exist must
// not read as "the file is invalid".
let problems;
const stats = {};
try {
  problems = check(targets.length ? targets : ['.'], JSON.parse(readFileSync(manifest, 'utf8')), stats);
} catch (e) {
  console.error(e.usage ? e.message : e);
  process.exit(2);
}

process.exit(report(problems, stats) > 0 ? 1 : 0);
