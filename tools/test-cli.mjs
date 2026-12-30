/* CLI self-test, run the way a consumer runs it: the package sits in
   node_modules, the working directory is the consumer's project, and globs
   arrive quoted, so no shell has expanded them. */

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { generate } from './manifest.mjs';

const project = mkdtempSync(join(tmpdir(), 'minstyle-cli-'));
const pkg = join(project, 'node_modules/minstyle.io');

// What npm publishes, and nothing else.
const { files } = JSON.parse(readFileSync('package.json', 'utf8'));
for (const file of files.filter((f) => existsSync(f))) cpSync(file, join(pkg, file), { recursive: true });
for (const file of files.filter((f) => f.startsWith('!'))) rmSync(join(pkg, file.slice(1)), { force: true });

const write = (file, content) => {
  mkdirSync(dirname(join(project, file)), { recursive: true });
  writeFileSync(join(project, file), content);
};

const VALID = '<button class="ms-btn ms-primary">Send</button>\n';
const INVALID = '<button class="ms-btn-primary">Send</button>\n';

write('node_modules/minstyle.io/dist/minstyle.classes.json', JSON.stringify(generate()));
write('src/top.html', INVALID);
write('src/pages/deep.html', INVALID);
write('src/pages/view.jsx', INVALID);
write('src/pages/view.tsx', INVALID);
write('src/pages/view.svelte', INVALID);
for (const type of ['vue', 'astro', 'erb', 'twig', 'php']) write(`templates/page.${type}`, INVALID);
write('src/pages/view.mdx', INVALID);
write('src/node_modules/dep/index.html', INVALID);
write('src/dist/out.html', INVALID);
write('src/.cache/page.html', INVALID);
write('ok/a.html', VALID);
write('ok/b+c.html', VALID);
write('ok/[id].html', VALID);
write('templates/page.njk', INVALID);
write('notes/readme.txt', INVALID);
write('scripts/app.js', 'el.className = "ms-btn-primary";\n');
write('scripts/app.ts', 'el.className = "ms-btn-primary";\n');
write('scripts/ok.mjs', 'el.className = "ms-btn ms-primary";\n');
write('scripts/app.css', '.ms-btn-primary {}\n');
write('empty.json', '[]');
write('links/page.html', INVALID);
symlinkSync(join(project, 'src'), join(project, 'links/folder'), 'junction');
symlinkSync(join(project, 'src'), join(project, 'links/folder.html'), 'junction');
symlinkSync(join(project, 'gone.html'), join(project, 'links/broken.html'));

// [arguments, exit code, files that must be reported]
const CASES = [
  [['ok'], 0, []],
  [[], 1, [
    'links/page.html', 'src/top.html', 'src/pages/deep.html',
    'src/pages/view.jsx', 'src/pages/view.tsx', 'src/pages/view.svelte', 'templates/page.njk',
    'templates/page.vue', 'templates/page.astro', 'templates/page.erb', 'templates/page.twig', 'templates/page.php',
  ]],
  // A folder with nothing to read must not pass for a valid one.
  [['notes'], 2, []],
  // An explicit manifest still wins over the packaged one.
  [['ok/a.html', '--manifest=empty.json'], 1, ['ok/a.html']],
  [['ok', '--manifest=missing.json'], 2, []],
  // An option it doesn't know is refused, not ignored.
  [['ok', '--manifest', 'empty.json'], 2, []],
  [['ok', '--bogus'], 2, []],

  [['src/**/*.html'], 1, ['src/top.html', 'src/pages/deep.html']],
  [['./src/**/*.html'], 1, ['src/top.html', 'src/pages/deep.html']],
  [['src/*.html'], 1, ['src/top.html']],
  [['src/pages/vie?.jsx'], 1, ['src/pages/view.jsx']],
  [['src/**/*.{html,jsx}'], 1, ['src/top.html', 'src/pages/deep.html', 'src/pages/view.jsx']],
  [['{src/pages,ok}/*.html'], 1, ['src/pages/deep.html']],
  // Like a file named outright, a glob may reach any extension.
  [['src/**/*.mdx'], 1, ['src/pages/view.mdx']],
  // Skipped folders are read only when the pattern names them.
  [['src/dist/*.html'], 1, ['src/dist/out.html']],
  // A linked folder is not a file.
  [['links/*'], 1, ['links/page.html']],
  // Characters that mean something in a regular expression, not in a glob.
  [['ok/b+*.html'], 0, []],
  [['ok/[id].html'], 0, []],

  // A script is read when it's named, not in the scan of a folder.
  [['scripts/app.js'], 1, ['scripts/app.js']],
  [['scripts/*.{js,ts,mjs}'], 1, ['scripts/app.js', 'scripts/app.ts']],
  [['scripts/ok.mjs'], 0, []],
  [['scripts'], 2, []],

  // Matching nothing is a usage error: a typo must not read as "valid".
  [['src/**/*.vue'], 2, []],
  [['missing/**/*.html'], 2, []],
  [['missing'], 2, []],
  // An unset shell variable, not the whole project.
  [[''], 2, []],
];

const failures = [];

for (const [args, code, files] of CASES) {
  const run = spawnSync(process.execPath, [join(pkg, 'bin/minstyle.mjs'), 'check', ...args], {
    cwd: project,
    encoding: 'utf8',
  });
  const label = `check ${args.join(' ')}`.trim();
  if (run.status !== code) {
    failures.push(`${label}: exit ${run.status}, expected ${code}\n    ${run.stderr.trim()}`);
    continue;
  }
  const reported = [
    ...new Set(
      [...run.stdout.matchAll(/^error\s+\S+\s+(\S+):\d+/gm)].map((m) => m[1].replaceAll('\\', '/')),
    ),
  ].sort();
  if (reported.join() !== [...files].sort().join()) {
    failures.push(`${label}: reported [${reported}], expected [${files}]`);
  }
}

// A file in a format it doesn't read says so: "No errors" alone would lie.
const UNREAD = [
  [['scripts/app.css'], ['scripts/app.css']],
  [['ok/a.html', 'scripts/app.css', 'notes/plain.txt'], ['notes/plain.txt', 'scripts/app.css']],
  // Read all the same, since it does hold markup.
  [['src/pages/view.mdx'], []],
  [['scripts/ok.mjs', 'ok/a.html'], []],
];
write('notes/plain.txt', 'Nothing here.\n');
for (const [args, files] of UNREAD) {
  const run = spawnSync(process.execPath, [join(pkg, 'bin/minstyle.mjs'), 'check', ...args], { cwd: project, encoding: 'utf8' });
  const named = [...run.stdout.matchAll(/^warning\s+nothing read in (\S+):/gm)].map((m) => m[1].replaceAll('\\', '/')).sort();
  if (named.join() !== files.join()) failures.push(`check ${args.join(' ')}: unread [${named}], expected [${files}]`);
}

// Help asked for goes to stdout and does nothing else; a missing or unknown
// command is a usage error.
const USAGE = [
  [['--help'], 0], [['-h'], 0],
  [['check', '--help'], 0], [['check', 'src', '-h'], 0],
  [['init', '--help'], 0], [['init', '-h'], 0],
  [[], 2], [['chekc'], 2],
];

for (const [args, code] of USAGE) {
  const run = spawnSync(process.execPath, [join(pkg, 'bin/minstyle.mjs'), ...args], {
    cwd: project,
    encoding: 'utf8',
  });
  const label = `minstyle ${args.join(' ')}`.trim();
  const [shown, silent] = code === 0 ? [run.stdout, run.stderr] : [run.stderr, run.stdout];
  if (run.status !== code) failures.push(`${label}: exit ${run.status}, expected ${code}`);
  if (!shown.startsWith('usage: minstyle check') || silent !== '') {
    failures.push(`${label}: expected the usage alone, on ${code === 0 ? 'stdout' : 'stderr'}`);
  }
}
const elsewhere = spawnSync(process.execPath, [join(pkg, 'bin/minstyle.mjs'), 'init', 'some/dir'], { cwd: project });
if (elsewhere.status !== 2) failures.push(`minstyle init some/dir: exit ${elsewhere.status}, expected 2`);
if (existsSync(join(project, 'AGENTS.md'))) failures.push('minstyle init: wrote files when it should not');

const started = spawnSync(process.execPath, [join(pkg, 'bin/minstyle.mjs'), 'init'], { cwd: project, encoding: 'utf8' });
if (started.status !== 0) failures.push(`minstyle init: exit ${started.status}\n    ${started.stderr.trim()}`);
for (const file of ['AGENTS.md', '.claude/skills/minstyle-css/SKILL.md']) {
  if (!existsSync(join(project, file))) failures.push(`minstyle init: ${file} is missing`);
}

rmSync(project, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log(`CLI self-test: ${CASES.length + UNREAD.length + USAGE.length} cases conform.`);
