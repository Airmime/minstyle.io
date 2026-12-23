/* The only tooling knowledge that can't be expressed in CSS.
   Everything else — which classes exist, which parts a block has — is read
   from the AST by manifest.mjs. All that's kept here is what a stylesheet
   can't say: which axis a word belongs to, and what a V2 class became.

   Source: GRAMMAR.md §3 (closed vocabulary, frozen by R5) and §8. */

export const AXES = {
  Intent: ['primary', 'success', 'warning', 'danger', 'info', 'gradient'],
  Size: ['xs', 'sm', 'md', 'lg', 'xl'],
  Variant: ['solid', 'outline', 'soft', 'ghost'],
  Shape: ['sharp', 'rounded', 'pill'],
  State: ['active', 'disabled', 'loading'],
  Width: ['block'],
  Density: ['cozy', 'compact'],
  Orientation: ['stacked', 'inline'],
};

/** word → axis name. 26 entries. */
export const AXIS_OF = new Map(
  Object.entries(AXES).flatMap(([axis, words]) => words.map((w) => [w, axis])),
);

/* The block x axes matrix — GRAMMAR.md §4.1, transcribed word for word.
   An absent axis means "not applicable"; `true` means "the whole vocabulary",
   an array means the subset noted ⊂ in the document.

   Two modifiers deliberately escape the table, and so don't appear in it:
   `ms-disabled`, which applies to any node, and density, which is inherited —
   the Density column says "the block reacts", never "density stops here".

   This is the data the tooling was missing: without it, a demo page can only
   show a block in its default state, and MS005 can't be written.

   `gradient` — added 2026-08-17 under §11.2 — joined the Intent axis, and
   this table did not move by a single character: every block carrying Intent
   carries it in full, so the word reached all eighteen of them for free.
   That's the property an axis is supposed to have, and it's the reason the
   word belongs here rather than in Variant, where it would have needed a
   subset spelled out on nearly every line. */
export const MATRIX = {
  'ms-btn': { Intent: true, Size: true, Variant: true, Shape: true, State: true, Width: true, Density: true },
  'ms-badge': { Intent: true, Size: true, Variant: true, Shape: true, State: ['active'], Density: true },
  'ms-alert': { Intent: true, Size: true, Variant: ['solid', 'outline', 'soft'], Shape: true, Density: true, Orientation: true },
  'ms-switch': { Intent: true, Size: true },
  'ms-skeleton': { Size: true, Shape: true },
  'ms-avatar': { Size: true, Variant: ['outline'], Shape: true },
  'ms-quote': { Intent: true, Size: true, Variant: ['outline', 'soft', 'ghost'], Shape: true },
  'ms-progress': { Intent: true, Size: true, Variant: ['solid', 'soft'], Shape: true },
  'ms-spinner': { Intent: true, Size: true },
  'ms-card': { Intent: true, Size: true, Variant: ['solid', 'outline', 'soft'], Shape: true, Density: true, Orientation: true },
  'ms-table': { Size: true, Variant: ['outline'], Density: true },
  'ms-menu': { Size: true, Variant: ['solid', 'ghost'], Density: true, Orientation: true },
  'ms-field': { Intent: true, Size: true, Shape: true, Density: true, Orientation: true },
  'ms-user': { Size: true, Variant: ['solid', 'outline', 'ghost'], Shape: true, Density: true, Orientation: true },
  'ms-hero': { Intent: true, Size: true, Variant: ['solid', 'soft'], Density: true },
  'ms-tab': { Size: true, Variant: true, Width: true, Density: true, Orientation: true },
  'ms-breadcrumb': { Size: true, Variant: ['outline', 'soft', 'ghost'], Shape: true, Density: true },
  'ms-pagination': { Intent: true, Size: true, Variant: ['solid', 'outline', 'ghost'], Shape: true, Density: true },
  'ms-dropdown': { Size: true, Shape: true },
  'ms-article': { Size: true, Variant: ['outline', 'ghost'], Shape: true, Density: true, Orientation: true },
  'ms-browser': { Size: true, Shape: true },
  /* Shape doesn't apply to `ms-mobile`: the case's corner radius quotes the
     device, it doesn't dress the block. Added 2026-08-13. */
  'ms-mobile': { Size: true },
  'ms-container': { Size: true },
  'ms-grid': {},
  'ms-footer': { Size: true, Density: true },

  /* The 9 product blocks — GRAMMAR.md §4.2, added 2026-08-13. None of them
     needed a single extra vocabulary word: the 25 modifiers are enough to
     describe all nine, which is the check that the grammar holds under
     growth. */
  'ms-accordion': { Size: true, Variant: ['solid', 'outline', 'ghost'], Shape: true, Density: true },
  'ms-price': { Intent: true, Size: true },
  'ms-gauge': { Intent: true, Size: true },
  'ms-empty': { Size: true, Variant: ['outline', 'ghost'], Shape: true, Density: true },
  'ms-line': { Intent: true, Size: true },
  'ms-stat': { Intent: true, Size: true, Variant: ['solid', 'outline', 'soft'], Shape: true, Density: true, Orientation: true },
  'ms-step': { Intent: true, Size: true, Variant: ['solid', 'outline', 'ghost'], Density: true, Orientation: true },
  'ms-rating': { Intent: true, Size: true },
  'ms-shell': { Size: true, Density: true },

  /* Second chart form — GRAMMAR.md §11.7, added 2026-08-13. Same matrix as
     ms-line: a value normalized per category, no appearance axis besides
     Intent and Size. */
  'ms-bar': { Intent: true, Size: true },

  /* Three more blocks — competitive review of 2026-08-13, GRAMMAR.md §4.2.4
     and §12.3 (PT-31/32/34). Still the same 25 words: none of them needed
     new vocabulary. */
  'ms-divider': { Size: true, Density: true, Orientation: true },
  'ms-list': { Size: true, Variant: ['solid', 'outline', 'ghost'], Shape: true, Density: true, Orientation: true },
  'ms-code': { Size: true, Shape: true },
};

/** The words of an axis a block actually accepts. Empty array if the axis
    doesn't apply to this block. */
export const allowedWords = (block, axis) => {
  const allowed = MATRIX[block]?.[axis];
  if (!allowed) return [];
  return allowed === true ? AXES[axis] : AXES[axis].filter((w) => allowed.includes(w));
};

/* The 28 utility families — GRAMMAR.md §6. Spacing prefixes count
   separately: the validator resolves them independently (§2.3). */
const SPACING = ['0', '1', '2', '3', '4', '5', '6', '7', '8'];

export const UTILITY_FAMILIES = {
  col: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'],
  bg: ['primary', 'success', 'warning', 'danger', 'info', 'surface', 'muted'],
  text: ['primary', 'success', 'warning', 'danger', 'info', 'muted', 'start', 'center', 'end'],
  d: ['none', 'block', 'inline', 'inline-block', 'flex', 'grid'],
  flex: ['row', 'col', 'wrap', 'nowrap', 'grow-1'],
  items: ['start', 'center', 'end', 'baseline', 'stretch'],
  justify: ['start', 'center', 'end', 'between', 'around', 'evenly'],
  gap: SPACING,
  m: SPACING, mt: SPACING, mb: SPACING, ms: SPACING,
  me: SPACING, mx: [...SPACING, 'auto'], my: SPACING,
  p: SPACING, pt: SPACING, pb: SPACING, ps: SPACING,
  pe: SPACING, px: SPACING, py: SPACING,
  w: ['auto', 'full'],
  pos: ['static', 'relative', 'absolute', 'fixed', 'sticky'],
  pin: ['top', 'bottom', 'start', 'end'],
  shadow: ['none', 'sm', 'md', 'lg'],
  sr: ['only'],
  icon: ['x', 'menu', 'chevron-down'],
  /* Two registers — GRAMMAR.md §6. The first three are literal and not
     themed: they quote the buttons of a macOS window in `ms-browser`, and
     repainting them to the theme would destroy the quote. The next six are
     themed like the rest of the framework. */
  dot: ['red', 'yellow', 'green', 'primary', 'success', 'warning', 'danger', 'info', 'muted'],
};

/* One line per utility family, for the manifest's `description`. Logical
   properties are the reason this table exists: `ms-ps-3` and `ms-pe-3` are
   indistinguishable from the name alone, and that pair is where a model
   guesses wrong most often. The value is left out — it's already in the
   class name, and repeating it would mean 9 near-identical strings. */
export const UTILITY_DESCRIPTIONS = {
  col: 'Column span on the 12-column grid.',
  bg: 'Background color.',
  text: 'Text color, or text alignment.',
  d: 'Display.',
  flex: 'Flex direction, wrapping and growth.',
  items: 'Cross-axis alignment (`align-items`).',
  justify: 'Main-axis distribution (`justify-content`).',
  gap: 'Gap between grid or flex children.',
  m: 'Margin on all sides.',
  mt: 'Margin, block start (top).',
  mb: 'Margin, block end (bottom).',
  ms: 'Margin, inline start (left in a left-to-right document).',
  me: 'Margin, inline end (right in a left-to-right document).',
  mx: 'Margin, both inline sides.',
  my: 'Margin, both block sides.',
  p: 'Padding on all sides.',
  pt: 'Padding, block start (top).',
  pb: 'Padding, block end (bottom).',
  ps: 'Padding, inline start (left in a left-to-right document).',
  pe: 'Padding, inline end (right in a left-to-right document).',
  px: 'Padding, both inline sides.',
  py: 'Padding, both block sides.',
  w: 'Width.',
  pos: 'Positioning scheme.',
  pin: 'Which edge a positioned element sticks to.',
  shadow: 'Elevation shadow.',
  sr: 'Visible to screen readers only.',
  icon: 'An inline icon, drawn in CSS.',
  dot: 'A small colored dot.',
};

/* Names a model produces spontaneously that never existed — GRAMMAR.md
   §10.1. Distinct from V2: these aren't renames, hence MS001 and not MS002.
   Levenshtein distance wouldn't catch them ("ms-sidebar" is nowhere near
   three edits from anything), hence the table.

   This is the most cost-effective structure in the tooling for the agent
   layer: every row turns a silent failure into a message that points
   somewhere useful. */
export const ALIAS = new Map([
  ['ms-chart', '"ms-line"'],
  ['ms-graph', '"ms-line"'],
  ['ms-sparkline', '"ms-line"'],
  ['ms-barchart', '"ms-bar"'],
  ['ms-histogram', '"ms-bar"'],
  ['ms-columnchart', '"ms-bar"'],
  ['ms-timeline', '"ms-step ms-stacked"'],
  ['ms-steps', '"ms-step"'],
  ['ms-pricing', '"ms-card" with a "ms-price" for the amount'],
  ['ms-plan', '"ms-card" with a "ms-price" for the amount'],
  ['ms-faq', '"ms-accordion"'],
  ['ms-collapse', '"ms-accordion"'],
  ['ms-disclosure', '"ms-accordion"'],
  ['ms-sidebar', '"ms-shell" with a "ms-shell-side"'],
  ['ms-drawer', '"ms-shell" with a "ms-shell-side"'],
  ['ms-offcanvas', '"ms-shell" with a "ms-shell-side"'],
  ['ms-layout', '"ms-shell", or "ms-grid" for a grid'],
  ['ms-kpi', '"ms-stat"'],
  ['ms-metric', '"ms-stat"'],
  ['ms-radial', '"ms-gauge"'],
  ['ms-donut', '"ms-gauge"'],
  ['ms-progress-circle', '"ms-gauge"'],
  ['ms-stars', '"ms-rating"'],
  ['ms-review', '"ms-rating"'],
  ['ms-phone', '"ms-mobile" with a "ms-mobile-content"'],
  ['ms-device', '"ms-mobile", or "ms-browser" for a window'],
  ['ms-iphone', '"ms-mobile" with a "ms-mobile-content"'],
  ['ms-blank', '"ms-empty"'],
  ['ms-placeholder', '"ms-empty"'],
  ['ms-no-data', '"ms-empty"'],
]);

/* Renamed or removed V2 classes — GRAMMAR.md §8.1. Dedicated message, never
   a distance-based suggestion: the replacement is known. */
export const V2 = new Map([
  ['ms-action', '"ms-success", "ms-warning", "ms-danger" or "ms-info" depending on meaning'],
  ['ms-action2', '"ms-success", "ms-warning", "ms-danger" or "ms-info" depending on meaning'],
  ['ms-secondary', '"ms-outline" — a visual rank belongs to the Variant axis, not Intent'],
  ['ms-neutral', '"ms-outline" or "ms-soft" — the Intent axis has only 5 semantic values'],
  ['ms-small', '"ms-sm"'],
  ['ms-medium', '"ms-md"'],
  ['ms-large', '"ms-lg"'],
  ['ms-btn-active', '"ms-active"'],
  ['ms-label-active', '"ms-active"'],
  ['ms-fullwidth', '"ms-block" on a block, "ms-w-full" as a utility'],
  ['ms-fill', '"ms-solid"'],
  ['ms-light', '"ms-soft"'],
  ['ms-border', '"ms-outline"'],
  ['ms-borderless', '"ms-ghost"'],
  ['ms-underline', '"ms-ghost"'],
  ['ms-striped', 'removed — scope limited to a single component. Replacement: tbody tr:nth-child(even)'],
  ['ms-center', '"ms-text-center"'],
  ['ms-half-screen', '"ms-xl"'],
  ['ms-full-screen', 'removed — scope limited to a single component. Replacement: min-height: 100dvh'],
  ['ms-background', '"ms-soft"'],
  ['ms-autowidth', '"ms-w-auto"'],
  ['ms-on', '"ms-bg-success"'],
  ['ms-out', '"ms-bg-warning"'],
  ['ms-off', '"ms-bg-muted"'],
  ['ms-flush', 'removed — scope limited to a single component. Replacement: ms-p-0 on the part'],
  ['ms-posision-static', '"ms-pos-static"'],
  ['ms-posision-relative', '"ms-pos-relative"'],
  ['ms-posision-absolute', '"ms-pos-absolute"'],
  ['ms-posision-fixed', '"ms-pos-fixed"'],
  ['ms-user-pined', '"ms-user-pinned"'],
  ['ms-user-info', '"ms-user-title" and "ms-user-meta" — "info" is a word from the Intent axis'],
]);

/* MS007 — unprefixed classes inherited from _browser.scss. */
export const UNPREFIXED = new Map([
  ['red', 'ms-dot-red'],
  ['yellow', 'ms-dot-yellow'],
  ['green', 'ms-dot-green'],
]);

/* What a stylesheet can't say, second batch — GRAMMAR.md §4.3 and §2.6.
   `required` on a part isn't expressible in CSS, and a block's family is
   derived from it: element = no required part, component = at least one,
   layout = neither status nor appearance of its own.
   Only `layout` stays enumerated: nothing in the CSS distinguishes a layout
   container from an element. The three names are frozen by GRAMMAR.md §4.1. */
export const REQUIRED_PARTS = new Set([
  'ms-card-body',
  'ms-menu-list',
  'ms-menu-link',
  'ms-tab-link',
  'ms-breadcrumb-link',
  'ms-pagination-link',
  'ms-dropdown-toggle',
  'ms-dropdown-menu',
  'ms-user-title',
  'ms-user-content',
  'ms-hero-body',
  'ms-article-title',
  'ms-article-text',
  'ms-browser-bar',
  'ms-browser-content',
  'ms-mobile-content',
  'ms-stat-value',
  'ms-step-item',
  'ms-shell-main',
  'ms-code-content',
]);

export const LAYOUT = new Set(['ms-container', 'ms-grid', 'ms-footer', 'ms-shell']);

/* One sentence per block: what it's for, so a model can pick between two
   blocks that look alike. It answers "which one", never "what does it look
   like" — appearance is the axes' job, and the manifest appends the accepted
   axes to each of these sentences rather than restating them here. */
export const DESCRIPTIONS = new Map([
  ['ms-btn', 'An action. `<button>` for a command, `<a>` for a destination.'],
  ['ms-badge', 'A short static label: a count, a state, a tag.'],
  ['ms-alert', 'A short message about the state of the page, or about the last action.'],
  ['ms-switch', 'A binary setting that applies immediately. Native checkbox.'],
  ['ms-skeleton', 'A placeholder holding the shape of content still loading.'],
  ['ms-avatar', 'A person, as initials or an image, with an optional status dot.'],
  ['ms-quote', 'A quotation set apart from the running text.'],
  ['ms-progress', 'How far a task of known length has got. Native `<progress>`.'],
  ['ms-spinner', 'Work in progress, of unknown duration.'],
  ['ms-card', 'A self-contained block of related content.'],
  ['ms-table', 'Tabular data.'],
  ['ms-menu', 'Site navigation: brand, links, and a toggle on small screens.'],
  ['ms-field', 'One form control with its label and hint. Validates via `:user-invalid`.'],
  ['ms-user', 'A person, with their handle, bio and metadata.'],
  ['ms-hero', 'The opening block of a page: headline, pitch, call to action.'],
  ['ms-tab', 'Sibling panels, one visible at a time.'],
  ['ms-breadcrumb', 'The path back up from the current page.'],
  ['ms-pagination', 'Numbered navigation across pages of results.'],
  ['ms-dropdown', 'A menu revealed on demand. Built on the popover API, no JavaScript.'],
  ['ms-article', 'A preview of a piece of content: image, title, excerpt, metadata.'],
  ['ms-browser', 'Frames a screenshot in a browser window.'],
  ['ms-mobile', 'Frames a screenshot in a phone case.'],
  ['ms-container', 'Centers content and bounds its width.'],
  ['ms-grid', 'Twelve-column grid. Children carry `ms-col-*`.'],
  ['ms-footer', 'The page footer: brand, link columns, legal line.'],
  ['ms-accordion', 'Disclosure panels; a shared `name` keeps one open at a time.'],
  ['ms-price', 'A price, with its unit or period set smaller.'],
  ['ms-gauge', 'A single ratio, drawn as a dial. Value in `--ms-value`, 0 to 1.'],
  ['ms-empty', 'A placeholder for a list, table or view with nothing in it yet.'],
  ['ms-line', 'A line chart drawn from a `<table>`. Each row carries `--ms-from` and `--ms-to`.'],
  ['ms-stat', 'One number, and what it measures.'],
  ['ms-step', 'An ordered sequence of stages, the current one marked `aria-current`.'],
  ['ms-rating', 'A score out of five, drawn as stars. Value in `--ms-value`, 0 to 1.'],
  ['ms-shell', 'Application frame: top bar, side navigation, main region.'],
  ['ms-bar', 'A bar chart drawn from a `<table>`. Each cell carries `--ms-value`.'],
  ['ms-divider', 'A horizontal rule, optionally labelled.'],
  ['ms-list', 'A vertical list of items, navigable when the items are links.'],
  ['ms-code', 'A code sample, optionally titled by a bar.'],
]);

/* Sample image, as a data URI: the pages generated from this file are
   audited offline, and a network request there would be a silent gap.
   Decorative — `alt` stays empty in the examples that use it. */
const PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'%3E" +
  "%3Crect width='16' height='9' fill='%23b4b4b4'/%3E%3C/svg%3E";

/* Canonical markup per block — GRAMMAR.md §4.4. It feeds the manifest's
   `example` field, of which the docs and demo pages are projections.
   `%s` receives the block's classes, modifiers included. */
export const EXAMPLES = new Map([
  ['ms-btn', '<button class="%s" type="button">Send</button>'],
  ['ms-badge', '<span class="%s">New</span>'],
  ['ms-alert', '<div class="%s" role="status"><strong>Saved.</strong></div>'],
  ['ms-switch', '<input class="%s" type="checkbox" aria-label="Notifications">'],
  ['ms-skeleton', '<div class="%s ms-w-full"></div>'],
  [
    'ms-avatar',
    '<span class="%s" role="img" aria-label="Remi Marion">RM' +
      '<span class="ms-avatar-status ms-bg-success"></span></span>',
  ],
  ['ms-quote', '<blockquote class="%s">The best code is the code you don\'t write.</blockquote>'],
  [
    'ms-progress',
    '<progress class="%s" value="70" max="100" aria-label="Upload">70%</progress>',
  ],
  ['ms-spinner', '<span class="%s" role="status" aria-label="Loading"></span>'],
  [
    'ms-card',
    '<article class="%s"><div class="ms-card-body">' +
      '<h3 class="ms-card-title">Title</h3><p>Card text.</p>' +
      '<div class="ms-card-actions"><button class="ms-btn ms-sm" type="button">Read</button></div>' +
      '</div></article>',
  ],
  [
    'ms-table',
    '<table class="%s"><caption>Orders</caption>' +
      '<thead><tr><th scope="col">Ref.</th><th scope="col">Status</th></tr></thead>' +
      '<tbody><tr><td>A-01</td><td>Paid</td></tr></tbody></table>',
  ],
  [
    'ms-menu',
    '<nav class="%s" aria-label="Main"><a class="ms-menu-brand" href="/">minstyle.io</a>' +
      '<button class="ms-menu-toggle ms-btn ms-ghost" type="button" aria-expanded="false" aria-label="Menu">' +
      '<span class="ms-icon-menu" aria-hidden="true"></span></button>' +
      '<ul class="ms-menu-list"><li><a class="ms-menu-link ms-active" href="/docs">Docs</a></li>' +
      '<li><a class="ms-menu-link" href="/blog">Blog</a></li></ul></nav>',
  ],
  [
    'ms-field',
    '<div class="%s"><label for="ex-mail">Email</label>' +
      '<input id="ex-mail" type="email" aria-describedby="ex-hint">' +
      '<p class="ms-field-hint" id="ex-hint">Expected format: name@domain.com</p></div>',
  ],
  [
    'ms-tab',
    '<nav class="%s" aria-label="View"><a class="ms-tab-link ms-active" href="?v=day" aria-current="page">Day</a>' +
      '<a class="ms-tab-link" href="?v=week">Week</a>' +
      '<a class="ms-tab-link" href="?v=month">Month</a></nav>',
  ],
  [
    'ms-breadcrumb',
    '<nav class="%s" aria-label="Breadcrumb"><ol>' +
      '<li><a class="ms-breadcrumb-link" href="/">Home</a></li>' +
      '<li><a class="ms-breadcrumb-link" href="/docs">Docs</a></li>' +
      '<li><a class="ms-breadcrumb-link" href="/docs/grammar" aria-current="page">Grammar</a></li>' +
      '</ol></nav>',
  ],
  [
    'ms-pagination',
    '<nav class="%s" aria-label="Pagination"><ul>' +
      '<li><a class="ms-pagination-link" href="?p=1">1</a></li>' +
      '<li><a class="ms-pagination-link ms-active" href="?p=2" aria-current="page">2</a></li>' +
      '<li><a class="ms-pagination-link" href="?p=3">3</a></li>' +
      '<li><a class="ms-pagination-link" href="?p=3" rel="next">Next</a></li>' +
      '</ul></nav>',
  ],
  [
    /* `popovertarget` and the menu's `id` are the block's structure, the same
       way `<label for>` is for `ms-field`: without the pair, the menu stays
       in the flow, permanently open. */
    'ms-dropdown',
    '<div class="%s"><button class="ms-dropdown-toggle ms-btn ms-outline" type="button" ' +
      'popovertarget="menu">Actions' +
      '<span class="ms-icon-chevron-down" aria-hidden="true"></span></button>' +
      '<ul class="ms-dropdown-menu" popover id="menu"><li><a href="/edit">Edit</a></li>' +
      '<li><a href="/share">Share</a></li></ul></div>',
  ],
  [
    'ms-user',
    '<div class="%s"><span class="ms-avatar" role="img" aria-label="Remi Marion">RM' +
      '<span class="ms-avatar-status ms-bg-success"></span></span>' +
      '<span class="ms-badge ms-sm ms-user-pinned">Pinned</span>' +
      '<p class="ms-user-title">Remi Marion</p><p class="ms-user-meta">Maintainer</p>' +
      '<p class="ms-user-content">Writes CSS so others don\'t have to.</p></div>',
  ],
  [
    'ms-hero',
    '<section class="%s"><div class="ms-hero-body">' +
      '<h2 class="ms-hero-title">The CSS framework your agent gets right on the first try.</h2>' +
      '<p class="ms-hero-subtitle">Semantic components, zero runtime JavaScript.</p>' +
      '<p class="ms-hero-text"><a class="ms-btn ms-lg" href="/docs">Get started</a></p>' +
      '</div></section>',
  ],
  [
    'ms-article',
    '<article class="%s"><img class="ms-article-image" alt="" src="' +
      PLACEHOLDER +
      '"><h3 class="ms-article-title">Writing a class grammar</h3>' +
      '<p class="ms-article-meta">August 12, 2026 · 6 min</p>' +
      '<p class="ms-article-text">Why a finite class vocabulary makes a validator possible.</p>' +
      '<p class="ms-article-tags"><span class="ms-badge ms-sm ms-soft">CSS</span>' +
      '<span class="ms-badge ms-sm ms-soft">Agents</span></p></article>',
  ],
  [
    'ms-browser',
    '<div class="%s"><div class="ms-browser-bar">' +
      '<span class="ms-browser-dots"><span class="ms-dot-red"></span>' +
      '<span class="ms-dot-yellow"></span><span class="ms-dot-green"></span></span>' +
      '<span class="ms-browser-url">minstyle.io</span></div>' +
      '<div class="ms-browser-content"><p>A screenshot, framed.</p></div></div>',
  ],
  [
    'ms-mobile',
    '<div class="%s"><div class="ms-mobile-content">' +
      '<p>A screenshot, on a phone.</p></div></div>',
  ],
  ['ms-container', '<div class="%s"><p>Centered content, bounded width.</p></div>'],
  [
    /* Six cells and not two: with two, the example doesn't show a grid. The
       cells carry a utility background, otherwise there'd be nothing to
       see — an empty track is invisible, which defeats the point of a
       layout. */
    'ms-grid',
    '<div class="%s">' +
      [4, 4, 4, 6, 3, 3]
        .map((n, i) => `<div class="ms-col-${n} ms-bg-muted ms-p-3">${i + 1}</div>`)
        .join('') +
      '</div>',
  ],
  [
    /* The example shows all five parts, all optional: it's the rich footer an
       agent can't derive on its own, not the link row — which a bare
       `ms-footer` already renders correctly. Columns are still handled by
       `ms-grid`: no part duplicates it. */
    'ms-footer',
    '<footer class="%s"><div class="ms-grid ms-gap-6">' +
      '<div class="ms-footer-brand ms-col-4"><strong>minstyle.io</strong>' +
      '<p>Agent-native CSS framework.</p></div>' +
      '<nav class="ms-col-4" aria-label="Documentation">' +
      '<h3 class="ms-footer-title">Documentation</h3><ul class="ms-footer-list">' +
      '<li><a class="ms-footer-link" href="/docs">Getting started</a></li>' +
      '<li><a class="ms-footer-link" href="/grammar">Grammar</a></li></ul></nav>' +
      '<nav class="ms-col-4" aria-label="Project">' +
      '<h3 class="ms-footer-title">Project</h3><ul class="ms-footer-list">' +
      '<li><a class="ms-footer-link" href="/blog">Blog</a></li>' +
      '<li><a class="ms-footer-link" href="https://github.com/Airmime/minstyle.io">GitHub</a>' +
      '</li></ul></nav></div>' +
      '<div class="ms-footer-bottom"><p>© 2026 minstyle.io</p><p>MIT License</p></div></footer>',
  ],

  /* The 9 product blocks — GRAMMAR.md §4.2. Each ships its example, as §11.1
     point 6 requires: it's this guard that refused the import as long as
     they were missing. */

  [
    'ms-accordion',
    '<div class="%s"><details name="faq" open><summary>Is it free?</summary>' +
      '<p>Yes, under the MIT license.</p></details>' +
      '<details name="faq"><summary>Do I need a build step?</summary>' +
      '<p>No. A single stylesheet is enough.</p></details></div>',
  ],
  ['ms-price', '<p class="%s">29 €<small>/month</small></p>'],
  [
    'ms-gauge',
    '<div class="%s" style="--ms-value: 0.72" role="img" aria-label="Completion: 72%">72%</div>',
  ],
  [
    'ms-empty',
    '<div class="%s" role="status"><h3>No projects</h3>' +
      '<p>Create your first project to get started.</p>' +
      '<button class="ms-btn ms-primary" type="button">New project</button></div>',
  ],
  [
    'ms-line',
    /* The first row is the origin: it has no predecessor, so `--ms-from`
       repeats `--ms-to` there. That's the shape the example must show,
       otherwise a model will invent a starting value. */
    '<table class="%s"><caption>Signups by month</caption><tbody>' +
      '<tr style="--ms-from: 0.45; --ms-to: 0.45"><th scope="row">Jan</th><td>1,240</td></tr>' +
      '<tr style="--ms-from: 0.45; --ms-to: 0.4"><th scope="row">Feb</th><td>1,180</td></tr>' +
      '<tr style="--ms-from: 0.4; --ms-to: 0.62"><th scope="row">Mar</th><td>1,720</td></tr>' +
      '<tr style="--ms-from: 0.62; --ms-to: 0.88"><th scope="row">Apr</th><td>2,460</td></tr>' +
      '</tbody></table>',
  ],
  [
    'ms-bar',
    '<table class="%s"><caption>Sales by quarter</caption><tbody>' +
      '<tr><th scope="row">Q1</th><td style="--ms-value: 0.45">1,240</td></tr>' +
      '<tr><th scope="row">Q2</th><td style="--ms-value: 0.4">1,180</td></tr>' +
      '<tr><th scope="row">Q3</th><td style="--ms-value: 0.78">2,090</td></tr>' +
      '<tr><th scope="row">Q4</th><td style="--ms-value: 1">2,460</td></tr>' +
      '</tbody></table>',
  ],
  [
    'ms-stat',
    '<div class="%s"><p class="ms-stat-value">12,480</p>' +
      '<p class="ms-stat-label">Active users</p></div>',
  ],
  [
    'ms-step',
    '<ol class="%s"><li class="ms-step-item"><h3>Connect</h3>' +
      '<p>Your data syncs on its own.</p></li>' +
      '<li class="ms-step-item" aria-current="step"><h3>Understand</h3>' +
      '<p>One dashboard, everything in one place.</p></li></ol>',
  ],
  [
    'ms-rating',
    '<span class="%s" style="--ms-value: 0.9" role="img" aria-label="4.5 out of 5"></span>',
  ],
  [
    'ms-shell',
    '<div class="%s"><aside class="ms-shell-side">' +
      '<nav class="ms-menu ms-stacked ms-ghost" aria-label="Main">' +
      '<p class="ms-menu-title">Analytics</p><ul class="ms-menu-list">' +
      '<li><a class="ms-menu-link ms-active" href="/" aria-current="page">Overview</a></li>' +
      '<li><a class="ms-menu-link" href="/reports">Reports</a></li>' +
      '</ul></nav></aside>' +
      '<header class="ms-shell-top"><nav class="ms-menu" aria-label="Account">' +
      '<a class="ms-menu-brand" href="/">Dashboard</a></nav></header>' +
      '<main class="ms-shell-main"><h1>Overview</h1></main></div>',
  ],

  /* Three more blocks — competitive review of 2026-08-13, GRAMMAR.md §4.2.4.
     Same requirement as for the nine product blocks (§11.1 point 6). */
  ['ms-divider', '<div class="%s" role="separator">Or continue with</div>'],
  [
    'ms-list',
    '<ul class="%s"><li><a class="ms-list-link" href="/settings/profile">Profile</a></li>' +
      '<li><a class="ms-list-link" href="/settings/billing">Billing</a></li>' +
      '<li>Version 3.0.0</li></ul>',
  ],
  [
    'ms-code',
    '<div class="%s"><p class="ms-code-bar">tokens.css</p>' +
      '<pre class="ms-code-content"><code>.ms-btn { --_i: var(--ms-primary); }</code></pre></div>',
  ],
]);

/* Self-check of the matrix — it's the only table in this file that
   duplicates a GRAMMAR.md table line for line, so it's the only one that
   could drift without anything saying so. A block added without its row, a
   word filed under the wrong axis: the import fails instead of producing a
   wrong page. */
for (const [name, axes] of Object.entries(MATRIX)) {
  if (!EXAMPLES.has(name)) throw new Error(`Matrix: "${name}" is not a block.`);
  for (const [axis, allowed] of Object.entries(axes)) {
    if (!AXES[axis]) throw new Error(`Matrix: "${axis}" is not an axis (${name}).`);
    for (const word of allowed === true ? [] : allowed) {
      if (!AXES[axis].includes(word)) {
        throw new Error(`Matrix: "ms-${word}" does not belong to axis ${axis} (${name}).`);
      }
    }
  }
}
for (const name of EXAMPLES.keys()) {
  if (!MATRIX[name]) throw new Error(`Matrix: missing row for "${name}".`);
}

/* Same reasoning for the two description tables: a block or a utility family
   added without its line would ship a manifest entry with an empty
   `description`, and nothing downstream would notice. */
for (const name of EXAMPLES.keys()) {
  if (!DESCRIPTIONS.has(name)) throw new Error(`Descriptions: missing line for "${name}".`);
}
for (const name of DESCRIPTIONS.keys()) {
  if (!EXAMPLES.has(name)) throw new Error(`Descriptions: "${name}" is not a block.`);
}
for (const family of Object.keys(UTILITY_FAMILIES)) {
  if (!UTILITY_DESCRIPTIONS[family]) {
    throw new Error(`Descriptions: missing line for utility family "ms-${family}-*".`);
  }
}
for (const family of Object.keys(UTILITY_DESCRIPTIONS)) {
  if (!UTILITY_FAMILIES[family]) {
    throw new Error(`Descriptions: "ms-${family}-*" is not a utility family.`);
  }
}

/* MS005b — tags that natively carry the disabled state. */
export const DISABLED_TAGS = new Set(['button', 'input', 'select', 'textarea', 'fieldset']);
