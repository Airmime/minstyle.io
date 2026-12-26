/* `minstyle init` self-test.
   Runs against a scratch directory, never against this repo: init writes
   into the CONSUMER's project. */

import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check as validate } from './check.mjs';
import { init as run } from './init.mjs';
import { generate } from './manifest.mjs';

const manifest = generate();
const init = (root) => run(root, manifest);

const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

// 1. A new project: the 5 files land at the right place.
const fresh = mkdtempSync(join(tmpdir(), 'minstyle-init-'));
const written = init(fresh);
check(written.length === 5, `expected 5 files written, got ${written.length}: ${written.join(', ')}`);

const agents = readFileSync(join(fresh, 'AGENTS.md'), 'utf8');
check(agents.includes('<!-- BEGIN:minstyle-agent-rules -->'), 'AGENTS.md missing marker');
check(agents.includes('npx minstyle.io check'), 'AGENTS.md missing the check instruction');

// The vocabulary is in the file, not only a pointer to it.
for (const { name } of manifest.filter((e) => ['block', 'modifier'].includes(e.kind))) {
  check(agents.includes(`\`${name}\``), `AGENTS.md missing ${name}`);
}

const claude = readFileSync(join(fresh, 'CLAUDE.md'), 'utf8');
check(claude.includes('@AGENTS.md'), 'CLAUDE.md should import AGENTS.md');

const cursor = readFileSync(join(fresh, '.cursor/rules/minstyle.mdc'), 'utf8');
check(cursor.startsWith('---\n'), '.cursor/rules/minstyle.mdc should start with frontmatter');
check(cursor.includes('`ms-btn`') && cursor.includes('npx minstyle.io check'), '.cursor/rules/minstyle.mdc is missing the rules');

const skill = readFileSync(join(fresh, '.claude/skills/minstyle-css/SKILL.md'), 'utf8');
check(skill.startsWith('---\nname: minstyle-css\n'), 'the skill should start with its frontmatter, named like its folder');

check(
  readFileSync(join(fresh, '.agents/skills/minstyle-css/SKILL.md'), 'utf8') === skill,
  'the two copies of the skill should be the same',
);

// The examples it gives are true: the validator refuses each wrong one, and
// has nothing to say about the right one.
const examples = [...skill.matchAll(/^- (Wrong|Right): (.+)$/gm)];
check(examples.length >= 2, 'the skill shows no mistake');
for (const [, kind, html] of examples) {
  const page = join(fresh, 'example.html');
  writeFileSync(page, html);
  const found = validate([page], manifest).length;
  check(kind === 'Wrong' ? found > 0 : found === 0, `the skill says "${kind}", the validator disagrees: ${html}`);
}

// 2. Re-running on the same project: idempotent, nothing reported as changed.
const again = init(fresh);
check(again.length === 0, `re-running should change nothing, changed: ${again.join(', ')}`);
check(readFileSync(join(fresh, 'AGENTS.md'), 'utf8') === agents, 'AGENTS.md drifted on a no-op run');

rmSync(fresh, { recursive: true, force: true });

// 3. A project with its own AGENTS.md, no markers: content is kept, the
//    block is appended rather than the file being overwritten.
const existing = mkdtempSync(join(tmpdir(), 'minstyle-init-'));
writeFileSync(join(existing, 'AGENTS.md'), '# Project rules\n\nUse tabs, not spaces.\n');
writeFileSync(join(existing, 'CLAUDE.md'), 'Never deploy on Friday.\n');
init(existing);
check(readFileSync(join(existing, 'CLAUDE.md'), 'utf8').startsWith('Never deploy on Friday.\n'), 'pre-existing CLAUDE.md content was lost');
const merged = readFileSync(join(existing, 'AGENTS.md'), 'utf8');
check(merged.includes('Use tabs, not spaces.'), 'pre-existing AGENTS.md content was lost');
check(merged.includes('<!-- BEGIN:minstyle-agent-rules -->'), 'marker block was not appended');

// 4. Re-running after the vocabulary changes: only what's between the
//    markers is replaced, everything else — including hand-written content
//    before and after it — survives.
writeFileSync(
  join(existing, 'AGENTS.md'),
  `${merged.replace('minstyle.io: semantic CSS classes', 'STALE TEXT')}\nAsk before adding a dependency.\n`,
);
init(existing);
const refreshed = readFileSync(join(existing, 'AGENTS.md'), 'utf8');
check(!refreshed.includes('STALE TEXT'), 'stale content inside the markers was not replaced');
check(refreshed.includes('Use tabs, not spaces.'), 'hand-written content before the markers was lost');
check(refreshed.endsWith('\nAsk before adding a dependency.\n'), 'hand-written content after the markers was lost');

rmSync(existing, { recursive: true, force: true });

// 5. One file linked to the other: the rules stay, the import doesn't replace them.
for (const [link, target] of [['CLAUDE.md', 'AGENTS.md'], ['AGENTS.md', 'CLAUDE.md']]) {
  const root = mkdtempSync(join(tmpdir(), 'minstyle-init-'));
  writeFileSync(join(root, target), '# Project rules\n');
  symlinkSync(target, join(root, link));
  init(root);
  const text = readFileSync(join(root, target), 'utf8');
  check(text.includes('`ms-btn`') && text.includes('# Project rules'), `${link} linked to ${target}: the rules were lost`);
  check(init(root).length === 0, `${link} linked to ${target}: re-running should change nothing`);
  rmSync(root, { recursive: true, force: true });
}

// 6. A marker missing, repeated or out of order: nothing is written.
const [BEGIN, END] = ['BEGIN', 'END'].map((word) => `<!-- ${word}:minstyle-agent-rules -->`);
for (const text of [`${BEGIN}\nrules\n\nKeep me.\n`, `rules\n${END}\n`, `${END}\n${BEGIN}\n`, `${BEGIN}\n${BEGIN}\n${END}\n`]) {
  const root = mkdtempSync(join(tmpdir(), 'minstyle-init-'));
  writeFileSync(join(root, 'CLAUDE.md'), text);
  let refused = false;
  try { init(root); } catch (e) { refused = e.usage === true; }
  check(refused, `broken markers accepted: ${JSON.stringify(text)}`);
  check(readFileSync(join(root, 'CLAUDE.md'), 'utf8') === text, `file changed despite broken markers: ${JSON.stringify(text)}`);
  check(!existsSync(join(root, 'AGENTS.md')), 'AGENTS.md written despite the broken markers of CLAUDE.md');
  rmSync(root, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log('minstyle init self-test: conforms.');
