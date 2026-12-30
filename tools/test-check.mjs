/* Tooling self-test.
   It exercises the full chain: CSS → generated manifest → validation.
   The manifest is never hand-written, here either. */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { report, check } from './check.mjs';
import { ALIAS, UNPREFIXED, V2 } from './grammar.mjs';
import { generate } from './manifest.mjs';

const EXPECTED = [
  ['MS001', 'ms-btn-primary', '"ms-btn ms-primary"'],
  ['MS003', 'ms-sm" and "ms-lg'],
  ['MS004', 'ms-primary'],
  ['MS002', 'ms-fullwidth'],
  ['MS007', 'red'],
  ['MS005b', 'ms-disabled'],
  ['MS006', 'ms-card-body'],
  ['MS008', 'tooltip'],
  /* A name the model invents. Stays MS001, since the class never
     existed, but the suggestion comes from the table and not from
     Levenshtein distance, which would have found nothing under three
     edits. */
  ['MS001', 'ms-sidebar', '"ms-shell" with a "ms-shell-side"'],
  ['MS001', 'ms-tooltip', 'the "data-ms-tooltip" attribute on the control'],
];

const manifest = generate('tests/fixtures/grammar.css');
const problems = check(['tests/fixtures/mistakes.html'], manifest);

console.log(`Test manifest: ${manifest.length} classes\n`);
report(problems);

const failures = [];

if (problems.length !== EXPECTED.length) {
  failures.push(`${problems.length} problems found, ${EXPECTED.length} expected`);
}

for (const [code, snippet, suggestion] of EXPECTED) {
  const found = problems.find((p) => p.code === code && p.message.includes(snippet));
  if (!found) {
    failures.push(`${code} missing for "${snippet}"`);
    continue;
  }
  if (suggestion && found.suggestion !== suggestion) {
    failures.push(`${code}: suggestion "${found.suggestion}", expected "${suggestion}"`);
  }
}

/* The dynamically built class must be ignored without noise.
   Recognized by its content and not by its line number: a line inserted
   higher up in the fixture must not fail this test. */
if (problems.some((p) => p.message.includes('<%='))) {
  failures.push('the dynamically built class should have been ignored');
}

// MS006 is the only warning this fixture raises: partial templates cut the tree.
const severities = problems.filter((p) => p.severity === 'warning').map((p) => p.code);
if (severities.join() !== 'MS006') {
  failures.push(`expected warnings: MS006 only, got: ${severities.join() || 'none'}`);
}

/* Second part — the full pages, validated against the REAL manifest
   generated from src/. Zero problems expected: that's what guarantees a
   demo page can never use a class the CSS doesn't define. */
const clean = check(['layout', 'showcase', 'dashboard'].map((page) => `tests/fixtures/${page}.html`), generate());
if (clean.length > 0) {
  console.log('');
  report(clean);
  failures.push(`${clean.length} problem(s) on the full pages, 0 expected`);
}

/* Third part — MS005, against the real manifest: the small corpus has too few
   blocks to cover every axis. The whole list is compared, so a false positive
   fails just like a missing error. */
const real = generate();

const expectExactly = (file, entries, expected) => {
  const got = check([file], entries).map((p) => [p.code, p.message, p.suggestion]);
  for (let i = 0; i < Math.max(got.length, expected.length); i++) {
    const [actual, wanted] = [got[i], expected[i]].map((p) => p?.filter(Boolean).join(' | '));
    if (actual !== wanted) failures.push(`${file}: got "${actual}", expected "${wanted}"`);
  }
};

const MS005 = [
  ['"ms-primary" on "ms-table": axis not accepted (Intent)', 'accepted axes: Size, Variant, Density'],
  ['"ms-lg" on "ms-grid": axis not accepted (Size)'],
  ['"ms-outline" on "ms-switch": axis not accepted (Variant)', 'accepted axes: Intent, Size'],
  ['"ms-pill" on "ms-hero": axis not accepted (Shape)', 'accepted axes: Intent, Size, Variant, Density'],
  ['"ms-active" on "ms-menu": axis not accepted (State)', 'accepted axes: Size, Variant, Density, Orientation'],
  ['"ms-block" on "ms-badge": axis not accepted (Width)', 'accepted axes: Intent, Size, Variant, Shape, State, Density'],
  ['"ms-inline" on "ms-badge": axis not accepted (Orientation)', 'accepted axes: Intent, Size, Variant, Shape, State, Density'],
  ['"ms-ghost" on "ms-alert": word not accepted on this axis (Variant)', 'accepted words: "ms-solid", "ms-outline", "ms-soft"'],
  ['"ms-loading" on "ms-badge": word not accepted on this axis (State)', 'accepted words: "ms-active"'],
  ['"ms-ghost" on "ms-card" and "ms-alert": word not accepted on this axis (Variant)', 'accepted words: "ms-solid", "ms-outline", "ms-soft"'],
  ['"ms-ghost" on "ms-price" and "ms-alert": word not accepted on this axis (Variant)', 'accepted words: "ms-solid", "ms-outline", "ms-soft"'],
  ['"ms-soft" on "ms-price" and "ms-gauge": axis not accepted (Variant)', 'accepted axes: Intent, Size'],
];
expectExactly('tests/fixtures/axis-refused.html', real, MS005.map((e) => ['MS005', ...e]));
expectExactly('tests/fixtures/axis-accepted.html', real, []);

// Every shipped block has a matrix row, so the case without one needs an entry
// the CSS doesn't have.
expectExactly(
  'tests/fixtures/axis-skipped.html',
  [...real, { name: 'ms-widget', kind: 'block', requires: [] }],
  [
    ['MS004', '"ms-ghost" without a block class'],
    ['MS001', 'unknown class "ms-buton"', '"ms-btn"'],
    ['MS002', '"ms-action2" is a V2 class', '"ms-success", "ms-warning", "ms-danger" or "ms-info" depending on meaning'],
  ],
);

const v2 = (name, suggestion) => ['MS002', `"${name}" is a V2 class`, suggestion];
expectExactly('tests/fixtures/v2-names.html', real, [
  v2('ms-card-content', '"ms-card-body"'),
  v2('ms-ml-2', '"ms-ms-8"'),
  v2('ms-ml-3', 'removed — no equivalent class. Replacement: margin-left: 3rem'),
  v2('ms-m-9', 'removed — no equivalent class. Replacement: margin: 9rem'),
  ['MS001', 'unknown class "ms-m-21"', '"ms-m-1"'],
  v2('ms-posision-absolute-left-top', '"ms-pos-absolute ms-pin-start ms-pin-top"'),
  v2('ms-bg-navy', 'removed — a fixed color ignores dark mode. Replacement: "ms-bg-info" or another intent, or your own CSS'),
  v2('ms-3', '"ms-ms-4"'),
  v2('ms-md-3', 'removed — utilities have no breakpoints. Replacement: margin-inline-start in a media query'),
  v2('ms-flex-grow-2', 'removed — no equivalent class. Replacement: flex-grow: 2'),
]);

/* A replacement that doesn't exist sends the reader from one error to another,
   and an entry that is still a class would reject valid markup. An attribute
   such as "data-ms-tooltip" isn't a class. */
const names = new Set(real.map((e) => e.name));
for (const [name, target] of [...V2, ...ALIAS, ...UNPREFIXED]) {
  if (names.has(name)) failures.push(`grammar.mjs: "${name}" is still a class`);
  for (const t of target.match(/(?<!data-)ms-[a-z0-9-]+/g) ?? []) {
    if (!names.has(t)) failures.push(`grammar.mjs: "${name}" points to "${t}", which doesn't exist`);
  }
}

/* Component files: attributes hold code, whose ">" doesn't end the tag. Names
   listed in document order; what is built at run time is left alone. */
const wrong = (names) => names.map((n) => ['MS001', `unknown class "ms-wrong-${n}"`]);
expectExactly('tests/fixtures/components.tsx', real, wrong([
  'arrow', 'comparison', 'less', 'multiline', 'double', 'single', 'template', 'outer', 'nested', 'callback', 'spread', 'choice', 'call', 'between',
]));
expectExactly('tests/fixtures/component.svelte', real, wrong(['svelte', 'braces']));
expectExactly('tests/fixtures/component.vue', real, wrong(['binding', 'after-binding', 'after-query', 'uppercase']));
expectExactly('tests/fixtures/page.astro', real, wrong(['list', 'directive']));
expectExactly('tests/fixtures/page.php', real, wrong(['condition', 'quotes', 'php']));
expectExactly('tests/fixtures/page.twig', real, [
  ...wrong(['twig', 'else', 'handlebars', 'erb']),
  ['MS008', 'tooltip without an accessible name', 'add "aria-label"'],
]);

// A script: the names are in its strings, and a string holds many other things.
expectExactly('tests/fixtures/script.js', real, [
  ...wrong(['double', 'single', 'nested', 'after', 'selector', 'markup']),
  ['MS002', '"ms-fullwidth" is a V2 class', V2.get('ms-fullwidth')],
]);
expectExactly('tests/fixtures/script.ts', real, wrong(['map', 'choice']));

// What a block is missing inside, and what can't be judged from the file.
expectExactly('tests/fixtures/structure.html', real, [
  ['MS009', '"ms-card" without its required "ms-card-body"'],
  ['MS009', '"ms-card" without its required "ms-card-body"'],
  ['MS010', '<input> without a label', 'add a <label>, or "aria-label"'],
  ['MS010', '<select> without a label', 'add a <label>, or "aria-label"'],
  ['MS001', 'unknown class "ms-gird"', '"ms-grid"'],
  ['MS001', 'unknown class "ms-select"', 'a plain <select> in a "ms-field"'],
  ['MS001', 'unknown class "ms-foo"'],
  ['MS001', 'unknown class "ms-wrong-list"'],
]);

// Every way of writing the attribute, and the line where the mistake is.
const written = check(['tests/fixtures/attributes.html'], real).map((p) => `${p.line} ${p.message}`);
const expectedLines = [2, 3, 4, 6].map((line) => `${line} unknown class "ms-wrong-${line}"`);
if (written.join() !== expectedLines.join()) failures.push(`attributes.html: got ${written.join(', ')}, expected ${expectedLines.join(', ')}`);

/* Through the real binary: the exit code is what CI and agents act on. */
const dir = mkdtempSync(join(tmpdir(), 'minstyle-check-'));
writeFileSync(join(dir, 'classes.json'), JSON.stringify(real));
for (const [file, status] of [['axis-refused', 1], ['axis-accepted', 0]]) {
  const run = spawnSync(process.execPath, [
    'bin/minstyle.mjs', 'check', `tests/fixtures/${file}.html`, `--manifest=${join(dir, 'classes.json')}`,
  ]);
  if (run.status !== status) failures.push(`${file}.html: exit code ${run.status}, expected ${status}`);
}
rmSync(dir, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`\n${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log('\nValidator self-test: conforms.');
