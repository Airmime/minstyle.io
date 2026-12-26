/* Offline self-test of the harness. No request leaves the machine: the CLI
   runs in a process where opening a socket throws, and a stub stands in for
   the `claude` command. */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { complete } from './claude-code.mjs';
import { FIXTURES } from './fixtures.mjs';
import { extractHtml, summarize } from './score.mjs';
import { TASKS, artifacts, conditions } from './tasks.mjs';

const failures = [];
const same = (actual, expected, what) => {
  const [a, e] = [actual, expected].map((v) => JSON.stringify(v));
  if (a !== e) failures.push(`${what}: got ${a}, expected ${e}`);
};
const ok = (value, what) => { if (!value) failures.push(what); };

const scratch = mkdtempSync(join(tmpdir(), 'minstyle-evals-test-'));

/* The `claude` stub: answers STUB_AUTH to `auth status`, else STUB_REPLY, and
   appends what it was given to STUB_LOG. */
const bin = join(scratch, 'bin');
const LOG = join(scratch, 'calls.jsonl');
mkdirSync(bin);
writeFileSync(join(bin, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'auth') {
  console.log(process.env.STUB_AUTH);
} else {
  const at = args.indexOf('--system-prompt-file');
  fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({
    args,
    system: at < 0 ? null : fs.readFileSync(args[at + 1], 'utf8'),
    prompt: fs.readFileSync(0, 'utf8'),
    cwd: process.cwd(),
    env: Object.keys(process.env).filter((k) => /^(ANTHROPIC|CLAUDE)/.test(k)),
  }) + '\\n');
  if (process.env.STUB_FAIL_FIRST && fs.readFileSync(process.env.STUB_LOG, 'utf8').split('\\n').length === 2) {
    console.error('stub failure');
    process.exit(1);
  }
  console.log(process.env.STUB_REPLY);
}
`, { mode: 0o755 });

const reply = (over) => JSON.stringify({
  type: 'result', subtype: 'success', is_error: false, result: '<p class="ms-btn">Hi</p>', stop_reason: 'end_turn',
  modelUsage: { 'stub-model-served': {} }, usage: { output_tokens: 2 }, ...over,
});
const signedIn = (authMethod, loggedIn = true) => JSON.stringify({ loggedIn, authMethod });
const stub = (over) => ({
  PATH: [bin, process.env.PATH].join(delimiter),
  STUB_AUTH: signedIn('claude.ai'), STUB_REPLY: reply(), STUB_LOG: LOG, ...over,
});
const calls = () => {
  const lines = existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n') : [];
  rmSync(LOG, { force: true });
  return lines.map((l) => JSON.parse(l));
};

const newRun = (out) => {
  const [name] = readdirSync(out);
  return { name, dir: join(out, name), ...JSON.parse(readFileSync(join(out, name, 'results.json'), 'utf8')) };
};

// --- The CLI, with the network cut ----------------------------------------

const GUARD = `data:text/javascript,${encodeURIComponent(`
import { Socket } from 'node:net';
Socket.prototype.connect = () => { throw new Error('NETWORK USED'); };
globalThis.fetch = () => { throw new Error('NETWORK USED'); };
`)}`;
const node = (args, env = {}) => {
  const { MINSTYLE_EVALS_MODEL: _, ...rest } = process.env;
  const r = spawnSync(process.execPath, ['--import', GUARD, ...args], { env: { ...rest, ...stub(), ...env }, encoding: 'utf8' });
  return { code: r.status, output: r.stdout + r.stderr };
};
const cli = (args, env) => node([fileURLToPath(new URL('run.mjs', import.meta.url)), ...args], env);

// The guard has to work for the rest to mean anything.
for (const attempt of ['await fetch("http://127.0.0.1:9")', '(await import("node:http")).get("http://127.0.0.1:9")']) {
  const r = node(['--input-type=module', '-e', attempt]);
  ok(r.code !== 0 && r.output.includes('NETWORK USED'), `the network guard let this through: ${attempt}`);
}

const configured = { MINSTYLE_EVALS_MODEL: 'stub-model' };
const usage = [
  ['live without a model', ['--live'], {}, 'No model'],
  ['live without Claude Code', ['--live'], { ...configured, PATH: scratch }, 'not found'],
  ['live without signing in', ['--live'], { ...configured, STUB_AUTH: signedIn('none', false) }, 'not signed in'],
  ['live on an API key', ['--live'], { ...configured, STUB_AUTH: signedIn('api_key') }, 'would be billed'],
  ['live and offline', ['--live', '--offline'], configured, 'mutually exclusive'],
  ['unknown option', ['--lve'], configured, '--lve'],
  ['zero repetitions', ['--reps', '0'], configured, '--reps'],
];
for (const [what, args, env, message] of usage) {
  const r = cli(args, env);
  same(r.code, 2, `exit code, ${what}`);
  ok(r.output.includes(message), `${what}: message should mention "${message}"`);
}

// Fully configured but without --live: the plan, and nothing else.
const plan = cli(['--reps', '3', '--out', join(scratch, 'plan')], configured);
same(plan.code, 0, 'exit code, plan');
ok(plan.output.includes('60 calls') && plan.output.includes('Nothing was sent'), 'plan: wrong output');

// --- The simulated run ----------------------------------------------------

const offline = cli(['--offline', '--out', join(scratch, 'offline')], configured);
same(offline.code, 0, `exit code, offline (${offline.output.slice(-300)})`);

same(calls().length, 0, 'calls made without --live');

const simulated = newRun(join(scratch, 'offline'));
ok(simulated.simulated === true && simulated.model === null && /SIMULATED/.test(simulated.warning), 'results.json is not labelled as simulated');
ok(simulated.name.startsWith('simulated-'), 'the directory is not labelled as simulated');
for (const line of offline.output.split('\n').filter((l) => /\d/.test(l))) {
  ok(line.startsWith('[simulated] '), `unlabelled simulated output: ${line}`);
}

for (const [condition, tasks] of Object.entries(FIXTURES)) {
  for (const [task, { expected }] of Object.entries(tasks)) {
    const r = simulated.records.find((x) => x.condition === condition && x.task === task);
    same(
      { status: r?.status, pass: r?.pass, classes: [r?.valid, r?.classes] },
      { status: expected.status, pass: expected.pass, classes: expected.classes },
      `${condition}/${task}`,
    );
    /* Codes are only required to be there: a rule added to the validator may
       legitimately find more in a faulty fixture. */
    for (const code of expected.codes) {
      ok(r?.problems.some((p) => p.code === code), `${condition}/${task}: ${code} missing`);
    }
  }
}

const statuses = (over) => ({ checked: 0, 'no-class': 0, empty: 0, unparseable: 0, truncated: 0, refused: 0, failed: 0, ...over });
same(
  simulated.summary,
  {
    without: {
      responses: 10, passed: 2, passRate: 0.2, classes: 25, valid: 20, validClassRate: 0.8,
      statuses: statuses({ checked: 6, 'no-class': 1, unparseable: 1, refused: 1, failed: 1 }),
    },
    with: {
      responses: 10, passed: 5, passRate: 0.5, classes: 22, valid: 21, validClassRate: 21 / 22,
      statuses: statuses({ checked: 7, empty: 1, unparseable: 1, truncated: 1 }),
    },
  },
  'simulated summary',
);

/* Nothing to count: null, not NaN and not a perfect score. Compared directly,
   since JSON would turn a NaN into null. */
const none = summarize([]);
ok(none.passRate === null && none.validClassRate === null, 'rates without any response');
same(extractHtml('~~~\n<p>a</p>\n~~~\n```css\n.ms-x{}\n```'), '<p>a</p>', 'code block extraction');

// --- Tasks and conditions -------------------------------------------------

same(TASKS.length, 10, 'number of tasks');
for (const { id, prompt } of TASKS) {
  // `minstyle.io` is the only trace of the framework a prompt may carry.
  ok(!/\bms-|\bclass|\bmodifier|\baxis|\bintent\b|\bvariant/i.test(prompt), `${id}: the prompt leaks the grammar`);
}
const system = conditions();
same(system.without, undefined, 'system prompt without artifacts');
for (const { path, text } of artifacts()) ok(system.with.includes(text.trim()), `${path} is not in the "with" condition`);
ok(system.with.includes('npx minstyle.io check') && system.with.includes('## ms-btn'), 'the artifacts look empty');

// --- The adapter, against the stub ----------------------------------------

const ask = (env, input) => {
  try {
    return complete({ model: 'stub-model', prompt: 'Hello', ...input }, { ...stub(), ...env });
  } catch (e) {
    return { error: e.message };
  }
};

const plain = ask({
  // Any of these would bill another account or change the answers.
  ANTHROPIC_API_KEY: 'x', ANTHROPIC_AUTH_TOKEN: 'x', ANTHROPIC_BASE_URL: 'x', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_EFFORT: 'max',
  CLAUDE_CONFIG_DIR: 'kept', CLAUDE_CODE_OAUTH_TOKEN: 'kept',
});
same(
  plain,
  { text: '<p class="ms-btn">Hi</p>', stop: 'complete', stopReason: 'end_turn', model: 'stub-model-served', usage: { output_tokens: 2 } },
  'response',
);
const [seen] = calls();
same(seen.env.sort(), ['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR'], 'environment passed on');
same([seen.prompt, seen.system], ['Hello', null], 'prompts');
const after = (flag) => seen.args[seen.args.indexOf(flag) + 1];
same([after('--model'), after('--tools'), after('--system-prompt')], ['stub-model', '', ''], 'model, tools and system prompt');
ok(seen.args.includes('--safe-mode') && seen.args.includes('--strict-mcp-config'), "the user's own configuration is loaded");
ok(!existsSync(seen.cwd), 'the working directory was left behind');

ask({}, { system: 'Rules' });
same(calls()[0].system, 'Rules', 'system prompt');

same(ask({ STUB_REPLY: reply({ stop_reason: 'max_tokens' }) }).stop, 'truncated', 'max_tokens');
same(ask({ STUB_REPLY: reply({ stop_reason: 'refusal', result: '' }) }).stop, 'refused', 'refusal');
for (const [what, env, message] of [
  ['unknown stop_reason', { STUB_REPLY: reply({ stop_reason: 'tool_use' }) }, 'unexpected stop_reason "tool_use"'],
  ['API error', { STUB_REPLY: reply({ is_error: true, result: 'limit reached' }) }, 'limit reached'],
  ['interrupted run', { STUB_REPLY: reply({ subtype: 'error_during_execution', result: undefined }) }, 'error_during_execution'],
  ['output that is not JSON', { STUB_REPLY: 'nope' }, 'claude exited with 0: nope'],
]) {
  const r = ask(env);
  ok(r.error?.includes(message), `${what}: unexpected outcome "${r.error}"`);
}
calls();

// --- A whole live run, against the stub -----------------------------------

const run = cli(['--live', '--out', join(scratch, 'live')], { ...configured, STUB_FAIL_FIRST: '1' });
same(run.code, 1, `exit code, live run with a failed call (${run.output.slice(-300)})`);
ok(run.output.startsWith('20 calls'), 'the number of calls is not announced first');
const made = calls();
same(made.length, 20, 'calls made');
const [without, withArtifacts] = [made.filter((c) => c.system === null), made.filter((c) => c.system !== null)];
same(without.map((c) => c.prompt), withArtifacts.map((c) => c.prompt), 'prompts differ between conditions');
same(without.length, 10, 'calls without artifacts');

const live = newRun(join(scratch, 'live'));
same([live.simulated, live.model, live.records.length], [false, 'stub-model', 20], 'live results');
ok(live.version && !Number.isNaN(Date.parse(live.date)), 'live results: version or date missing');
same(
  [live.summary.without.responses, live.summary.without.passed, live.summary.without.statuses.failed],
  [10, 9, 1],
  'a failed call must stay in the denominator',
);
const files = readdirSync(live.dir, { recursive: true }).filter((f) => /\.(txt|html|json)$/.test(f));
same(files.length, 41, 'files written');

rmSync(scratch, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log('Evals self-test: conforms (simulated responses, no network).');
