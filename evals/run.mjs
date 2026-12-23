/* Does shipping SKILL.md and AGENTS.md make a model write valid markup?
   Runs every task with and without them and validates the answers.

   Nothing is sent without --live: the default only prints the plan. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { KEY_ENV, MAX_ATTEMPTS, complete } from './anthropic.mjs';
import { FIXTURES } from './fixtures.mjs';
import { STATUSES, extractHtml, grade, summarize } from './score.mjs';
import { TASKS, conditions } from './tasks.mjs';

const MODEL_ENV = 'MINSTYLE_EVALS_MODEL';
const USAGE = `usage: npm run evals -- [options]

  (no mode)           print the plan and stop, no call made
  --live              call the model, billed to the key in ${KEY_ENV}
  --offline           replay the simulated responses, no network

  --model <model-id>  required with --live, or ${MODEL_ENV}
  --reps <n>          responses per task and condition (default 1)
  --max-tokens <n>    output limit per response (default 16000)
  --out <dir>         where runs are written (default evals/results)`;

const WARNING = 'SIMULATED: hand-written responses, no model involved. Not a measurement, do not publish.';

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

function options(argv, env) {
  const { values } = parseArgs({
    args: argv,
    options: {
      live: { type: 'boolean', default: false },
      offline: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
      model: { type: 'string', default: env[MODEL_ENV] ?? '' },
      reps: { type: 'string', default: '1' },
      'max-tokens': { type: 'string', default: '16000' },
      out: { type: 'string', default: root('evals/results') },
    },
  });

  const positive = (name) => {
    if (!/^[1-9]\d*$/.test(values[name])) throw new Error(`--${name} must be a positive integer`);
    return Number(values[name]);
  };
  if (values.live && values.offline) throw new Error('--live and --offline are mutually exclusive');
  if (values.live && !values.model) {
    throw new Error(`No model: a live run needs --model <model-id> or ${MODEL_ENV}. There is no default.`);
  }
  if (values.live && !env[KEY_ENV]?.trim()) {
    throw new Error(`No API key: a live run needs ${KEY_ENV} in the environment.`);
  }
  return { ...values, reps: positive('reps'), maxTokens: positive('max-tokens') };
}

const percent = (rate) => (rate === null ? 'n/a' : `${(rate * 100).toFixed(1)}%`);

function print(summary, tag) {
  for (const [condition, s] of Object.entries(summary)) {
    const excluded = STATUSES.filter((status) => status !== 'checked' && s.statuses[status] > 0)
      .map((status) => `${s.statuses[status]} ${status}`);
    console.log(`${tag}${condition} artifacts`);
    console.log(`${tag}  tasks passing the check  ${percent(s.passRate)} (${s.passed}/${s.responses})`);
    console.log(`${tag}  valid class rate         ${percent(s.validClassRate)} (${s.valid}/${s.classes})`);
    if (excluded.length > 0) console.log(`${tag}  counted as not passing   ${excluded.join(', ')}`);
  }
}

/** Returns the exit code: 0 done, 1 incomplete (failed calls), 2 usage. */
export async function main(argv, env, io = {}) {
  let opts;
  let manifest;
  let systems;
  try {
    opts = options(argv, env);
    if (opts.help) {
      console.log(USAGE);
      return 0;
    }
  } catch (e) {
    console.error(`${e.message}\n\n${USAGE}`);
    return 2;
  }
  try {
    manifest = JSON.parse(readFileSync(root('dist/minstyle.classes.json'), 'utf8'));
    systems = conditions();
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    console.error(`Generated file not found: ${e.path}\nRun "npm run build && npm run docs" first.`);
    return 2;
  }

  const jobs = Object.entries(systems).flatMap(([condition, system]) =>
    TASKS.flatMap((task) =>
      Array.from({ length: opts.reps }, (_, i) => ({ condition, system, task, rep: i + 1 })),
    ),
  );

  if (!opts.offline) {
    const chars = jobs.reduce((n, j) => n + (j.system?.length ?? 0) + j.task.prompt.length, 0);
    console.log(
      `${jobs.length} calls: ${TASKS.length} tasks x ${Object.keys(systems).length} conditions x ${opts.reps} repetition(s), ` +
        `up to ${MAX_ATTEMPTS} attempts each on temporary errors.\n` +
        `Input: ${chars} characters, very roughly ${Math.ceil(chars / 3000)}k tokens. ` +
        `Output: at most ${jobs.length * opts.maxTokens} tokens.`,
    );
  }
  if (!opts.live && !opts.offline) {
    console.log('Nothing was sent. Add --live to make these calls, or --offline to replay the simulated responses.');
    return 0;
  }

  const tag = opts.offline ? '[simulated] ' : '';
  const date = new Date().toISOString();
  const dir = resolve(opts.out, `${opts.offline ? 'simulated' : 'live'}-${date.replace(/[:.]/g, '-')}`);
  const run = {
    simulated: opts.offline,
    ...(opts.offline && { warning: WARNING }),
    model: opts.offline ? null : opts.model,
    date,
    version: JSON.parse(readFileSync(root('package.json'), 'utf8')).version,
    maxTokens: opts.offline ? null : opts.maxTokens,
    repetitions: opts.reps,
    summary: {},
    records: [],
  };
  if (opts.offline) console.log(`${WARNING}\n`);

  for (const { condition, system, task, rep } of jobs) {
    let response;
    try {
      response = opts.offline
        ? FIXTURES[condition][task.id].response
        : await complete(
            { apiKey: env[KEY_ENV], model: opts.model, system, prompt: task.prompt, maxTokens: opts.maxTokens },
            io,
          );
    } catch (e) {
      response = { text: '', stop: 'failed', error: e.message };
    }

    const { text, ...meta } = response;
    const html = extractHtml(text);
    const base = join(dir, condition, `${task.id}-${rep}`);
    mkdirSync(join(dir, condition), { recursive: true });
    writeFileSync(`${base}.txt`, text);
    writeFileSync(`${base}.html`, html);

    const record = { condition, task: task.id, rep, ...meta, ...grade({ stop: meta.stop, html }, `${base}.html`, manifest) };
    run.records.push(record);
    run.summary = Object.fromEntries(
      Object.keys(systems).map((c) => [c, summarize(run.records.filter((r) => r.condition === c))]),
    );
    // Saved after every call: an interrupted run keeps what was paid for.
    writeFileSync(join(dir, 'results.json'), `${JSON.stringify(run, null, 2)}\n`);

    const codes = [...new Set(record.problems.map((p) => p.code))].join(' ');
    const verdict = record.status === 'checked' ? (record.pass ? 'pass' : 'fail') : record.status;
    console.log(`${tag}${condition.padEnd(8)}${task.id.padEnd(15)}${verdict.padEnd(12)}${record.error ?? codes}`.trimEnd());
  }

  console.log('');
  print(run.summary, tag);
  console.log(`\n${tag}Written to ${dir}`);
  if (opts.offline) {
    console.log(WARNING);
    return 0;
  }

  const failed = run.records.filter((r) => r.status === 'failed').length;
  if (failed > 0) console.error(`${failed} call(s) failed: this run is incomplete, do not compare its rates.`);
  return failed > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
