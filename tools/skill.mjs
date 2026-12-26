/* SKILL.md. daisyUI's llms.txt format: an
   imperative trigger line, then one strictly identical block per component
   (Use → Classes → Syntax → Rules) — the mechanical regularity is what lets a
   model generalize instead of memorizing.
   Generated from the manifest, same reason as docs.mjs: hand-written, this
   drifts from the CSS the day a block changes. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { AXES, allowedWords } from './grammar.mjs';

const MANIFEST = 'dist/minstyle.classes.json';
if (!existsSync(MANIFEST)) {
  console.error(`${MANIFEST} missing. Run "npm run manifest" first.`);
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const blocks = manifest.filter((e) => e.kind === 'block');
const utilities = manifest.filter((e) => e.kind === 'utility');

const partsOf = (name) => manifest.filter((e) => e.kind === 'part' && e.requires[0] === name);

const classesLine = (b, parts) => {
  const axisWords = Object.keys(AXES).flatMap((axis) => allowedWords(b.name, axis).map((w) => `ms-${w}`));
  return [b.name, ...parts.map((p) => p.name), ...axisWords].join(', ');
};

const rulesLine = (b, parts) => {
  const required = parts.filter((p) => p.required).map((p) => `\`${p.name}\` is required`);
  return [...required, 'one word per axis max', 'no compound names'].join('. ');
};

const componentBlock = (b) => {
  const parts = partsOf(b.name);
  return `## ${b.name}
Use: ${b.description}
Classes: ${classesLine(b, parts)}
Syntax: ${b.example}
Rules: ${rulesLine(b, parts)}.`;
};

const familyOf = (u) => u.name.slice(3).split('-')[0];
const utilityFamilies = [...new Set(utilities.map(familyOf))];

/* The mistakes agents make most, each with its fix. `test-init.mjs` runs the
   validator on both: the first must fail, the second must pass. */
const mistakes = [
  ['A compound name', '<button class="ms-btn-primary">Save</button>', '<button class="ms-btn ms-primary">Save</button>'],
  ['A modifier without its block', '<button class="ms-primary ms-lg">Save</button>', '<button class="ms-btn ms-primary ms-lg">Save</button>'],
  ['Two words of one axis', '<span class="ms-badge ms-soft ms-outline">New</span>', '<span class="ms-badge ms-soft">New</span>'],
  ['An axis the block refuses', '<table class="ms-table ms-primary"></table>', '<table class="ms-table"></table>'],
  ['A class where the attribute exists', '<button class="ms-btn ms-disabled">Save</button>', '<button class="ms-btn" disabled>Save</button>'],
  ['A block that is a native element', '<select class="ms-select"></select>', '<div class="ms-field"><label for="plan">Plan</label><select id="plan"></select></div>'],
];

const skill = `---
name: minstyle-css
description: Use when writing or editing HTML, ERB, Twig, Blade, JSX, Vue or Astro markup in a project that depends on minstyle.io, a semantic CSS framework with a closed, enumerable class vocabulary.
---

Every class listed below is the complete vocabulary for that block. Never invent a class or a compound name — \`ms-btn-primary\` does not exist, \`ms-btn ms-primary\` does. After writing markup, run \`npx minstyle.io check <path>\`: it exits non-zero when it finds a mistake and suggests the fix.

## Mistakes
${mistakes.map(([name, wrong, right]) => `${name}\n- Wrong: ${wrong}\n- Right: ${right}`).join('\n\n')}

${blocks.map(componentBlock).join('\n\n')}

## Without a class
- Tooltip: \`data-ms-tooltip="Archive"\` on a control. An icon alone still needs its \`aria-label\`.
- Slider, file, checkbox, radio: the native \`<input>\` in a \`ms-field\`.
- Icon, unit or button inside a field: wrap them with the \`<input>\` in \`ms-field-group\`, after the \`<label>\`.
- Side panel: \`ms-pin-end\`, \`ms-pin-start\` or \`ms-pin-bottom\` on a \`ms-dialog\`.
- List item with an image, a title, a line and actions: write them flat, in that order, in the \`<li>\`.

## Utilities
${utilities.length} classes across ${utilityFamilies.length} families: ${utilityFamilies.map((f) => `\`ms-${f}-*\``).join(', ')}. Full list: \`node_modules/minstyle.io/dist/minstyle.classes.json\`.
`;

writeFileSync('SKILL.md', skill);
console.log(`SKILL.md  ${blocks.length} components, ${utilities.length} utilities`);
