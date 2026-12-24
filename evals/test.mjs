/* Offline self-test of the harness. No request leaves the machine: the CLI
   runs in a process where opening a socket throws, and the adapter is given
   a stub in place of fetch, or a server on the loopback interface. */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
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
const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const block = (index, content_block, ...deltas) => [
  { type: 'content_block_start', index, content_block },
  ...deltas.map((delta) => ({ type: 'content_block_delta', index, delta })),
  { type: 'content_block_stop', index },
];
const text = (index, ...parts) => block(index, { type: 'text', text: '' }, ...parts.map((t) => ({ type: 'text_delta', text: t })));
const START = { type: 'message_start', message: { model: 'stub-model-served', content: [], usage: { input_tokens: 1, output_tokens: 1 } } };
const BLOCKS = [
  ...block(0, { type: 'thinking', thinking: '' }, { type: 'thinking_delta', thinking: 'Hm' }, { type: 'signature_delta', signature: 'x' }),
  { type: 'ping' },
  ...text(1, '<p class=', '"ms-btn">'),
  { type: 'some_future_event' },
  ...text(2, 'Hé</p>'),
];
const events = (stop_reason = 'end_turn', blocks = BLOCKS) => [
  START,
  ...blocks,
  { type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 2 } },
  { type: 'message_stop' },
];
const answer = (...args) => new Response(sse(events(...args)));
const apiError = (status, type, extra, headers) =>
  json(status, { type: 'error', error: { type, message: 'stub', ...extra } }, headers);

/** Plays `replies` in order; an Error is thrown, a Response returned. */
async function call(replies, input) {
  const requests = [];
  const waits = [];
  const outcome = await complete(
    { apiKey: KEY, model: 'stub-model', prompt: 'Hello', maxTokens: 50, ...input },
    {
      silence: 200,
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
same(JSON.parse(request.body), { model: 'stub-model', max_tokens: 50, stream: true, messages: [{ role: 'user', content: 'Hello' }] }, 'request body');
const TEXT = '<p class="ms-btn">Hé</p>';
same([plain.text, plain.stop, plain.model, plain.attempts], [TEXT, 'complete', 'stub-model-served', 1], 'response');
same(plain.usage, { input_tokens: 1, output_tokens: 2 }, 'usage');

const withSystem = await call([answer()], { system: 'Rules' });
same(
  JSON.parse(withSystem.requests[0].body).system,
  [{ type: 'text', text: 'Rules', cache_control: { type: 'ephemeral' } }],
  'system prompt',
);

same((await call([answer('max_tokens')])).stop, 'truncated', 'max_tokens');
same((await call([answer('refusal', [])])).stop, 'refused', 'refusal');
ok(/unexpected stop_reason "tool_use"/.test((await call([answer('tool_use')])).error), 'unknown stop_reason accepted');
ok(/malformed/.test((await call([new Response('<html>proxy page</html>')])).error), 'malformed response accepted');

const lost = () => new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
const overloaded = { type: 'error', error: { type: 'overloaded_error', message: 'stub' } };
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
  ['error in the stream', [new Response(sse([START, ...BLOCKS, overloaded]))], 1, [], 'interrupted by overloaded_error: stub'],
  ['stream without an end', [new Response(sse(events().slice(0, -1)))], 1, [], 'cut before its end'],
];
for (const [what, replies, attempts, waits, message] of errors) {
  const r = await call(replies);
  same([r.requests.length, r.waits], [attempts, waits], `${what}: attempts and waits`);
  ok(message ? r.error?.includes(message) : r.error === undefined, `${what}: unexpected outcome "${r.error}"`);
}

/* Timing needs the real fetch, against a local server: `play` writes the
   response, and the test ends the connection if the adapter did not. */
async function stream(play) {
  let requests = 0;
  const server = createServer((_, res) => {
    requests++;
    play(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const outcome = await complete(
    { apiKey: KEY, model: 'stub-model', prompt: 'Hello', maxTokens: 50 },
    { fetch: (_, init) => fetch(`http://127.0.0.1:${server.address().port}`, init), sleep: async () => {}, silence: 400 },
  ).catch((e) => ({ error: e.message }));
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  return { ...outcome, requests };
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* Sent in 12 pieces cut anywhere, inside the "é" as well, over more than twice
   the silence allowed. */
const bytes = Buffer.from(sse(events()));
const accent = bytes.indexOf('é') + 1;
const slow = await stream(async (res) => {
  const cuts = [0, ...Array.from({ length: 10 }, (_, i) => Math.floor((accent * (i + 1)) / 10)), accent + 20];
  for (const [i, cut] of cuts.entries()) {
    res.write(bytes.subarray(cut, cuts[i + 1]));
    await pause(80);
  }
  res.end();
});
same([slow.text, slow.stop, slow.error], [TEXT, 'complete', undefined], 'a slow response that keeps coming');

for (const [what, play, message] of [
  ['no response at all', () => {}, 'nothing received for 0.4 s'],
  ['silence halfway', (res) => res.write(sse([START, ...BLOCKS])), 'nothing received for 0.4 s'],
  ['connection cut halfway', (res) => res.write(sse([START, ...BLOCKS]), () => res.destroy()), 'network: '],
]) {
  const r = await stream(play);
  ok(r.error?.includes(message), `${what}: unexpected outcome "${r.error}"`);
  // Generation may have started: a second request could be billed twice.
  same(r.requests, 1, `${what}: requests`);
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
