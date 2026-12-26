/* `minstyle init`.
   Writes the context an agent needs into the CONSUMER's project, never into
   this repo. Idempotent and non-destructive: AGENTS.md and CLAUDE.md keep
   their content between markers, so re-running init — or running it on a
   project that already has its own AGENTS.md — never loses what the human
   wrote around it. */

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AXES } from './grammar.mjs';

const MANIFEST = fileURLToPath(new URL('../dist/minstyle.classes.json', import.meta.url));

const SKILL = fileURLToPath(new URL('../SKILL.md', import.meta.url));

const BEGIN = '<!-- BEGIN:minstyle-agent-rules -->';
const END = '<!-- END:minstyle-agent-rules -->';

/* The vocabulary itself, not only a pointer to it: a rules file is in the
   model's context, a file in node_modules is only there if it goes looking. */
const body = (blocks) => `## minstyle.io

This project uses minstyle.io: semantic CSS classes drawn from a finite,
enumerable vocabulary. Never invent one — \`ms-btn-primary\` does not exist,
\`ms-btn ms-primary\` does.

- One block class per element, plus at most one modifier per axis.
- Before finishing any task that touches markup, run:
  \`npx minstyle.io check <path>\`
  Non-zero exit on an unknown class or an axis conflict, with a suggestion.
- Before using a block, read its parts and its example in
  \`node_modules/minstyle.io/docs/blocks/<block>.md\`. Utilities (spacing, flex,
  text…) are listed in \`node_modules/minstyle.io/docs/utilities.md\`.

### Modifiers

${Object.entries(AXES).map(([axis, words]) => `- ${axis}: ${words.map((w) => `\`ms-${w}\``).join(' ')}`).join('\n')}

### Blocks

${blocks.map((b) => `- \`${b.name}\`: ${b.description}`).join('\n')}`;

/* Refused before anything is written: with a marker missing or repeated, there
   is no telling where the generated text ends and the human's begins. */
function assertMarkers(root, file) {
  const path = join(root, file);
  const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const [begins, ends] = [BEGIN, END].map((marker) => text.split(marker).length - 1);
  if (begins === 0 && ends === 0) return;
  if (begins === 1 && ends === 1 && text.indexOf(BEGIN) < text.indexOf(END)) return;
  const e = new Error(
    `${file}: expected one "${BEGIN}" followed by one "${END}".\nRestore or remove these markers, then run init again. Nothing was written.`,
  );
  e.usage = true;
  throw e;
}

/* Replaces only what's between the markers. Appends a marker block to an
   existing file that doesn't have one yet, rather than overwriting it. */
function upsertBlock(path, body) {
  mkdirSync(dirname(path), { recursive: true });
  const prior = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const block = `${BEGIN}\n${body}\n${END}`;

  const hasMarkers = prior.includes(BEGIN);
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
function writeOwned(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const prior = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const changed = content !== prior;
  if (changed) writeFileSync(path, content);
  return changed;
}

const cursorRule = (rules) => `---
description: minstyle.io CSS class conventions
globs: "**/*.{html,erb,twig,blade,jsx,vue,astro}"
alwaysApply: true
---

${rules}
`;

export function init(root = '.', manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))) {
  const rules = body(manifest.filter((e) => e.kind === 'block'));
  const written = [];
  const [agents, claude] = ['AGENTS.md', 'CLAUDE.md'].map((file) => join(root, file));
  assertMarkers(root, 'AGENTS.md');
  assertMarkers(root, 'CLAUDE.md');
  if (upsertBlock(agents, rules)) written.push('AGENTS.md');
  // One may be a link to the other: the import would replace the rules.
  const linked = existsSync(claude) && realpathSync(claude) === realpathSync(agents);
  if (!linked && upsertBlock(claude, '@AGENTS.md')) written.push('CLAUDE.md');
  if (writeOwned(join(root, '.cursor/rules/minstyle.mdc'), cursorRule(rules))) {
    written.push('.cursor/rules/minstyle.mdc');
  }
  // Read when the task is about markup, not in every session. Claude Code looks
  // in the first folder, Codex in the second, Copilot in both.
  const skill = readFileSync(SKILL, 'utf8');
  for (const file of ['.claude/skills/minstyle-css/SKILL.md', '.agents/skills/minstyle-css/SKILL.md']) {
    if (writeOwned(join(root, file), skill)) written.push(file);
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
