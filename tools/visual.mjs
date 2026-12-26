/* Visual regression.

   Full-page screenshots, light and dark, compared pixel-for-pixel against
   committed baselines in tests/visual/: dist/demo.html for each block alone,
   and two full pages for the blocks together, on a desktop and on a phone. A token
   change that shifts a color or a spacing value fails here even when every
   other check (build, contrast, axe-core) still passes — none of them look
   at the actual render.

   The baselines are the render of the CI runner: text doesn't measure the
   same on another system. They are updated on purpose, never silently: when
   this check fails, CI uploads its own render as the `visual` artifact, and a
   baseline only moves when a human commits it. `--update` writes the local
   render, for comparing before and after on one machine. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const UPDATE = process.argv.includes('--update');

const BASELINE_DIR = new URL('../tests/visual/', import.meta.url);
const DIFF_DIR = new URL('../test-results/visual/', import.meta.url);

const FULL_PAGES = ['showcase', 'dashboard'].flatMap((page) => [
  { name: `${page}-`, file: `tests/fixtures/${page}.html`, width: 1280 },
  { name: `${page}-phone-`, file: `tests/fixtures/${page}.html`, width: 390 },
]);
const SHOTS = [{ name: '', file: 'dist/demo.html', width: 1280 }, ...FULL_PAGES].flatMap((shot) =>
  ['light', 'dark'].map((mode) => ({ ...shot, name: shot.name + mode, mode })));

mkdirSync(BASELINE_DIR, { recursive: true });
mkdirSync(DIFF_DIR, { recursive: true });

const capture = async (browser, { file, width, mode }) => {
  const context = await browser.newContext({
    colorScheme: mode,
    viewport: { width, height: 800 },
  });
  const page = await context.newPage();
  await page.goto(new URL(`../${file}`, import.meta.url).href);

  const loaded = await page.evaluate(
    () => getComputedStyle(document.body).getPropertyValue('--ms-bg').trim() !== '',
  );
  if (!loaded) {
    console.error('dist/minstyle.css missing or not loaded. Run "npm run build" first.');
    process.exit(2);
  }

  // Frozen at their initial state: an animation mid-flight is exactly the
  // kind of one-run-in-ten flake this check exists to avoid.
  const png = await page.screenshot({ fullPage: true, animations: 'disabled' });
  await context.close();
  return png;
};

const browser = await chromium.launch();
let failures = 0;

for (const shot of SHOTS) {
  const { name } = shot;
  const baselinePath = new URL(`${name}.png`, BASELINE_DIR);
  const png = await capture(browser, shot);

  if (UPDATE) {
    writeFileSync(baselinePath, png);
    console.log(`${name} — baseline written (${png.length} bytes).`);
    continue;
  }

  // Kept whatever the outcome: if the change is intended, this is the next baseline.
  writeFileSync(new URL(`${name}.actual.png`, DIFF_DIR), png);

  let baseline;
  try {
    baseline = readFileSync(baselinePath);
  } catch {
    console.error(
      `${name} — no baseline at tests/visual/${name}.png.`,
    );
    failures++;
    continue;
  }

  const current = PNG.sync.read(png);
  const reference = PNG.sync.read(baseline);

  if (current.width !== reference.width || current.height !== reference.height) {
    console.error(
      `${name} — size mismatch: baseline is ${reference.width}×${reference.height}, ` +
        `render is ${current.width}×${current.height}.`,
    );
    failures++;
    continue;
  }

  const diff = new PNG({ width: current.width, height: current.height });
  const diffPixels = pixelmatch(
    current.data,
    reference.data,
    diff.data,
    current.width,
    current.height,
    { threshold: 0.1 },
  );

  if (diffPixels > 0) {
    const diffPath = new URL(`${name}.diff.png`, DIFF_DIR);
    writeFileSync(diffPath, PNG.sync.write(diff));
    console.error(
      `${name} — ${diffPixels} pixel(s) differ from baseline. ` +
        `Diff written to test-results/visual/${name}.diff.png.`,
    );
    failures++;
    continue;
  }

  console.log(`${name} — matches baseline.`);
}

await browser.close();

if (UPDATE) {
  console.log('\nBaselines replaced by the local render. Do not commit them: CI only accepts its own.');
} else if (failures > 0) {
  console.error(
    `\n${failures} screenshot(s) differ from their baseline. If this is intended, download the "visual" artifact ` +
      'of the failed CI run, review it, and commit each <name>.actual.png that changed as ' +
      'tests/visual/<name>.png.',
  );
  process.exit(1);
} else {
  console.log('\nNo visual differences.');
}
