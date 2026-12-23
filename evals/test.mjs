/* Offline self-test of the harness. No request leaves the machine: the CLI
   runs in a process where opening a socket throws, and the adapter is given
   a stub in place of fetch. */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEY_ENV, MAX_ATTEMPTS, complete } from './anthropic.mjs';
import { FIXTURES } from './fixtures.mjs';
import { main } from './run.mjs';
import { extractHtml, summarize } from './score.mjs';
import { TASKS, artifacts, conditions } from './tasks.mjs';

const failures = [];
const same = (actual, expected, what) => {
  const [a, e] = [actual, expected].map((v) => JSON.stringify(v));
  if (a !== e) failures.push(`${what}: got ${a}, expected ${e}`);
};
const ok = (value, what) => { if (!value) failures.push(what); };

const scratch = mkdtempSync(join(tmpdir(), 'minstyle-evals-test-'));
const KEY = 'fake-key-for-the-self-test';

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
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => k !== KEY_ENV && k !== 'MINSTYLE_EVALS_MODEL'),
  );
  const r = spawnSync(process.execPath, ['--import', GUARD, ...args], { env: { ...clean, ...env }, encoding: 'utf8' });
  return { code: r.status, output: r.stdout + r.stderr };
};
const cli = (args, env) => node([fileURLToPath(new URL('run.mjs', import.meta.url)), ...args], env);

// The guard has to work for the rest to mean anything.
for (const attempt of ['await fetch("http://127.0.0.1:9")', '(await import("node:http")).get("http://127.0.0.1:9")']) {
  const r = node(['--input-type=module', '-e', attempt]);
  ok(r.code !== 0 && r.output.includes('NETWORK USED'), `the network guard let this through: ${attempt}`);
}

const configured = { [KEY_ENV]: KEY, MINSTYLE_EVALS_MODEL: 'stub-model' };
const usage = [
  ['live without a model', ['--live'], { [KEY_ENV]: KEY }, 'No model'],
  ['live without a key', ['--live', '--model', 'stub-model'], {}, KEY_ENV],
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
ok(!plan.output.includes(KEY), 'plan: the key was printed');

// --- The simulated run ----------------------------------------------------

const offline = cli(['--offline', '--out', join(scratch, 'offline')], configured);
same(offline.code, 0, `exit code, offline (${offline.output.slice(-300)})`);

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
ok(system.with.includes('npx minstyle check') && system.with.includes('## ms-btn'), 'the artifacts look empty');

// --- The adapter, against a stub ------------------------------------------

const json = (status, body, headers) => new Response(JSON.stringify(body), { status, headers });
const answer = (over) =>
  json(200, {
    model: 'stub-model-served',
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '<p class="ms-btn">' }, { type: 'text', text: 'Hi</p>' }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 1, output_tokens: 2 },
    ...over,
  });
const apiError = (status, type, extra, headers) =>
  json(status, { type: 'error', error: { type, message: 'stub', ...extra } }, headers);

/** Plays `replies` in order; an Error is thrown, a Response returned. */
async function call(replies, input) {
  const requests = [];
  const waits = [];
  const outcome = await complete(
    { apiKey: KEY, model: 'stub-model', prompt: 'Hello', maxTokens: 50, ...input },
    {
      fetch: async (url, init) => {
        requests.push({ url, ...init });
        const reply = replies.shift();
        if (reply instanceof Error) throw reply;
        return reply;
      },
      sleep: async (s) => waits.push(s),
    },
  ).catch((e) => ({ error: e.message }));
  return { ...outcome, requests, waits };
}

const plain = await call([answer()]);
const [request] = plain.requests;
same([request.url, request.method], ['https://api.anthropic.com/v1/messages', 'POST'], 'request line');
same(request.headers, { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2026-10-21' }, 'request headers');
same(JSON.parse(request.body), { model: 'stub-model', max_tokens: 50, messages: [{ role: 'user', content: 'Hello' }] }, 'request body');
same([plain.text, plain.stop, plain.model, plain.attempts], ['<p class="ms-btn">Hi</p>', 'complete', 'stub-model-served', 1], 'response');

const withSystem = await call([answer()], { system: 'Rules' });
same(
  JSON.parse(withSystem.requests[0].body).system,
  [{ type: 'text', text: 'Rules', cache_control: { type: 'ephemeral' } }],
  'system prompt',
);

same((await call([answer({ stop_reason: 'max_tokens' })])).stop, 'truncated', 'max_tokens');
same((await call([answer({ stop_reason: 'refusal', content: [] })])).stop, 'refused', 'refusal');
ok(/unexpected stop_reason "tool_use"/.test((await call([answer({ stop_reason: 'tool_use' })])).error), 'unknown stop_reason accepted');
ok(/malformed/.test((await call([new Response('<html>proxy page</html>')])).error), 'malformed response accepted');

const lost = () => new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
const timeout = () => Object.assign(new Error('timed out'), { name: 'TimeoutError', cause: new Error('x') });
const errors = [
  ['bad request', [apiError(400, 'invalid_request_error')], 1, [], 'HTTP 400 invalid_request_error: stub'],
  ['bad key', [apiError(401, 'authentication_error')], 1, [], 'HTTP 401'],
  ['rate limit, then fine', [apiError(429, 'rate_limit_error', {}, { 'retry-after': '7' }), answer()], 2, [7], undefined],
  ['overloaded throughout', Array.from({ length: 9 }, () => apiError(529, 'overloaded_error')), MAX_ATTEMPTS, [2, 4], 'after 3 attempts'],
  ['wait too long', [apiError(429, 'rate_limit_error', {}, { 'retry-after': '3600' })], 1, [], 'HTTP 429'],
  ['spend cap', [apiError(429, 'rate_limit_error', { details: { error_code: 'enforced_spend_limit_reached' } })], 1, [], 'HTTP 429'],
  ['error without JSON', [new Response('nope', { status: 403 })], 1, [], 'HTTP 403'],
  ['connection lost, then fine', [lost(), answer()], 2, [2], undefined],
  ['connection lost throughout', [lost(), lost(), lost()], MAX_ATTEMPTS, [2, 4], 'ECONNRESET'],
  ['timeout', [timeout()], 1, [], 'no response within'],
];
for (const [what, replies, attempts, waits, message] of errors) {
  const r = await call(replies);
  same([r.requests.length, r.waits], [attempts, waits], `${what}: attempts and waits`);
  ok(message ? r.error?.includes(message) : r.error === undefined, `${what}: unexpected outcome "${r.error}"`);
}

// The real runtime error for a key with a line break quotes the key.
const leak = await call([new TypeError(`Headers.append: "${KEY}" is an invalid header value.`)]);
ok(leak.error.includes('[redacted]') && !leak.error.includes(KEY), 'the key leaked into an error message');

// --- A whole live run, against a stub -------------------------------------

const printed = [];
const { log, error } = console;
console.log = console.error = (line) => printed.push(line);
const bodies = [];
const code = await main(['--live', '--model', 'stub-model', '--out', join(scratch, 'live')], { [KEY_ENV]: KEY }, {
  fetch: async (_, init) => {
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1 ? apiError(400, 'invalid_request_error') : answer();
  },
}).finally(() => Object.assign(console, { log, error }));

same(code, 1, 'exit code, live run with a failed call');
ok(printed[0].startsWith('20 calls'), 'the number of calls is not announced first');
same(bodies.length, 20, 'calls made');
const [before, after] = [bodies.filter((b) => !b.system), bodies.filter((b) => b.system)];
same(before.map((b) => b.messages), after.map((b) => b.messages), 'prompts differ between conditions');
same(before.length, 10, 'calls without artifacts');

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
ok(![...printed, ...files.map((f) => readFileSync(join(live.dir, f), 'utf8'))].join('\n').includes(KEY), 'the key was logged or written');

rmSync(scratch, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(`${failures.length} discrepancy(ies):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

console.log('Evals self-test: conforms (simulated responses, no network).');
