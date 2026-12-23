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

/* Below the 300 s after which Node's fetch gives up by itself, so that a slow
   response is always reported as a timeout and not as a network error. */
const TIMEOUT = 280_000;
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

export async function complete(
  { apiKey, model, system, prompt, maxTokens },
  { fetch = globalThis.fetch, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)) } = {},
) {
  /* No sampling parameter, thinking or effort setting: the model runs with
     its defaults. The system prompt is the same for every task, so it's
     marked cacheable: repeated input is billed at the cached rate. */
  const body = JSON.stringify({
    model,
    max_tokens: maxTokens,
    ...(system && { system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] }),
    messages: [{ role: 'user', content: prompt }],
  });

  // Some runtime errors quote the offending header, key included.
  const fail = (message) => new Error(message.replaceAll(apiKey.trim(), '[redacted]'));

  for (let attempt = 1; ; attempt++) {
    let response;
    let raw;
    let failure;
    let wait = 2 ** attempt;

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
        signal: AbortSignal.timeout(TIMEOUT),
      });
      raw = await response.text();
    } catch (e) {
      const timedOut = e.name === 'TimeoutError';
      failure = timedOut ? `no response within ${TIMEOUT / 1000} s` : `network: ${e.cause?.message || e.cause?.code || e.message}`;
      /* Retried only if the request itself failed. After a timeout or a cut
         response the call may have been billed already, and an error without
         a cause was raised before sending anything. */
      if (timedOut || response || !e.cause) throw fail(failure);
    }

    if (response) {
      const data = parse(raw);

      if (response.ok) {
        if (!Array.isArray(data?.content)) throw fail('malformed response: no content');
        const stop = STOP[data.stop_reason];
        if (!stop) throw fail(`unexpected stop_reason "${data.stop_reason}"`);
        return {
          text: data.content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
          stop,
          stopReason: data.stop_reason,
          model: data.model,
          usage: data.usage,
          attempts: attempt,
        };
      }

      const { type, message, details } = data?.error ?? {};
      failure = `HTTP ${response.status}${type ? ` ${type}: ${message}` : ''}`;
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
