/* Blocking axe-core audit.

   It runs on the demo page, itself generated from the manifest: a block
   added to the CSS automatically enters the audit, with nothing to remember
   to wire up.

   It also runs on the two end-to-end fixtures, and they do NOT overlap: the
   demo shows each block in isolation, they show composed blocks. Heading
   order, a missing accessible name on a chart, a contrast that only holds up
   on a tinted surface — none of that shows up on a page that lines up blocks
   one by one.

   The two modes are audited separately. Contrast depends on the active token
   set, and a dark theme can fail where light passes. */

import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

/* Once faded in: audited halfway, its text is still translucent. */
const openDialog = async () => {
  const dialog = document.querySelector('.ms-dialog');
  dialog.showModal();
  await Promise.all(dialog.getAnimations({ subtree: true }).map((a) => a.finished));
};

const PAGES = [
  ['demo', new URL('../dist/demo.html', import.meta.url).href],
  // Closed, a dialog is hidden, and axe-core skips what's hidden.
  ['demo, dialog open', new URL('../dist/demo.html', import.meta.url).href, openDialog],
  ['showcase', new URL('../tests/fixtures/showcase.html', import.meta.url).href],
  ['dashboard', new URL('../tests/fixtures/dashboard.html', import.meta.url).href],
];

const browser = await chromium.launch();
let total = 0;

for (const [name, url, prepare] of PAGES) for (const mode of ['light', 'dark']) {
  const context = await browser.newContext({ colorScheme: mode });
  const page = await context.newPage();
  await page.goto(url);

  /* Without this probe, a missing `dist/minstyle.css` fails the <link> in
     silence: axe-core would audit bare HTML and come back clean. A missing
     artifact must fail the audit, never make it trivially pass. */
  const loaded = await page.evaluate(
    () => getComputedStyle(document.body).getPropertyValue('--ms-bg').trim() !== '',
  );
  if (!loaded) {
    console.error('dist/minstyle.css missing or not loaded. Run "npm run build" first.');
    process.exit(2);
  }

  if (prepare) await page.evaluate(prepare);

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  await context.close();

  console.log(
    `\n${name} — ${mode} — ${violations.length} violation(s)`,
  );
  for (const v of violations) {
    total++;
    console.log(`  ✗ ${v.id} (${v.impact}) — ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(' ')}`);
    if (v.nodes.length > 3) console.log(`      … and ${v.nodes.length - 3} more`);
  }
}

await browser.close();

if (total > 0) {
  console.error(`\n${total} axe-core violation(s).`);
  process.exit(1);
}
console.log('\nNo violations.');
