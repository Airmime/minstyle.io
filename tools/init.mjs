/* `minstyle init` — ROADMAP-V3.md §6, brick 3.
   Writes the context an agent needs into the CONSUMER's project, never into
   this repo. Idempotent and non-destructive: AGENTS.md and CLAUDE.md keep
   their content between markers, so re-running init — or running it on a
   project that already has its own AGENTS.md — never loses what the human
   wrote around it. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const BEGIN = '<!-- BEGIN:minstyle-agent-rules -->';
const END = '<!-- END:minstyle-agent-rules -->';

const BODY = `## minstyle.io

This project uses minstyle.io: semantic CSS classes drawn from a finite,
enumerable vocabulary. Never invent one — \`ms-btn-primary\` does not exist,
\`ms-btn ms-primary\` does.

- One block class per element (\`ms-btn\`, \`ms-card\`, \`ms-alert\`…), plus
  modifiers from orthogonal axes: Intent, Size, Variant, Shape, State,
  Width, Density, Orientation.
- Before finishing any task that touches markup, run:
  \`npx minstyle check <path>\`
  Non-zero exit on an unknown class or an axis conflict, with a suggestion.
- Full reference: \`node_modules/minstyle.io/docs/\` and
  \`node_modules/minstyle.io/dist/minstyle.classes.json\`.`;

/* Replaces only what's between the markers. Appends a marker block to an
   existing file that doesn't have one yet, rather than overwriting it. */
function upsertBlock(path, body) {
  mkdirSync(dirname(path), { recursive: true });
  const prior = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const block = `${BEGIN}\n${body}\n${END}`;

  const hasMarkers = prior.includes(BEGIN) && prior.includes(END);
  const next = hasMarkers
    ? prior.slice(0, prior.indexOf(BEGIN)) + block + prior.slice(prior.indexOf(END) + END.length)
    : prior.trim()
      ? `${prior.trimEnd()}\n\n${block}\n`
      : `${block}\n`;

  const changed = next !== prior;
  if (changed) writeFileSync(path, next);
  return changed;
}

/* Owned entirely by minstyle — nothing else is expected to live in it — so
   it's regenerated wholesale rather than marker-merged, the same way
   dist/demo.html is regenerated rather than hand-edited. */
function writeCursorRule(path) {
  const content = `---
description: minstyle.io CSS class conventions
globs: "**/*.{html,erb,twig,blade,jsx,vue,astro}"
alwaysApply: true
---

${BODY}
`;
  mkdirSync(dirname(path), { recursive: true });
  const prior = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const changed = content !== prior;
  if (changed) writeFileSync(path, content);
  return changed;
}

export function init(root = '.') {
  const written = [];
  if (upsertBlock(join(root, 'AGENTS.md'), BODY)) written.push('AGENTS.md');
  if (upsertBlock(join(root, 'CLAUDE.md'), '@AGENTS.md')) written.push('CLAUDE.md');
  if (writeCursorRule(join(root, '.cursor/rules/minstyle.mdc'))) {
    written.push('.cursor/rules/minstyle.mdc');
  }
  return written;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const written = init(process.cwd());
  if (written.length) {
    console.log(`minstyle init — wrote:\n${written.map((f) => `  ${f}`).join('\n')}`);
  } else {
    console.log('minstyle init — already up to date, nothing changed.');
  }
}
