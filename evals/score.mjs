/* From a response to the two metrics.
   Every verdict comes from tools/check.mjs: a rule added there counts here
   without touching this file. */

import { check } from '../tools/check.mjs';

/* Every response ends up in exactly one of these. Only `checked` can pass:
   the others gave the validator nothing it could vouch for, and zero errors
   on nothing is not a success. */
export const STATUSES = ['checked', 'no-class', 'empty', 'unparseable', 'truncated', 'refused', 'failed'];

const FENCE = /^[ \t]*(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/gm;

/** The markup of a response: its HTML code blocks if it has any, or all of it. */
export function extractHtml(text) {
  const blocks = [...text.matchAll(FENCE)]
    .filter(([, , lang]) => /^(html?)?$/i.test(lang.trim()))
    .map(([, , , body]) => body);
  return (blocks.length > 0 ? blocks.join('\n') : text).trim();
}

/* Counts what the validator sees rather than scanning a second time. Against
   an empty manifest every `ms-*` occurrence is reported exactly once, as
   unknown (MS001) or as a V2 name (MS002): that's the total. Against the
   real one, the same two codes are the occurrences it doesn't contain. */
const UNKNOWN = new Set(['MS001', 'MS002']);
const countUnknown = (problems) => problems.filter((p) => UNKNOWN.has(p.code)).length;

/** Verdict on a response already written to `file` by the caller. */
export function grade({ stop, html }, file, manifest) {
  const verdict = (status, extra) => ({ status, pass: false, classes: 0, valid: 0, problems: [], ...extra });

  if (stop !== 'complete') return verdict(stop);
  if (html === '') return verdict('empty');
  // No tag at all, or cut in the middle of one.
  if (!/<[a-z][^>]*>/i.test(html) || /<\/?[a-z][^>]*$/i.test(html)) return verdict('unparseable');

  const classes = countUnknown(check([file], []));
  const problems = check([file], manifest).map(({ file: _, ...p }) => p);
  if (classes === 0) return verdict('no-class', { problems });

  return verdict('checked', {
    pass: !problems.some((p) => p.severity === 'error'),
    classes,
    valid: classes - countUnknown(problems),
    problems,
  });
}

/* A failed or unusable response stays in the pass-rate denominator. The class
   rate has no class to count there, and is null, never 0 or 1, when no
   response had any. */
export function summarize(records) {
  const sum = (key) => records.reduce((n, r) => n + r[key], 0);
  const passed = records.filter((r) => r.pass).length;
  const classes = sum('classes');
  const valid = sum('valid');
  return {
    responses: records.length,
    passed,
    passRate: records.length > 0 ? passed / records.length : null,
    classes,
    valid,
    validClassRate: classes > 0 ? valid / classes : null,
    statuses: Object.fromEntries(
      STATUSES.map((s) => [s, records.filter((r) => r.status === s).length]),
    ),
  };
}
