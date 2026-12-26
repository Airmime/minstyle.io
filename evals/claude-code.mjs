/* Claude Code adapter, the only file that knows where answers come from. It
   runs the installed `claude` on the user's own subscription: there is no key
   to give, and nothing is billed per call.

   Another source is another module exporting the same two names:
   - ready(env): throws if a live run can't start;
   - complete({ model, system, prompt }, env) returning
     { text, stop, model, usage, … } where `stop` is "complete", "truncated"
     or "refused", and throwing on anything else. */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SUBSCRIPTION = ['claude.ai', 'oauth_token'];

const STOP = {
  end_turn: 'complete',
  stop_sequence: 'complete',
  max_tokens: 'truncated',
  model_context_window_exceeded: 'truncated',
  refusal: 'refused',
};

// Only there to end a process that hangs: a long answer takes a few minutes.
const TIMEOUT = 30 * 60_000;

/* An API key or another provider in the environment would take over from the
   subscription and be billed. The other variables are settings, some of them
   inherited when this runs inside Claude Code, that would skew the answers. */
const KEPT = ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN'];
const clean = (env) =>
  Object.fromEntries(Object.entries(env).filter(([k]) => KEPT.includes(k) || !/^(ANTHROPIC|CLAUDE)/.test(k)));

function claude(args, env, options) {
  const r = spawnSync('claude', args, {
    env: clean(env), encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 64 * 1024 * 1024, ...options,
  });
  if (r.error?.code === 'ENOENT') throw new Error('Claude Code not found: a live run needs the `claude` command.');
  if (r.error) throw new Error(`claude: ${r.error.message}`);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`claude exited with ${r.status}: ${(r.stderr || r.stdout).trim().slice(0, 300) || 'no output'}`);
  }
}

export function ready(env) {
  const { loggedIn, authMethod } = claude(['auth', 'status'], env);
  if (!loggedIn) throw new Error('Claude Code is not signed in: run `claude auth login` first.');
  if (!SUBSCRIPTION.includes(authMethod)) {
    throw new Error(`Claude Code is signed in with "${authMethod}", not a subscription: calls would be billed.`);
  }
}

export function complete({ model, system, prompt }, env) {
  /* An empty directory, and neither tools nor the user's own configuration:
     the model must only see the prompts. */
  const cwd = mkdtempSync(join(tmpdir(), 'evals-'));
  try {
    const file = join(cwd, 'system.md');
    if (system) writeFileSync(file, system);

    const data = claude(
      [
        '-p', '--model', model, '--output-format', 'json', '--no-session-persistence',
        '--safe-mode', '--strict-mcp-config', '--tools', '', '--disallowedTools', 'mcp__*',
        ...(system ? ['--system-prompt-file', file] : ['--system-prompt', '']),
      ],
      env,
      { cwd, input: prompt },
    );

    // An API error is reported with the subtype "success": only is_error tells.
    if (data.is_error || data.subtype !== 'success') throw new Error(`claude: ${data.result || data.subtype}`);
    const stop = STOP[data.stop_reason];
    if (!stop) throw new Error(`unexpected stop_reason "${data.stop_reason}"`);
    return {
      text: data.result,
      stop,
      stopReason: data.stop_reason,
      model: Object.keys(data.modelUsage).join(', '),
      usage: data.usage,
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
