# Evals

Does the documentation the package ships for agents make a model write valid
minstyle.io markup? Ten page-building tasks run twice, without and with those
files, and every answer goes through `minstyle check`.

This directory is not part of the npm package.

## Run

The generated files must exist: `npm run build && npm run docs`.

```bash
npm run evals                                   # the plan: number of calls, input size. Sends nothing.
npm run evals -- --offline                      # replays the simulated responses, no network
npm run evals -- --live --model <model-id>      # calls the model, billed to your key
npm run test:evals                              # self-test of the harness, offline
```

A live run needs `ANTHROPIC_API_KEY` in the environment and a model, given by
`--model` or `MINSTYLE_EVALS_MODEL`. There is no default model. Calls are made
one after the other.

| Option | Default | |
| --- | --- | --- |
| `--reps <n>` | 1 | Responses per task and condition. |
| `--max-tokens <n>` | 16000 | Output limit per response, including any reasoning the model does. |
| `--out <dir>` | `evals/results` | Git-ignored. Each run gets its own directory. |

Exit code: 0 when the run is complete, 1 when at least one call failed, 2 on a
usage error (missing model or key, unknown option).

Each run directory holds the raw responses, the HTML that was validated, and
`results.json`: model, date, package version, limits, a summary per condition
and one record per response. A simulated run says so in its directory name, in
`results.json` and in everything it prints. **Its rates come from hand-written
fixtures: never publish them.**

## Conditions

The user prompt is the same, character for character, in both conditions. It
names minstyle.io and describes a page, without any class name or rule.

- **without**: nothing else.
- **with**: a system prompt containing the `AGENTS.md` written by the real
  `minstyle init`, and the generated `SKILL.md`. `CLAUDE.md` (an import of
  `AGENTS.md`) and the Cursor rule (the same text) would only repeat it.

## Metrics

- **Tasks passing the check**: responses with at least one `ms-*` class and
  zero errors, over all responses requested. Warnings don't count.
- **Valid class rate**: occurrences of `ms-*` classes that are in the manifest,
  over all occurrences of `ms-*` classes in the validated responses. `n/a` when
  there are none.

Both come from `tools/check.mjs`, so a new rule applies here as it is. Like the
validator, they ignore comments, scripts and class attributes built
dynamically.

Zero errors on nothing is not a success. These responses never pass, stay in
the denominator of the first metric, and are reported by name:

| Status | |
| --- | --- |
| `no-class` | Markup without a single `ms-*` class. |
| `empty` | No text. |
| `unparseable` | No HTML tag, or a document that stops inside a tag. |
| `truncated` | Stopped by the output or context limit. |
| `refused` | Declined by the model. |
| `failed` | The call failed, after retries where they made sense. |

When an answer has HTML code blocks, only those are validated.

A run with failed calls is incomplete: its rates describe the API as much as
the model, so run it again rather than compare it.

## Limits

- Ten tasks and one repetition are a small sample: a few points between two
  runs mean nothing. Use `--reps`, and publish the number of responses with
  any rate.
- Valid is not good. Nothing here looks at the rendered page, its
  accessibility, or whether the brief was followed.
- A page using two classes counts as much as a page using fifty, and an unknown
  class repeated ten times counts ten times.
- One question, one answer. A real agent can open the full class list and run
  `minstyle check` to correct itself, as `AGENTS.md` tells it to; here it can do
  neither.
- `SKILL.md` is always in context here. In a project, the agent has to decide to
  load it.
- Models may know an earlier version of the framework, whose classes had no
  prefix. Such an answer is mostly reported as `no-class`.
- The model runs with the provider's default settings, which vary between
  models.

## Files

- `run.mjs`: command line, loop, results.
- `tasks.mjs`: the prompts and the two conditions.
- `score.mjs`: from a response to a verdict.
- `anthropic.mjs`: the provider. Another one is a module with the same exports.
- `fixtures.mjs`: the simulated responses and their expected verdicts.
- `test.mjs`: the self-test.
