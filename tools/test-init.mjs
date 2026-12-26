/* `minstyle init` self-test.
   Runs against a scratch directory, never against this repo: init writes
   into the CONSUMER's project. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check as validate } from './check.mjs';
import { init as run } from './init.mjs';
import { generate } from './manifest.mjs';

const manifest = generate();
const init = (root) => run(root, manifest);

const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };

// 1. A vierge project: the 5 files land at the right place.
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
init(existing);
const merged = readFileSync(join(existing, 'AGENTS.md'), 'utf8');
check(merged.includes('Use tabs, not spaces.'), 'pre-existing AGENTS.md content was lost');
check(merged.includes('<!-- BEGIN:minstyle-agent-rules -->'), 'marker block was not appended');

// 4. Re-running after the vocabulary changes: only what's between the
//    markers is replaced, everything else — including hand-written content
//    before it — survives.
writeFileSync(
  join(existing, 'AGENTS.md'),
  merged.replace('minstyle.io: semantic CSS classes', 'STALE TEXT'),
);
init(existing);
const refreshed = readFileSync(join(existing, 'AGENTS.md'), 'utf8');
check(!refreshed.includes('STALE TEXT'), 'stale content inside the markers was not replaced');
check(refreshed.includes('Use tabs, not spaces.'), 'hand-written content outside the markers was lost');

rmSync(existing, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log('minstyle init self-test: conforms.');
