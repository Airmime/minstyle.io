/* Anthropic Messages API adapter, the only file that knows a provider.

   Another provider is another module exporting the same three names:
   - KEY_ENV: the environment variable holding its key;
   - MAX_ATTEMPTS: how many requests one call can turn into;
   - complete({ apiKey, model, system, prompt, maxTokens }) resolving to
     { text, stop, model, usage, … } where `stop` is "complete", "truncated"
     or "refused", and throwing on anything else. */

export const KEY_ENV = 'ANTHROPIC_API_KEY';
export const MAX_ATTEMPTS = 3;

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';

/* The longest silence allowed, not the longest response: streaming keeps a slow
   answer alive. Below the 300 s after which Node's fetch gives up by itself, so
   that a silence is always reported as such and not as a network error. */
const SILENCE = 280_000;
const LONGEST_WAIT = 60;

const STOP = {
  end_turn: 'complete',
  stop_sequence: 'complete',
  max_tokens: 'truncated',
  model_context_window_exceeded: 'truncated',
  refusal: 'refused',
};

const parse = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

/** Assembles a streamed message, calling `alive` whenever something arrives. */
async function read(body, alive) {
  const decoder = new TextDecoder();
  const message = { text: '' };
  let rest = '';

  for await (const chunk of body) {
    alive();
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop();

    // The type is repeated in the data, so the `event:` lines can be skipped.
    for (const line of lines.filter((l) => l.startsWith('data:'))) {
      const event = parse(line.slice('data:'.length));
      if (event?.type === 'message_start') {
        message.model = event.message.model;
        message.usage = event.message.usage;
      } else if (event?.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        message.text += event.delta.text;
      } else if (event?.type === 'message_delta') {
        message.stopReason = event.delta.stop_reason;
        // Running totals, limited to the counts that changed.
        message.usage = { ...message.usage, ...event.usage };
      } else if (event?.type === 'error') {
        return { ...message, error: event.error };
      } else if (event?.type === 'message_stop') {
        return { ...message, ended: true };
      }
    }
  }
  return message;
}

export async function complete(
  { apiKey, model, system, prompt, maxTokens },
  { fetch = globalThis.fetch, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), silence = SILENCE } = {},
) {
  /* No sampling parameter, thinking or effort setting: the model runs with
     its defaults. The system prompt is the same for every task, so it's
     marked cacheable: repeated input is billed at the cached rate. */
  const body = JSON.stringify({
    model,
    max_tokens: maxTokens,
    stream: true,
    ...(system && { system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] }),
    messages: [{ role: 'user', content: prompt }],
  });

  // Some runtime errors quote the offending header, key included.
  const fail = (message) => new Error(message.replaceAll(apiKey.trim(), '[redacted]'));

  for (let attempt = 1; ; attempt++) {
    let response;
    let message;
    let raw;
    let failure;
    let wait = 2 ** attempt;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), silence);

    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': API_VERSION,
        },
        body,
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.ok) message = await read(response.body, () => timer.refresh());
      else raw = await response.text();
    } catch (e) {
      const timedOut = controller.signal.aborted;
      failure = timedOut ? `nothing received for ${silence / 1000} s` : `network: ${e.cause?.message || e.cause?.code || e.message}`;
      /* Retried only if the request itself failed. After a timeout or a cut
         response the call may have been billed already, and an error without
         a cause was raised before sending anything. */
      if (timedOut || response || !e.cause) throw fail(failure);
    } finally {
      clearTimeout(timer);
    }

    if (response) {
      if (response.ok) {
        const { text, stopReason, model: served, usage, error, ended } = message;
        // Not retried either: what was generated so far may be billed.
        if (error) throw fail(`interrupted by ${error.type}: ${error.message}`);
        if (!served) throw fail('malformed response: not a message stream');
        if (!ended) throw fail('response cut before its end');
        const stop = STOP[stopReason];
        if (!stop) throw fail(`unexpected stop_reason "${stopReason}"`);
        return { text, stop, stopReason, model: served, usage, attempts: attempt };
      }

      const { type, message: reason, details } = parse(raw)?.error ?? {};
      failure = `HTTP ${response.status}${type ? ` ${type}: ${reason}` : ''}`;
      wait = Number(response.headers.get('retry-after')) || wait;

      const temporary = response.status === 429 || response.status >= 500;
      // A spend cap is a 429 too, but no wait of ours will lift it.
      if (!temporary || details?.error_code === 'enforced_spend_limit_reached' || wait > LONGEST_WAIT) {
        throw fail(failure);
      }
    }

    if (attempt === MAX_ATTEMPTS) throw fail(`${failure} (after ${attempt} attempts)`);
    await sleep(wait);
  }
}
