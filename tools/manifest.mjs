/* Manifest generator — ROADMAP-V3.md §6, brick 1.
   The manifest is a read of the AST, never a hand-maintained list: that's
   what guarantees the docs, the validator and the eval harness can't drift
   from the CSS actually shipped.

   It also applies §2.3 and §2.4 to our own sources: a compound name
   `ms-{block}-{axis word}` written by mistake in the CSS fails the build. */

import { pathToFileURL } from 'node:url';
import browserslist from 'browserslist';
import { Features, bundle, browserslistToTargets } from 'lightningcss';
import {
  AXIS_OF,
  AXES,
  DESCRIPTIONS,
  EXAMPLES,
  UTILITY_DESCRIPTIONS,
  UTILITY_FAMILIES,
  LAYOUT,
  REQUIRED_PARTS,
  allowedWords,
} from './grammar.mjs';

/* The docs site is generated from this manifest, so the manifest is what
   fixes these paths — not the other way round. They mirror the bundled
   Markdown tree (`docs/blocks/ms-btn.md`) so a page has one address whether
   it's read offline or online.

   Anchors: the utility family, and the lowercased axis name — agreed with the
   site (2026-08-16), which guarantees those headings slugify that way.
   Without them a modifier lands at the top of a 214-line page. A block page
   takes no anchor: the page is the block. */
const DOC_BASE = 'https://minstyle.io/docs';
const blockUrl = (name) => `${DOC_BASE}/blocks/${name}`;

/* The hand-written sentence, then the axes it accepts — read from the matrix
   rather than restated in the table, so adding an axis to a block updates its
   description on the next build. */
const describeBlock = (name) => {
  const axes = Object.keys(AXES).filter((axis) => allowedWords(name, axis).length);
  const accepts = axes.length ? ` Accepts ${axes.map((a) => a.toLowerCase()).join(', ')}.` : '';
  return DESCRIPTIONS.get(name) + accepts;
};

export function generate(filename = 'src/minstyle.css') {
  const names = new Set();
  // §2.6, second clause: a block that targets tag names beneath it imposes a
  // structure, which makes it a component just like a required part does.
  // `.ms-table :is(th, td)` and `.ms-field > label` already say so — no need
  // to keep a separate list.
  const structural = new Set();

  const targetsATag = (components) =>
    components.some(
      (c) =>
        c.type === 'type' ||
        (c.selectors?.some?.((sel) => targetsATag(sel)) ?? false),
    );

  bundle({
    filename,
    targets: browserslistToTargets(browserslist()),
    exclude: Features.LightDark,
    visitor: {
      Selector(selector) {
        for (const component of selector) {
          if (component.type === 'class' && component.name.startsWith('ms-')) {
            names.add(component.name);
          }
        }

        const cut = selector.findIndex((c) => c.type === 'combinator');
        if (cut > 0 && targetsATag(selector.slice(cut))) {
          const head = selector.slice(0, cut).findLast((c) => c.type === 'class');
          if (head?.name.startsWith('ms-')) structural.add(head.name);
        }
      },
    },
  });

  const segmentsOf = (name) => name.slice(3).split('-');

  // Pass 1 — the blocks. A single segment, outside the axis vocabulary (§2.3).
  const blocks = new Set(
    [...names].filter((n) => segmentsOf(n).length === 1 && !AXIS_OF.has(segmentsOf(n)[0])),
  );

  // BLOCKS and UTILITY_FAMILIES must stay disjoint: that's what makes reading
  // a name deterministic (§2.3).
  for (const b of blocks) {
    if (b.slice(3) in UTILITY_FAMILIES) {
      throw new Error(`"${b}" is both a block and a utility family (§2.3).`);
    }
  }

  const entries = [];
  const partsOf = new Map();

  for (const name of [...names].sort()) {
    const segs = segmentsOf(name);

    if (segs.length === 1) {
      if (AXIS_OF.has(segs[0])) {
        const axis = AXIS_OF.get(segs[0]);
        entries.push({
          name,
          kind: 'modifier',
          family: null,
          axis,
          description: `${axis} modifier.`,
          parts: [],
          requires: [],
          conflicts: AXES[axis].filter((w) => w !== segs[0]).map((w) => `ms-${w}`),
          example: '',
          docUrl: `${DOC_BASE}/axes#${axis.toLowerCase()}`,
        });
      } else {
        entries.push({
          name,
          kind: 'block',
          family: null,
          axis: null,
          description: '',
          parts: [],
          requires: [],
          conflicts: [],
          example: '',
          docUrl: '',
        });
      }
      continue;
    }

    const head = `ms-${segs[0]}`;

    if (blocks.has(head)) {
      // §2.4 — the forbidden compound name, checked against our own sources.
      if (AXIS_OF.has(segs.at(-1))) {
        throw new Error(
          `"${name}" is a forbidden compound name (§2.4): "${head} ms-${segs.at(-1)}".`,
        );
      }
      partsOf.set(head, [...(partsOf.get(head) ?? []), name]);
      entries.push({
        name,
        kind: 'part',
        family: null,
        required: REQUIRED_PARTS.has(name),
        axis: null,
        description: `${REQUIRED_PARTS.has(name) ? 'Required' : 'Optional'} part of \`${head}\`.`,
        parts: [],
        requires: [head],
        conflicts: [],
        example: '',
        docUrl: blockUrl(head),
      });
      continue;
    }

    if (segs[0] in UTILITY_FAMILIES) {
      entries.push({
        name,
        kind: 'utility',
        family: null,
        axis: null,
        description: UTILITY_DESCRIPTIONS[segs[0]],
        parts: [],
        requires: [],
        conflicts: [],
        example: '',
        docUrl: `${DOC_BASE}/utilities#${segs[0]}`,
      });
      continue;
    }

    throw new Error(`"${name}" is neither a part nor a utility (§2.3).`);
  }

  // A block's family is derived from its parts (§2.6): it's never decided
  // case by case. Only `layout` is enumerated — nothing in the CSS
  // distinguishes a layout container from an element.
  const required = new Set(
    entries.filter((e) => e.kind === 'part' && e.required).map((e) => e.requires[0]),
  );

  for (const e of entries) {
    if (e.kind !== 'block') continue;
    e.parts = partsOf.get(e.name) ?? [];
    e.family = LAYOUT.has(e.name)
      ? 'layout'
      : required.has(e.name) || structural.has(e.name)
        ? 'component'
        : 'element';
    e.example = (EXAMPLES.get(e.name) ?? '').replace('%s', e.name);
    e.description = describeBlock(e.name);
    e.docUrl = blockUrl(e.name);
  }

  return entries;
}

// pathToFileURL and not a concatenation: a path containing a space or a
// Windows drive letter doesn't encode the same way on both sides, and the
// comparison would silently fail — the manifest wouldn't be regenerated.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const entries = generate();
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/minstyle.classes.json', `${JSON.stringify(entries, null, 2)}\n`);

  const byKind = (k) => entries.filter((e) => e.kind === k).length;
  console.log(
    `dist/minstyle.classes.json  ${entries.length} classes ` +
      `(${byKind('block')} blocks, ${byKind('part')} parts, ` +
      `${byKind('modifier')} modifiers, ${byKind('utility')} utilities)`,
  );
}
