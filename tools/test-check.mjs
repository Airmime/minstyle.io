/* Tooling self-test — exit criterion for milestone 2.
   It exercises the full chain: CSS → generated manifest → validation.
   The manifest is never hand-written, here either. */

import { report, check } from './check.mjs';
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
  /* §10.1 — a name the model invents. Stays MS001, since the class never
     existed, but the suggestion comes from the table and not from
     Levenshtein distance, which would have found nothing under three
     edits. */
  ['MS001', 'ms-sidebar', '"ms-shell" with a "ms-shell-side"'],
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

/* The dynamically built class must be ignored without noise (ROADMAP-V3.md
   §6). Recognized by its content and not by its line number: the previous
   version hardcoded "line 12", and a line inserted higher up in the fixture
   would fail a test that had nothing to do with it. */
if (problems.some((p) => p.message.includes('<%='))) {
  failures.push('the dynamically built class should have been ignored');
}

// MS006 is the only warning: partial templates cut the tree.
const severities = problems.filter((p) => p.severity === 'warning').map((p) => p.code);
if (severities.join() !== 'MS006') {
  failures.push(`expected warnings: MS006 only, got: ${severities.join() || 'none'}`);
}

/* Second part — the layout demo, validated against the REAL manifest
   generated from src/. Zero problems expected: that's what guarantees a
   demo page can never use a class the CSS doesn't define. */
const clean = check(['tests/fixtures/layout.html'], generate());
if (clean.length > 0) {
  console.log('');
  report(clean);
  failures.push(`${clean.length} problem(s) on the layout demo, 0 expected`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log('\nValidator self-test: conforms.');
