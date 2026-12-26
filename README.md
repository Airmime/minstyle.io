# minstyle.io

> The minimal CSS framework built for coding agents.

[![npm version](https://img.shields.io/npm/v/minstyle.io.svg)](https://www.npmjs.com/package/minstyle.io)
[![CI](https://github.com/Airmime/minstyle.io/actions/workflows/ci.yml/badge.svg)](https://github.com/Airmime/minstyle.io/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/npm/l/minstyle.io.svg)](./LICENSE)

minstyle.io is a simple, lightweight and open source CSS framework: 41 semantic components and dark mode in one 15 kB stylesheet (gzipped), with no JavaScript and no build step. Its 350 class names are a closed list, and `npx minstyle.io check` reports any name that isn't on it.

> **V3 is in development** and not published on npm yet — `npm i minstyle.io` still installs V2. V2 is frozen on `master` and keeps working; see [Migrating from V2](#migrating-from-v2).

---

## Why

An invented class name is a **silent failure**. `<button class="ms-btn-primary">` is valid HTML, matches no CSS, raises no error — it just renders wrong. Models only correct themselves against a verifiable signal.

minstyle.io's class space is **finite and enumerable**, so we can ship that signal: `npx minstyle.io check` exits non-zero on any class that does not exist. The list ships with the framework, so there is nothing to configure.

That is the whole bet. Everything else follows from it.

It targets the agent working inside a codebase that already exists — Rails, Django, Laravel, Astro, Eleventy, plain HTML — not a closed generator that only emits React. And a vocabulary small enough to be validated is also small enough to be held in your head: the same property serves both readers.

---

## Install

```sh
npm install minstyle.io
```

```html
<link rel="stylesheet" href="node_modules/minstyle.io/dist/minstyle.min.css">
```

Or from a CDN, no install at all:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/minstyle.io@3/dist/minstyle.min.css">
```

**78 kB minified, 14.7 kB gzipped** — 41 blocks, no font request, no script, no build step. Nothing in the package makes a network call at runtime, and CI fails if one appears.

---

## The model

One block class, plus modifiers drawn from orthogonal axes. **The same vocabulary applies to every block** — that is what makes the API derivable rather than memorized.

```html
<button class="ms-btn ms-primary ms-lg ms-pill">Send</button>
<span   class="ms-badge ms-danger ms-sm">Failed</span>
<div    class="ms-alert ms-success ms-soft">Saved.</div>
```

If you know `ms-btn ms-primary ms-lg`, you already know `ms-badge ms-primary ms-lg`. There are no compound names: `ms-btn-primary` does not exist, and never will.

| Axis | Vocabulary |
|---|---|
| Intent | `ms-primary` `ms-success` `ms-warning` `ms-danger` `ms-info` `ms-gradient` |
| Size | `ms-xs` `ms-sm` `ms-md` `ms-lg` `ms-xl` |
| Variant | `ms-solid` `ms-outline` `ms-soft` `ms-ghost` |
| Shape | `ms-sharp` `ms-rounded` `ms-pill` |
| State | `ms-active` `ms-disabled` `ms-loading` |
| Width | `ms-block` |
| Density | `ms-cozy` `ms-compact` |
| Orientation | `ms-stacked` `ms-inline` |

Eight axes, 26 words, and that is the entire modifier vocabulary. Not every axis applies to every block — an alert has no width, a table has no shape. The full matrix is at [minstyle.io/docs/axes](https://minstyle.io/docs/axes).

The 41 blocks, all of them in 3.0:

| | |
|---|---|
| **Elements** — complete on their own | `ms-alert` `ms-avatar` `ms-badge` `ms-btn` `ms-divider` `ms-gauge` `ms-progress` `ms-quote` `ms-rating` `ms-skeleton` `ms-spinner` `ms-switch` |
| **Components** — one required part or an imposed tag structure | `ms-accordion` `ms-article` `ms-bar` `ms-breadcrumb` `ms-browser` `ms-card` `ms-chat` `ms-code` `ms-dialog` `ms-donut` `ms-dropdown` `ms-empty` `ms-field` `ms-hero` `ms-line` `ms-list` `ms-menu` `ms-mobile` `ms-pagination` `ms-price` `ms-stat` `ms-step` `ms-tab` `ms-table` `ms-user` |
| **Layout** — they place, they signal nothing | `ms-container` `ms-footer` `ms-grid` `ms-shell` |

That split is not editorial: a block is a component when it has a required part or imposes a tag structure, and the manifest derives it rather than declaring it.

Sixteen of these blocks exist to ship a product rather than to port V2 — a FAQ, a pricing figure, key metrics, numbered steps, a rating, a page shell, a radial gauge, an empty state, three charts, a divider, a settings list, a code sample, a dialog and a conversation. They cost **sixteen blocks and not one new modifier**: the axis words already described all of them. That is the test the grammar has to keep passing as it grows. Exactly one word has been added since the vocabulary was frozen — `ms-gradient`, a sixth intent carrying the project's own ramp — and it reaches all twenty blocks that take an intent without a single line of matrix changing. Re-theme it with `--ms-gradient-from` and `--ms-gradient-to`.

The dropdown is a `popover` anchored to its own button, the accordion a group of `<details>`, the switch an `<input type="checkbox">`, the progress bar a `<progress>`, the dialog a `<dialog>`. Click-outside, Escape and keyboard behaviour come from the platform, not from us — that is how the framework ships zero runtime JavaScript without giving anything up.

The line, bar and donut charts go further: their data lives in a `<table>`, so with CSS off the page shows a readable table of numbers, and with CSS on the same markup becomes a plot. No `<canvas>` chart can offer that. They trace, compare and split a whole. The line chart prints its figures on the axis, as many as fit, and marks the point under the pointer; it stops there — no curve smoothing, no zoom.

**What you get by default**, without writing anything:

- **Dark mode**, following the OS, overridable with `data-ms-theme="light|dark"`.
- **AA contrast by construction.** The text on a fill is black or white, whichever its luminance calls for, and colored text is clamped per mode. CI sets 5,832 colors spread over sRGB as `--ms-primary` and measures every variant, at rest and hovered, in both modes: none drops below 4.5:1.
- **Cascade layers**, so your own CSS overrides the framework without a single `!important` — there are zero in the build, down from 1227 in V2.
- **Logical properties** throughout, so RTL works.
- `prefers-reduced-motion` and `forced-colors` respected.

Retheming is one custom property:

```css
:root { --ms-primary: oklch(0.55 0.19 265); }
```

---

## For agents

The class list is generated from the compiled CSS at build time, never hand-maintained — documentation, tooling and validator cannot drift from what actually ships.

```sh
npx minstyle.io check "src/**/*.html"
```

```
error   MS001  index.html:42   unknown class "ms-btn-primary"
                               → "ms-btn ms-primary"
error   MS003  card.html:17    "ms-sm" and "ms-lg" are on the same axis (Size)
```

Non-zero exit code, so it plugs into CI or an agent loop — a failing command is a signal a model acts on, the same way it acts on a red test. It reads HTML plus `erb`, `twig`, `php`, `jsx`, `tsx`, `vue`, `svelte`, `astro`, `njk`, `liquid`, `hbs` and `ejs`. In a class built at run time, only the names written out in full are checked — `cx("ms-btn-primary")` is reported, `ms-<%= level %>` can't be — and the summary counts those attributes. It also warns about an empty `ms-card` or a field without a label. It judges names and structure, not the rendered page.

Everything else is a projection of one machine-readable manifest, published with the package:

```js
import classes from 'minstyle.io/classes.json' with { type: 'json' };
// 350 entries: 41 blocks, 69 parts, 26 modifiers, 214 utilities
```

Each entry carries what it is, which axis it belongs to, which classes it conflicts with, a canonical example and its documentation URL. The validator, the docs, the demo pages and the editor data are all readings of that one file.

```sh
npx minstyle.io init
```

Sets up Claude Code, Codex, GitHub Copilot and Cursor, at the root of *your* project — an `AGENTS.md` shipped inside `node_modules` is never read:

- `AGENTS.md` gets the rules, the 26 modifiers and the 41 blocks. Codex and Copilot read it as is, Claude Code through a `CLAUDE.md` that points at it, and Cursor gets the same text in `.cursor/rules/minstyle.mdc`.
- A skill, with the classes and the syntax of each block, goes to `.claude/skills/minstyle-css/` for Claude Code and to `.agents/skills/minstyle-css/` for Codex. Copilot on GitHub reads both.

In `AGENTS.md` and `CLAUDE.md` it only ever replaces what sits between its own markers, so anything you write around it survives a re-run; the other files are its own.

The package also ships the full documentation as Markdown (`node_modules/minstyle.io/docs/`) and a `SKILL.md`. Both are generated from the manifest, so they are offline, and always describe the version you actually installed.

---

## Migrating from V2

V3 renames classes so they can be guessed rather than looked up — `ms-action2` became a real intent, `ms-large` became `ms-lg`. The validator recognizes old names and points at the replacement.

The full correspondence table is at [minstyle.io/docs/migration](https://minstyle.io/docs/migration). V2 stays available on `master` and on the CDN at `minstyle.io@2` — nothing forces you to move.

---

## Contributing

```sh
npm install
npm run build      # compile + size budget
npm run manifest   # regenerate the class manifest
npm run demo       # build the demo page from the manifest
npm run docs       # regenerate the bundled docs and SKILL.md
npm test           # validator, init, contrast, axe-core, visual regression
```

Sources are plain CSS — nesting, cascade layers, custom properties — compiled by Lightning CSS. No preprocessor, so what you read in `src/` is what ships.

The naming rules are at [minstyle.io/docs/grammar](https://minstyle.io/docs/grammar). Adding a block means adding a row to the matrix, not inventing a modifier: if a new block needs a new axis word, the grammar is what gets discussed first.

Documentation: [minstyle.io](https://minstyle.io) · Issues: [GitHub](https://github.com/Airmime/minstyle.io/issues)

MIT © [Rémi Marion](https://github.com/Airmime)
