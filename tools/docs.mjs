/* Bundled Markdown docs.
   Generated from the manifest, like dist/demo.html: a hand-maintained doc
   page is exactly the kind of drift the manifest exists to prevent. Shipped
   in the package (`node_modules/minstyle.io/docs/`), read offline — no
   network round-trip for an agent working in a sandboxed or air-gapped repo. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AXES, allowedWords } from './grammar.mjs';

const MANIFEST = 'dist/minstyle.classes.json';
if (!existsSync(MANIFEST)) {
  console.error(`${MANIFEST} missing. Run "npm run manifest" first.`);
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const blocks = manifest.filter((e) => e.kind === 'block');
const utilities = manifest.filter((e) => e.kind === 'utility');

const FAMILIES = [
  ['element', 'Elements', 'The node alone is a complete render. No required part.'],
  ['component', 'Components', 'At least one required part, or an imposed tag structure.'],
  ['layout', 'Layout', 'They place. They signal nothing: no intent, no variant.'],
];

/* What a block accepts, one line per axis it carries — the subset noted
   where it's not the whole vocabulary, exactly what MATRIX encodes. */
const axesOf = (name) =>
  Object.keys(AXES)
    .filter((axis) => allowedWords(name, axis).length)
    .map((axis) => {
      const words = allowedWords(name, axis);
      const full = words.length === AXES[axis].length;
      return `- **${axis}**${full ? '' : ` (${words.join(', ')})`}: ${words.map((w) => `\`ms-${w}\``).join(' ')}`;
    });

const partsOf = (name) =>
  manifest.filter((e) => e.kind === 'part' && e.requires[0] === name);

const blockPage = (b) => {
  const parts = partsOf(b.name);
  const axes = axesOf(b.name);
  return `# \`${b.name}\`

${b.description}

Family: ${b.family}

${parts.length ? `## Parts\n\n${parts.map((p) => `- \`${p.name}\`${p.required ? ' (required)' : ''}`).join('\n')}\n\n` : ''}${axes.length ? `## Axes\n\n${axes.join('\n')}\n\n` : 'No axis applies to this block.\n\n'}## Example

\`\`\`html
${b.example}
\`\`\`
`;
};

const axesPage = () => `# Axes

Eight orthogonal axes, ${Object.values(AXES).flat().length} words total. Every block draws
from the same vocabulary — see each block's page for the subset it accepts.

${Object.entries(AXES)
  .map(([axis, words]) => `## ${axis}\n\n${words.map((w) => `\`ms-${w}\``).join(' · ')}`)
  .join('\n\n')}
`;

const familyOf = (u) => u.name.slice(3).split('-')[0];
const utilitiesPage = () => {
  const byFamily = utilities.reduce((acc, u) => {
    // Every class in a family shares its family's description.
    (acc[familyOf(u)] ??= { description: u.description, names: [] }).names.push(u.name);
    return acc;
  }, {});
  return `# Utilities

${utilities.length} classes across ${Object.keys(byFamily).length} families.

${Object.entries(byFamily)
  .map(
    ([f, { description, names }]) =>
      `## \`ms-${f}-*\`\n\n${description}\n\n${names.map((n) => `\`${n}\``).join(' · ')}`,
  )
  .join('\n\n')}
`;
};

const indexPage = () => `# minstyle.io

Offline reference, generated from \`dist/minstyle.classes.json\` — never
hand-maintained, so it can't drift from what actually ships. Run
\`npx minstyle.io check <path>\` before finishing any task that touches markup.

${FAMILIES.map(([key, title, intro]) => {
  const list = blocks
    .filter((b) => b.family === key)
    .map((b) => `- [\`${b.name}\`](./blocks/${b.name}.md) — ${b.description}`)
    .join('\n');
  return `## ${title}\n\n${intro}\n\n${list}`;
}).join('\n\n')}

## Without a class

- **Tooltip**: \`data-ms-tooltip="Archive"\` on a control. It names nothing: an icon alone still needs its \`aria-label\`.
- **Slider, file, checkbox, radio**: the native \`<input>\` in a \`ms-field\`, drawn with the rest of the form.
- **Side panel**: \`ms-pin-end\`, \`ms-pin-start\` or \`ms-pin-bottom\` on a \`ms-dialog\`.

## Reference

[Axes](./axes.md) · [Utilities](./utilities.md)
`;

mkdirSync('docs/blocks', { recursive: true });
writeFileSync('docs/README.md', indexPage());
writeFileSync('docs/axes.md', axesPage());
writeFileSync('docs/utilities.md', utilitiesPage());
for (const b of blocks) writeFileSync(`docs/blocks/${b.name}.md`, blockPage(b));

console.log(`docs/  ${blocks.length + 3} pages (${blocks.length} blocks, README, axes, utilities)`);
