/* Demo page generator.

   The page is a projection of the manifest, never a hand-maintained file:
   that's what guarantees no demo can show stale markup. It serves three
   consumers at once — the validator (every class used must exist), axe-core
   (real markup to audit) and visual regression.

   The table of contents, sections and filter are built from a single list:
   an entry added shows up in all three places, or none. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { AXES, DISABLED_TAGS, MATRIX, allowedWords } from './grammar.mjs';

const MANIFEST = 'dist/minstyle.classes.json';
if (!existsSync(MANIFEST)) {
  console.error(`${MANIFEST} missing. Run "npm run manifest" first.`);
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));

const blocks = manifest.filter((e) => e.kind === 'block' && e.example);
const parts = manifest.filter((e) => e.kind === 'part');
const modifiers = manifest.filter((e) => e.kind === 'modifier');
const utilities = manifest.filter((e) => e.kind === 'utility');

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The manifest is sorted by name; an axis reads in its vocabulary's order —
// xs, sm, md, lg, xl — not alphabetical order.
const wordsForAxis = (axis) =>
  AXES[axis].map((w) => `ms-${w}`).filter((name) => modifiers.some((m) => m.name === name));

/* A block rendered with modifiers: its canonical markup is replayed with the
   block's class replaced by the requested combination. */
const withMods = (block, ...mods) =>
  block.example.replace(`class="${block.name}`, `class="${[block.name, ...mods].join(' ')}`);

/* The same example now appears several times on the page — once per
   modifier shown. Any ids it carries must therefore be rewritten, otherwise
   `ms-field` outputs five `id="ex-mail"`: invalid HTML, `label` pointing at
   the wrong field, and an axe-core violation. The list covers attributes
   that point at an id, not those that merely carry meaning. */
let n = 0;
const uniqueIds = (html) => {
  if (!/\sid="/.test(html)) return html;
  // A single suffix per example: `for` must keep pointing at its `id`.
  const suffix = ++n;
  return html.replace(
    /\s(id|for|popovertarget|commandfor|aria-describedby|aria-labelledby)="([^"]+)"/g,
    ` $1="$2-${suffix}"`,
  );
};

/* ---- The three display building blocks.

   `renderCase` carries the `data-nom` attribute: that's what the filter
   works on, and it holds the words the case will be found by. The markup is
   collapsed — it clutters the visual reading, which is the page's purpose. */

const renderCase = (title, keywords, html, note = '', extra = '') => `
<article class="demo-cas" data-nom="${keywords}">
  <h3 class="demo-titre"><code>${title}</code></h3>
  ${note ? `<p class="ms-text-muted demo-note">${note}</p>` : ''}
  <div class="demo-rendu">${html}</div>
  <details class="demo-code">
    <summary>Markup</summary>
    <pre tabindex="0"><code>${escapeHtml(html)}</code></pre>
  </details>
  ${extra}
</article>`;

/* An axis specimen: the render, and under it the class that produced it.
   Without this label you'd have to unfold the markup to know what you're
   looking at. */
const specimen = (label, html) =>
  `<div class="demo-specimen">${html}<code class="demo-etiquette">${label}</code></div>`;

const section = (id, title, body, intro = '') => ({
  id,
  title,
  html: `<section class="demo-section" id="${id}">
<h2>${title}</h2>
${intro ? `<p class="ms-text-muted">${intro}</p>` : ''}
${body}
</section>`,
});

/* ---- Content.

   The base layer has no classes, so no manifest entry: it would never make
   it into the demo, the axe-core audit, or visual regression. It's the only
   hand-written markup in this file, and it carries no class — inventing
   `ms-h1` or `ms-link` is an MS001 error. */
const BASE = `<p>A paragraph with a <a href="#contenu">link</a>, some <strong>bold</strong>,
some <code>inline code</code>, an <kbd>Esc</kbd> key, some <mark>highlighted text</mark>,
a <abbr title="Cascading Style Sheets">CSS</abbr> acronym and a <small>fine-print aside</small>.</p>
<ul><li>First point</li><li>Second point</li></ul>
<hr>
<figure><figcaption>A figure caption.</figcaption></figure>`;

/* What the generated cases can't reach: the native controls `ms-field` draws,
   and the only data attribute. Neither is a class, so neither has an entry. */
const SEARCH_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';
const CONTROLS = [
  renderCase(
    'ms-field-group',
    'ms-field ms-field-group icon prefix unit button',
    `<div class="ms-field"><label for="ex-search">Search</label>
<div class="ms-field-group">${SEARCH_ICON}<input id="ex-search" type="search" placeholder="Invoice, client…"><button class="ms-btn ms-soft ms-xs" type="button">Go</button></div></div>
<div class="ms-field"><label for="ex-site">Site</label>
<div class="ms-field-group"><span>https://</span><input id="ex-site" type="text" value="minstyle.io"></div></div>`,
  ),
  renderCase(
    'type="range"',
    'ms-field range slider',
    '<div class="ms-field"><label for="ex-volume">Volume</label><input id="ex-volume" type="range" value="60"></div>',
  ),
  renderCase(
    'type="file"',
    'ms-field file upload',
    '<div class="ms-field"><label for="ex-file">Attachment</label><input id="ex-file" type="file"></div>',
  ),
  renderCase(
    'data-ms-tooltip',
    'tooltip attribute',
    `<button class="ms-btn ms-outline ms-px-0" type="button" data-ms-tooltip="Search" aria-label="Search">${SEARCH_ICON}</button>`,
  ),
].join('\n');

const FAMILIES = [
  ['element', 'element', 'Elements', 'The node alone is a complete render. No required part.'],
  ['component', 'component', 'Components', 'At least one required part, or an imposed tag structure.'],
  ['layout', 'layout', 'Layout', 'They place. They signal nothing: no intent, no variant.'],
];

/* Each axis is rendered on a block that actually carries it, otherwise it
   never enters the axe-core audit. `ms-btn` is the grammar's reference
   and carries six of the eight axes; Orientation means
   nothing on a button, it's shown on an alert instead. */
const BLOCK_BY_AXIS = { Orientation: 'ms-alert' };
const blockFor = (axis) => blocks.find((b) => b.name === (BLOCK_BY_AXIS[axis] ?? 'ms-btn'));

/* The demo can't show what the validator rejects: `ms-disabled` on a tag
   that carries the native attribute is an MS005b error. CI validates this
   page, so the exclusion is derived from the tag, never enumerated. */
const allowed = (b, modifier) =>
  modifier !== 'ms-disabled' ||
  !DISABLED_TAGS.has(b.example.match(/^<([a-z]+)/)?.[1] ?? '');

/* ---- What a block accepts, shown rather than claimed.

   The framework's promise is "the same vocabulary on every block". A page
   that only shows each block in its default state doesn't demonstrate that —
   it asks you to take it on faith. So every block carries the two axes that
   read at a glance — Intent and Variant — over the exact subset the
   matrix grants it.

   Size, Shape, State and Density aren't replayed block by block: their full
   vocabulary is already shown in the "The eight axes" section, and repeating
   it twenty-four times would triple the page's length for nothing new. The
   "Axes" line below lists them, subsets included. */
const SHOWN_AXES = ['Intent', 'Variant'];

/* Two blocks paint nothing from intent alone, and a naive row would show
   five rigorously identical specimens — the page would demonstrate the
   opposite of what it claims. That's not a flaw in the blocks: a banner
   without a variant is a neutral bar, and a switch's
   intent is by definition the color of its active position. So the boost is
   spelled out on screen, not hidden. */
const BOOST = {
  'ms-hero': {
    // `ms-soft` beats `ms-gradient` at equal specificity (axes.css) — pairing
    // them here would demo the one intent whose word paints nothing.
    html: (b, m) => withMods(b, m, m === 'ms-gradient' ? 'ms-solid' : 'ms-soft'),
    note: 'on <code>ms-soft</code>: without a variant, a banner is a neutral bar.',
  },
  'ms-switch': {
    html: (b, m) => withMods(b, m).replace('<input ', '<input checked '),
    note: 'in the active state: it\'s the only one intent colors.',
  },
};

const axisRow = (b, axis) => {
  const words = allowedWords(b.name, axis).filter((w) => allowed(b, `ms-${w}`));
  if (!words.length) return '';
  const boost = axis === 'Intent' ? BOOST[b.name] : null;
  const render = (w) => (boost ? boost.html(b, `ms-${w}`) : withMods(b, `ms-${w}`));
  return `<p class="demo-axe">${axis}${
    boost ? ` <span class="demo-sous-note">— ${boost.note}</span>` : ''
  }</p>
<div class="demo-rendu demo-specimens">
${words.map((w) => specimen(`ms-${w}`, uniqueIds(render(w)))).join('\n')}
</div>`;
};

/* A block's header line: what it accepts, and what it contains. Both fit on
   one line because the matrix is read, not copied. */
const header = (b, parts) => {
  const axes = Object.keys(AXES)
    .filter((axis) => allowedWords(b.name, axis).length)
    .map((axis) => {
      const words = allowedWords(b.name, axis);
      const full = words.length === AXES[axis].length;
      return full ? axis : `${axis} <span class="demo-sous">(${words.join(' ')})</span>`;
    });
  return [
    axes.length ? `Axes: ${axes.join(' · ')}` : 'No axis.',
    parts.length ? `Parts: <code>${parts.join('</code> <code>')}</code>` : '',
  ]
    .filter(Boolean)
    .join('<br>');
};

const familyOf = (u) => u.name.slice(3).split('-')[0];
const byFamily = utilities.reduce((acc, u) => {
  (acc[familyOf(u)] ??= []).push(u.name);
  return acc;
}, {});

const SECTIONS = [
  section(
    'base',
    'Base layer',
    renderCase('no class at all', 'base text link code kbd mark list', BASE),
    'Styled by element selector. Inventing <code>ms-h1</code> or <code>ms-link</code> is an MS001 error.',
  ),

  section(
    'controls',
    'Native controls and tooltip',
    CONTROLS,
    'Drawn from the element or the attribute: no class to learn beyond <code>ms-field-group</code>.',
  ),

  ...FAMILIES.map(([key, id, title, intro]) =>
    section(
      id,
      title,
      blocks
        .filter((b) => b.family === key)
        .map((b) => {
          const p = parts.filter((x) => x.name.startsWith(`${b.name}-`)).map((x) => x.name);
          /* The filter searches what's on screen: the block's name, its
             parts, and the words it accepts. Searching "outline" must bring
             back the eleven blocks that carry it, not zero. */
          const words = Object.keys(MATRIX[b.name]).flatMap((axis) => [
            axis.toLowerCase(),
            ...allowedWords(b.name, axis).map((w) => `ms-${w}`),
          ]);
          return renderCase(
            b.name,
            [b.name, ...p, ...words].join(' '),
            b.example,
            header(b, p),
            SHOWN_AXES.map((axis) => axisRow(b, axis)).join('\n'),
          );
        })
        .join('\n'),
      intro,
    ),
  ),

  section(
    'axes',
    'The eight axes',
    Object.keys(AXES)
      .map((axis) => {
        const b = blockFor(axis);
        const html = wordsForAxis(axis)
          .filter((m) => allowed(b, m))
          .map((m) => specimen(m, withMods(b, m)))
          .join('\n');
        return `<div class="demo-cas" data-nom="axis ${axis.toLowerCase()} ${wordsForAxis(axis).join(' ')}">
<h3 class="demo-titre">${axis}</h3>
<div class="demo-rendu demo-specimens">${html}</div>
</div>`;
      })
      .join('\n'),
    'Same vocabulary on every block. That\'s what makes the API derivable rather than memorized.',
  ),

  section(
    'utilities',
    'Utilities',
    Object.entries(byFamily)
      .map(
        ([f, names]) => `<div class="demo-cas" data-nom="utility ${f} ${names.join(' ')}">
<h3 class="demo-titre"><code>ms-${f}-*</code> <span class="ms-badge ms-sm ms-soft">${names.length}</span></h3>
<p class="demo-chips">${names.map((n) => `<code>${n}</code>`).join('')}</p>
</div>`,
      )
      .join('\n'),
    `${utilities.length} classes, ${Object.keys(byFamily).length} families. Finite, enumerable vocabulary: that's what makes the validator exhaustive.`,
  ),
];

const toc = SECTIONS.map(
  (s) => `<li><a class="ms-menu-link" href="#${s.id}">${s.title}</a></li>`,
).join('\n');

/* ---- Page-specific dressing.

   The framework provides neither a sticky table of contents nor a preview
   panel: those are documentation furniture, not components. Writing them
   here rather than in src/ avoids billing the consumer for what only serves
   us.

   These rules size the blocks they frame, they never restyle them: no
   color, no border laid on an `ms-` class. */
const STYLES = `<style>
.demo-bar-fin .ms-field { inline-size: 12rem; }
.demo-header { position: sticky; inset-block-start: 0; z-index: 2;
  border-block-end: var(--ms-border-width) solid var(--ms-border);
  background-color: var(--ms-surface); }
.demo-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ms-space-3);
  padding-block: var(--ms-space-3); }
.demo-bar-fin { display: flex; align-items: center; gap: var(--ms-space-3);
  margin-inline-start: auto; }
.demo-layout { display: grid; gap: var(--ms-space-8); align-items: start;
  padding-block: var(--ms-space-6); }
@media (width >= 60rem) { .demo-layout { grid-template-columns: 12rem 1fr; } }
/* Sticky only when it's a column. On a row, it would need a background so
   content doesn't scroll through it — and a six-link bar stuck under the
   header would eat a quarter of a phone screen. So it scrolls with the
   page. */
@media (width >= 60rem) {
  .demo-nav { position: sticky; inset-block-start: 4.5rem; }
  .demo-nav ul { flex-direction: column; }
}
@media (width < 60rem) {
  .demo-nav { padding-block-end: var(--ms-space-4);
    border-block-end: var(--ms-border-width) solid var(--ms-border); }
}
.demo-nav ul { display: flex; flex-wrap: wrap; gap: var(--ms-space-1);
  margin: 0; padding: 0; list-style: none; }
.demo-section { margin-block-end: var(--ms-space-8); scroll-margin-block-start: 5rem; }
.demo-cas { margin-block: var(--ms-space-6); }
.demo-titre { font-size: var(--ms-text-md); margin-block: 0 var(--ms-space-2); }
.demo-note { font-size: var(--ms-text-sm); margin-block: 0 var(--ms-space-2); }
.demo-rendu { padding: var(--ms-space-5);
  border: var(--ms-border-width) solid var(--ms-border);
  border-radius: var(--ms-radius-lg); background-color: var(--ms-surface); }
.demo-rendu > * { margin-block: 0; }
.demo-rendu > .ms-field + .ms-field { margin-block-start: var(--ms-space-4); }
/* A 16:9 example image is 576px tall on a 1024px frame: it swallows the
   section. We cap the space it gets — the block already sets object-fit, so
   it's cropped, not distorted. */
.demo-rendu img { max-block-size: 11rem; }
/* stretch, not start: without it the columns take the height of their
   render, and the labels descend in a staircase as soon as two blocks
   differ. */
.demo-specimens { display: flex; flex-wrap: wrap; gap: var(--ms-space-4); align-items: stretch; }
.demo-specimen { display: flex; flex-direction: column; gap: var(--ms-space-2);
  align-items: start; justify-content: space-between; max-inline-size: 100%; }
.demo-etiquette { color: var(--ms-text-muted); font-size: var(--ms-text-xs); }
.demo-axe { margin-block: var(--ms-space-4) var(--ms-space-2); font-size: var(--ms-text-sm);
  font-weight: var(--ms-weight-medium); }
.demo-sous { color: var(--ms-text-muted); font-family: var(--ms-font-mono);
  font-size: var(--ms-text-xs); }
.demo-sous-note { color: var(--ms-text-muted); font-weight: var(--ms-weight-normal); }
/* Two blocks whose natural width is the page's own: stacked, their five
   intents add up to a thousand pixels of scrolling. Tiled, they compare. */
.demo-specimen:has(.ms-hero), .demo-specimen:has(.ms-menu) { flex: 1 1 18rem; }
/* A size container has no width of its own: it takes its specimen's. */
.demo-specimen > .ms-menu { align-self: stretch; }
.demo-specimen:has(.ms-progress) { min-inline-size: 7rem; }
/* A chart's month labels are nowrap; below ~18rem two of them collide,
   since the origin label pins to the leading edge with zero width to its
   own segment (see ms-line/ms-bar in elements.css). */
.demo-specimen:has(.ms-line), .demo-specimen:has(.ms-bar) { flex: 1 1 18rem; }
.demo-specimen > * { margin-block: 0; }
/* An article thumbnail lives in a grid track, never at the full 1024px
   width: at full width its image becomes a strip, and the block gets judged
   on a proportion it will never have anywhere else. */
.demo-rendu > .ms-article { max-inline-size: 24rem; }
.demo-code { margin-block-start: var(--ms-space-2); font-size: var(--ms-text-sm); }
.demo-code summary { color: var(--ms-text-muted); cursor: pointer; }
.demo-code pre { margin-block: var(--ms-space-2) 0; }
.demo-chips { display: flex; flex-wrap: wrap; gap: var(--ms-space-1); margin-block: 0; }
.demo-chips code { font-size: var(--ms-text-xs); }
/* The hidden attribute is enough everywhere except the table-of-contents
   entries: ms-menu-link sets display:inline-flex, which beats the agent's. */
.demo-nav a[hidden] { display: none; }
</style>`;

/* ---- Page-specific behavior — never the framework's, whose non-goal #1 is
   "zero runtime JavaScript".

   Theme toggle: until touched, `data-ms-theme` stays absent and the page
   follows the OS — dark-mode level 1. The first click sets the override,
   level 2. The `matchMedia` listener only keeps the switch from showing the
   opposite of what's painted when the OS flips without an override.

   Filter: it hides cases, it never fabricates any. An emptied section hides
   along with its table-of-contents entry, so no orphaned heading is left
   behind. */
const BEHAVIOR = `<script>
const root = document.documentElement;
const toggle = document.getElementById('theme-toggle');
const dark = matchMedia('(prefers-color-scheme: dark)');
toggle.checked = dark.matches;
toggle.addEventListener('change', () => {
  root.dataset.msTheme = toggle.checked ? 'dark' : 'light';
});
dark.addEventListener('change', (e) => {
  if (!root.dataset.msTheme) toggle.checked = e.matches;
});

const field = document.getElementById('filter');
const sections = [...document.querySelectorAll('.demo-section')];
const counter = document.getElementById('count');
field.addEventListener('input', () => {
  const q = field.value.trim().toLowerCase();
  let shown = 0;
  for (const s of sections) {
    let visible = 0;
    for (const c of s.querySelectorAll('.demo-cas')) {
      const ok = !q || c.dataset.nom.includes(q);
      c.hidden = !ok;
      if (ok) visible++;
    }
    s.hidden = visible === 0;
    document.querySelector('a[href="#' + s.id + '"]').hidden = visible === 0;
    shown += visible;
  }
  counter.textContent = q ? shown + ' result(s)' : '';
  // Without this line, a filter with no match leaves nothing but a blank
  // page: the counter sits in the header, out of view.
  document.getElementById('empty').hidden = shown > 0;
  document.getElementById('empty').textContent = 'No class contains "' + q + '".';
});
</script>`;

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>minstyle.io — demo</title>
<link rel="stylesheet" href="./minstyle.css">
${STYLES}
</head>
<body>
<header class="demo-header">
<div class="ms-container ms-lg demo-bar">
<strong>minstyle.io</strong>
<span class="ms-badge ms-sm ms-soft">${manifest.length} classes</span>
<span class="ms-text-muted" id="count"></span>
<div class="demo-bar-fin">
<div class="ms-field ms-sm">
<label class="ms-sr-only" for="filter">Filter</label>
<input id="filter" type="search" placeholder="Filter…">
</div>
<label for="theme-toggle">Dark</label>
<input class="ms-switch" type="checkbox" id="theme-toggle">
</div>
</div>
</header>

<div class="ms-container ms-lg demo-layout">
<nav class="demo-nav" aria-label="Table of contents">
<ul>
${toc}
</ul>
</nav>

<main id="contenu">
<p class="ms-text-muted">Page generated from <code>dist/minstyle.classes.json</code>. Do not edit.</p>
<p class="ms-text-muted" id="empty" hidden></p>
${SECTIONS.map((s) => s.html).join('\n')}
</main>
</div>

<footer class="ms-footer">
<div class="ms-container ms-lg">
<p>${blocks.length} blocks · ${parts.length} parts · ${modifiers.length} modifiers · ${utilities.length} utilities</p>
</div>
</footer>
${BEHAVIOR}
</body>
</html>
`;

writeFileSync('dist/demo.html', page);
console.log(`dist/demo.html  ${SECTIONS.length} sections, ${blocks.length} blocks`);
