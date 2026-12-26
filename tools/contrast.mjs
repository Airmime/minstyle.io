/* Blocking contrast audit.
   Ratios are measured on the actual render, never computed from the
   sources: an OKLCH color outside the sRGB gamut is clamped by the browser,
   and it's the clamped value that's shown to the user.

   Two pitfalls encoded here:
   - Chrome returns `oklch(…)` as-is from getComputedStyle. So it's painted
     into a 1x1 canvas and the pixel is read back to get real sRGB bytes.
   - Switching mode via script can return a stale relative color. Each mode
     therefore gets its own browser context, with its own page. */

import browserslist from 'browserslist';
import { Features, bundle, browserslistToTargets } from 'lightningcss';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const TEXT_THRESHOLD = 4.5; // WCAG 1.4.3
const NON_TEXT_THRESHOLD = 3; // WCAG 1.4.11 — controls with no visible label

const INTENTIONS = ['success', 'warning', 'danger', 'info'];

// The text step of an intent.
const textStep = (i) =>
  `oklch(from var(--ms-${i}) clamp(var(--ms-i-text-min), l, var(--ms-i-text-max)) c h)`;

// The text laid on a colored fill.
const on = (token) =>
  `oklch(from color(from var(${token}) xyz-d65 y y y) clamp(0, (0.5655 - l) * 1e5, 1) 0 0)`;
const onFill = (i) => on(`--ms-${i}`);

/* `ms-gradient` is an intent whose `--_i` is `--ms-gradient-to`, so its four
   variants are covered by the class-based checks below like any other. What
   ISN'T covered is the ramp's high stop: it's painted, it's never `--_i`,
   and one `color` has to hold across both ends — that's the whole reason the
   ramp stops at the mark's second plate (tokens.css). */
const BRAND_TEXT = on('--ms-gradient-to');

// `--_i-text` for this intent — the near end of the text ramp, and the
// origin its far end is derived from.
const GRADIENT_TEXT =
  'oklch(from var(--ms-gradient-to) clamp(var(--ms-i-text-min), l, var(--ms-i-text-max)) c h)';

const SURFACES = ['bg', 'bg-subtle', 'surface'];

const checks = [
  // Body text on every surface.
  ...SURFACES.flatMap((s) => [
    { name: `text / ${s}`, fg: 'var(--ms-text)', bg: `var(--ms-${s})`, threshold: TEXT_THRESHOLD },
    { name: `text-muted / ${s}`, fg: 'var(--ms-text-muted)', bg: `var(--ms-${s})`, threshold: TEXT_THRESHOLD },
  ]),

  // Base layer content. A framework whose links aren't
  // measured doesn't keep its AA promise on running text.
  ...SURFACES.map((s) => ({
    name: `link / ${s}`,
    fg: 'var(--ms-link)',
    bg: `var(--ms-${s})`,
    threshold: TEXT_THRESHOLD,
  })),
  { name: 'text / mark', fg: 'var(--ms-text)', bg: 'var(--ms-mark)', threshold: TEXT_THRESHOLD },
  { name: 'code / bg-subtle', fg: 'var(--ms-text)', bg: 'var(--ms-bg-subtle)', threshold: TEXT_THRESHOLD },

  // Primary fill.
  { name: 'primary-fg / primary', fg: 'var(--ms-primary-fg)', bg: 'var(--ms-primary)', threshold: TEXT_THRESHOLD },
  { name: 'primary-fg / primary-hover', fg: 'var(--ms-primary-fg)', bg: 'var(--ms-primary-hover)', threshold: TEXT_THRESHOLD },

  // Both steps of each intent.
  ...INTENTIONS.flatMap((i) => [
    { name: `${i} solid`, fg: onFill(i), bg: `var(--ms-${i})`, threshold: TEXT_THRESHOLD },
    ...SURFACES.filter((s) => s !== 'bg-subtle').map((s) => ({
      name: `${i} text / ${s}`,
      fg: textStep(i),
      bg: `var(--ms-${s})`,
      threshold: TEXT_THRESHOLD,
    })),
  ]),

  // Non-text: only what has no other way of being identified.
  { name: 'border-control / surface', fg: 'var(--ms-border-control)', bg: 'var(--ms-surface)', threshold: NON_TEXT_THRESHOLD },
  { name: 'border-control / bg', fg: 'var(--ms-border-control)', bg: 'var(--ms-bg)', threshold: NON_TEXT_THRESHOLD },
  // A field: its border against its own fill, and its placeholder.
  { name: 'border-control / control', fg: 'var(--ms-border-control)', bg: 'var(--ms-control)', threshold: NON_TEXT_THRESHOLD },
  { name: 'text-muted / control', fg: 'var(--ms-text-muted)', bg: 'var(--ms-control)', threshold: TEXT_THRESHOLD },
  { name: 'ring / bg', fg: 'var(--ms-ring)', bg: 'var(--ms-bg)', threshold: NON_TEXT_THRESHOLD },
  { name: 'ring / surface', fg: 'var(--ms-ring)', bg: 'var(--ms-surface)', threshold: NON_TEXT_THRESHOLD },

  /* The three blocks that carry information through a shape's color alone:
     a progress bar's fill against its track, the spinner's ring against the
     page, the active tab's underline against its bar. No label backs them
     up — they fall under WCAG 1.4.11. */
  { name: 'progress bar / track', fg: 'var(--ms-primary)', bg: 'var(--ms-surface-hover)', threshold: NON_TEXT_THRESHOLD },
  { name: 'spinner / bg', fg: 'var(--ms-primary)', bg: 'var(--ms-bg)', threshold: NON_TEXT_THRESHOLD },
  { name: 'active tab / surface', fg: 'var(--ms-primary)', bg: 'var(--ms-surface)', threshold: NON_TEXT_THRESHOLD },
  { name: 'active tab / bg-subtle', fg: 'var(--ms-primary)', bg: 'var(--ms-bg-subtle)', threshold: NON_TEXT_THRESHOLD },

  /* A line chart's stroke, on every surface it can be laid on. Read on the
     block itself: `--_ln` is its own, and the formula taken in isolation
     would miss a wiring mistake. */
  ...['primary', ...INTENTIONS, 'gradient'].flatMap((i) => [...SURFACES, 'surface-hover'].map((s) => ({
    name: `line ${i} / ${s}`,
    class: `ms-line ms-${i}`,
    fg: 'var(--_ln)',
    bg: `var(--ms-${s})`,
    threshold: NON_TEXT_THRESHOLD,
  }))),

  /* A donut's shades, from the first share to the sixth. `--_c` lives on the
     row, so the probe is a cell of a real chart. */
  ...['primary', ...INTENTIONS, 'gradient'].flatMap((i) => SURFACES.flatMap((s) => [1, 6].map((row) => ({
    name: `donut ${i}, share ${row} / ${s}`,
    class: `ms-donut ms-${i}`,
    row,
    fg: 'var(--_c)',
    bg: `var(--ms-${s})`,
    threshold: NON_TEXT_THRESHOLD,
  })))),

  // Background utilities, measured on the real class rather than the
  // formula. It's the only way to catch a wiring mistake: a class pointing
  // at the wrong token would produce a wrong ratio here, while the formula
  // taken in isolation would still read correct.
  ...['primary', ...INTENTIONS, 'surface', 'muted'].map((s) => ({
    name: `.ms-bg-${s}`,
    class: `ms-bg-${s}`,
    threshold: TEXT_THRESHOLD,
  })),

  /* The three painted variants, on the reference block. `ms-soft` carries
     its own background; `ms-outline` and `ms-ghost` are transparent, so
     they're measured against the page background they let show through.

     `gradient` is in the list because it's an intent like the other five:
     its four variants derive from `--_i` through the same formulas, so they
     belong in the same sweep rather than in a special case. */
  ...['primary', ...INTENTIONS, 'gradient'].flatMap((i) => [
    { name: `btn solid ${i}`, class: `ms-btn ms-solid ms-${i}`, threshold: TEXT_THRESHOLD },
    { name: `btn soft ${i}`, class: `ms-btn ms-soft ms-${i}`, threshold: TEXT_THRESHOLD },
    { name: `btn outline ${i}`, class: `ms-btn ms-outline ms-${i}`, bg: 'var(--ms-bg)', threshold: TEXT_THRESHOLD },
    { name: `btn ghost ${i}`, class: `ms-btn ms-ghost ms-${i}`, bg: 'var(--ms-bg)', threshold: TEXT_THRESHOLD },
  ]),

  // The alert's own default, a panel: title and icon in the intent's color.
  ...['primary', ...INTENTIONS, 'gradient'].map((i) => (
    { name: `alert ${i}`, class: `ms-alert ms-${i}`, threshold: TEXT_THRESHOLD }
  )),

  /* Hovering a fill: it's a visible state, it holds the same thresholds.
     `gradient` reads its token rather than `--ms-gradient`, which doesn't
     exist: the intent's color IS the ramp's low stop. */
  ...['primary', ...INTENTIONS, 'gradient'].map((i) => {
    const token = i === 'gradient' ? '--ms-gradient-to' : `--ms-${i}`;
    return {
      name: `btn solid ${i} hover`,
      fg: on(token),
      bg: `color-mix(in oklab, oklch(from var(${token}) calc(l + clamp(0, (0.4 - l) * 100, 0.1) - clamp(0, (l - 0.68) * 100, 0.07)) c h) 92%, oklch(from ${on(token)} calc(1 - l) 0 0))`,
      threshold: TEXT_THRESHOLD,
    };
  }),

  /* The ramp's high stop, at rest and hovered. Measured as a formula rather
     than through the class: the ramp lives in `background-image`, and the
     probe reads `background-color` — which on a gradient says nothing about
     what's seen. A failure here means the ramp has drifted past the pivot and
     must be shortened, never that the text should be picked by hand. */
  {
    name: 'gradient ramp high',
    fg: BRAND_TEXT,
    bg: 'var(--ms-gradient-from)',
    threshold: TEXT_THRESHOLD,
  },
  {
    name: 'gradient ramp high hover',
    fg: BRAND_TEXT,
    bg: 'color-mix(in oklab, var(--ms-gradient-from) 86%, var(--ms-text))',
    threshold: TEXT_THRESHOLD,
  },

  /* The far end of the TEXT ramp — `ms-price`, `ms-stat`'s value and
     `ms-step`'s current number, which paint their glyphs with it. The near
     end is `--_i-text` itself, already covered. Measured on both page
     surfaces a figure actually sits on. */
  ...['bg', 'surface'].map((s) => ({
    name: `gradient text far / ${s}`,
    fg: `oklch(from ${GRADIENT_TEXT} calc(l + (var(--ms-i-text-min) - 0.36) * 0.5) c calc(h - 60))`,
    bg: `var(--ms-${s})`,
    threshold: TEXT_THRESHOLD,
  })),
];

// Rebundled from the sources rather than read from dist/: the test must
// never be able to pass against a stale artifact.
const css = bundle({
  filename: 'src/minstyle.css',
  targets: browserslistToTargets(browserslist()),
  exclude: Features.LightDark,
}).code.toString();

const measure = (list) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // One probe per check, all placed BEFORE any reading happens. Mutating an
  // element and reading it back right away returns a stale relative color —
  // a trap that applies here too, not only on mode
  // change.
  const probes = list.map((c) => {
    let node = document.createElement('div');
    if (c.row) {
      const table = document.createElement('table');
      table.className = c.class;
      const body = table.createTBody();
      for (let i = 0; i < 6; i++) body.insertRow().insertCell();
      document.body.append(table);
      node = body.rows[c.row - 1].cells[0];
    } else if (c.class) node.className = c.class;
    if (c.fg) node.style.color = c.fg;

    // The background is carried by a separate probe: on a transparent
    // variant, `background-color` says nothing about what's actually seen.
    const backdrop = document.createElement('div');
    backdrop.style.color = c.bg ?? '';

    document.body.append(node, backdrop);
    return { node, backdrop: c.bg ? backdrop : null };
  });

  // A single forced reflow, after everything is in place.
  void document.body.offsetHeight;

  const read = (computed) => {
    // Without clearRect, fillRect composites over the previous pixel: a
    // translucent color would be measured on top of the previous check.
    ctx.clearRect(0, 0, 1, 1);
    // Sentinel: if the assignment fails, fillStyle keeps its value.
    ctx.fillStyle = 'rgb(1, 2, 3)';
    ctx.fillStyle = computed;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (r === 1 && g === 2 && b === 3) throw new Error(`unreadable color: ${computed}`);
    // A ratio means nothing on a translucent color: what's seen depends on
    // what's underneath, which the probe doesn't know.
    if (a !== 255) throw new Error(`translucent color, ratio not measurable: ${computed}`);
    return [r, g, b];
  };

  const luminance = ([r, g, b]) => {
    const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };

  return list.map((c, n) => {
    const { node, backdrop } = probes[n];
    const style = getComputedStyle(node);
    const pair = [
      read(style.color),
      read(backdrop ? getComputedStyle(backdrop).color : style.backgroundColor),
    ];
    const [a, b] = pair.map(luminance).sort((x, y) => y - x);
    return { ...c, ratio: (a + 0.05) / (b + 0.05) };
  });
};

/* The retheming promise: any brand color, not only ours. 5,832 colors spread
   over sRGB are set as `--ms-primary`, and the text of every painted variant
   is measured at rest and hovered, on the real classes. `ms-text-primary`
   stands for links too: both take the text step. */
const SWEEP = [
  ...['solid', 'soft', 'outline', 'ghost'].flatMap((v) => [
    { name: `any color, ${v}`, class: `ms-btn ms-${v}` },
    { name: `any color, ${v} hover`, class: `ms-btn ms-${v}`, style: 'background-color: var(--_bg-hover)' },
  ]),
  { name: 'any color, ms-bg-primary', class: 'ms-bg-primary' },
  { name: 'any color, text / bg', class: 'ms-text-primary' },
  {
    name: 'any color, text / bg-subtle',
    class: 'ms-text-primary',
    style: 'background-color: var(--ms-bg-subtle)',
  },
];

const sweep = (cases) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const page = getComputedStyle(document.body).backgroundColor;

  // Painted over the page, since two variants are transparent at rest.
  const luminance = (color) => {
    for (const c of [page, color]) {
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
    }
    const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };

  const steps = Array.from({ length: 18 }, (_, i) => i * 15);
  const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `rgb(${r}, ${g}, ${b})`)));
  const worst = cases.map((c) => ({ ...c, ratio: Infinity }));
  const probes = document.createElement('div');
  document.body.append(probes);

  for (let i = 0; i < colors.length; i += 400) {
    const batch = colors.slice(i, i + 400);
    // Fresh nodes for each batch: none is ever mutated then read back.
    probes.innerHTML = batch
      .map((color) => {
        const nodes = cases.map((c) => `<i class="${c.class}" style="${c.style ?? ''}">a</i>`);
        return `<div style="--ms-primary: ${color}">${nodes.join('')}</div>`;
      })
      .join('');
    batch.forEach((color, n) => {
      cases.forEach((c, k) => {
        const style = getComputedStyle(probes.children[n].children[k]);
        const [a, b] = [style.color, style.backgroundColor].map(luminance).sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        if (ratio < worst[k].ratio) worst[k] = { ...c, ratio, color };
      });
    });
  }
  return worst;
};

/* Text laid on an overlay, on the real blocks. The photograph is all white, the
   absolute worst case, and the background is read from a screenshot: an overlay
   is translucent, and the article's is a gradient. This is the check that fixes
   the 65% figure of the two overlays: below it, the promise no longer holds on
   a bright image. */
const OVERLAYS = {
  'hero overlay / white photo': `<section class="ms-hero"><img class="ms-hero-image" alt="" src="%s">
    <div class="ms-hero-overlay"></div><div class="ms-hero-body"><h1 class="ms-hero-title">Title</h1></div></section>`,
  'article overlay / white photo': `<article class="ms-article" style="inline-size: 20rem"><img class="ms-article-image" alt="" src="%s">
    <div class="ms-article-overlay"></div><h3 class="ms-article-title">Title</h3></article>`,
};
const WHITE = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'%3E%3Cpath fill='white' d='M0 0h16v9H0z'/%3E%3C/svg%3E";

const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

async function overlays(page) {
  const results = [];
  for (const [name, html] of Object.entries(OVERLAYS)) {
    await page.setContent(`<style>${css}</style>${html.replace('%s', WHITE)}`);
    await page.evaluate(() => document.images[0].decode());
    const title = page.locator('h1, h3');
    // The same place with the text, then without: its color, and what is behind.
    const shoot = async () => PNG.sync.read(await title.screenshot({ animations: 'disabled' })).data;
    const pixels = (data) => Array.from({ length: data.length / 4 }, (_, i) => luminance([...data.subarray(i * 4, i * 4 + 3)]));
    const text = Math.max(...pixels(await shoot()));
    await page.addStyleTag({ content: 'h1, h3 { color: transparent !important; transition: none }' });
    const behind = Math.max(...pixels(await shoot()));
    results.push({ name, ratio: (text + 0.05) / (behind + 0.05), threshold: TEXT_THRESHOLD });
  }
  return results;
}

const browser = await chromium.launch();
let failures = 0;

for (const mode of ['light', 'dark']) {
  const context = await browser.newContext({ colorScheme: mode });
  const page = await context.newPage();
  await page.setContent(`<style>${css}</style>`);

  const results = await page.evaluate(measure, checks);
  // Transitions off: a fresh node must read its final color.
  await page.addStyleTag({ content: '* { transition: none }' });
  for (const w of await page.evaluate(sweep, SWEEP)) {
    results.push({ ...w, name: `${w.name} (worst: ${w.color})`, threshold: TEXT_THRESHOLD });
  }
  results.push(...await overlays(page));
  await context.close();

  console.log(`\n${mode === 'light' ? 'Light' : 'Dark'} — ${results.length} checks`);
  for (const r of results) {
    const ok = r.ratio >= r.threshold;
    if (!ok) failures++;
    console.log(
      `  ${ok ? '·' : '✗'} ${r.name.padEnd(28)} ${r.ratio.toFixed(2).padStart(6)} : 1   (min ${r.threshold})`,
    );
  }
}

await browser.close();

if (failures > 0) {
  console.error(`\n${failures} check(s) below threshold.`);
  process.exit(1);
}
console.log('\nNo failures.');
