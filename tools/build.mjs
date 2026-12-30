import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import browserslist from 'browserslist';
import { Features, bundle, browserslistToTargets } from 'lightningcss';

/* Core budgets. Exceeding them fails the build.

   Fourteen raises, paid for in features or fixes, never in comfort:
   25,000 → 32,000 once it became clear that at 25kB the core could only fit
   by giving up forced-contrast, switch RTL and link styling;
   32,000 → 44,000 for 12 more blocks;
   44,000 → 50,000 for the 9 product blocks, which unlock
   the SaaS showcase and the dashboard;
   50,000 → 51,000 for `ms-mobile`, `ms-dropdown`'s menu anchoring and
   `ms-line`'s dots — the only raise in the series buying render and behavior
   rather than blocks;
   51,000 → 53,000 for `ms-bar`, the second chart form;
   53,000 → 54,200 for `ms-divider`, `ms-list` and `ms-code`;
   54,200 → 57,000 for `ms-gradient`, a sixth intent — the only raise
   in the series buying a word of vocabulary rather than a block. Two thirds
   of it is reach: the ramp is painted on every surface that already fills
   with `--_i`, not only on the button;
   57,000 → 57,500 for `ms-dropdown`'s menu, which landed in the corner of
   the page without anchoring, and `ms-menu-link` on a button;
   57,500 → 61,000 (gzip 11,000 → 11,500) for the visual refresh: one height
   scale shared by every control, elevation tokens, and washes and hairlines
   computed per intent rather than diluted from the fill, an icon column in
   `ms-alert`, a footer in `ms-card`;
   61,000 → 67,000 (gzip 11,500 → 13,000) for five additions: `ms-dialog`, the
   tooltip, `ms-field-group`, the slider and file inputs, and rich items in
   `ms-list`;
   67,000 → 69,500 (gzip 13,000 → 13,200) for `ms-line`, redrawn: figures and
   gridlines, labels that thin out instead of colliding, a marker under the
   pointer, a stroke of constant width that prints, holds 3:1 in every intent
   and follows the reading direction;
   69,500 → 74,000 (gzip 13,200 → 14,200) for `ms-donut`, the third chart
   form;
   74,000 → 77,000 (gzip 14,200 → 14,600) for `ms-chat`: the log that follows
   the message being written, the two kinds of message, the box to write in;
   77,000 → 78,000 so that links and `code` stay readable on a fill, and the
   states survive forced colors and printing;
   78,000 → 78,500 (gzip 14,800 → 14,900) for `hidden` on any block, the menu
   of a sidebar, the reset of `fieldset`, and 16px fields on touch screens.

   78.5kB is still 1.5 times lighter than V2 (115,266 B) for 41 blocks versus
   12. It's a ceiling, not a target: the real figure prints on every build,
   and the ceiling is never raised as a precaution, only on an overrun observed
   here. */
const BUDGET_MIN = 78_500;
const BUDGET_GZIP = 14_900;

const targets = browserslistToTargets(browserslist());

// light-dark() is progressive enhancement only. Without
// this exclusion, Lightning CSS injects its fallback variables as soon as it
// sees `color-scheme`, for a function we don't use.
const compile = (minify) =>
  bundle({
    filename: 'src/minstyle.css',
    targets,
    minify,
    exclude: Features.LightDark,
  }).code;

const css = compile(false);
const min = compile(true);
const gzip = gzipSync(min, { level: 9 });

const report = (label, size, budget) => {
  const pct = Math.round((size / budget) * 100);
  console.log(`${label.padEnd(6)} ${String(size).padStart(6)} B  /  ${budget} B  (${pct}%)`);
  return size <= budget;
};

console.log('dist/minstyle.css      ', css.length, 'B');
const ok = [
  report('min', min.length, BUDGET_MIN),
  report('gzip', gzip.length, BUDGET_GZIP),
].every(Boolean);

// Checked before writing. Otherwise an out-of-budget build does exit 1, but
// still leaves a non-conforming CSS in dist/ that `demo` and `test:a11y`
// would consume.
if (!ok) {
  console.error('\nSize budget exceeded. Nothing was written to dist/.');
  process.exit(1);
}

// The page that loads the file must not end up loading another one.
const external = min.toString().match(/@import\b|url\(\s*(?!["']?data:)[^)]*/);
if (external) {
  console.error(`\nThe CSS loads an external file: ${external[0]}\nNothing was written to dist/.`);
  process.exit(1);
}

mkdirSync('dist', { recursive: true });
writeFileSync('dist/minstyle.css', css);
writeFileSync('dist/minstyle.min.css', min);
