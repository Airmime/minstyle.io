/* Validator behind `minstyle check`.

   Tolerant scan: `class` / `className` attributes are extracted without
   parsing each template language. Accepted trade-off, and documented — an
   attribute whose value is built dynamically is silently ignored rather
   than wrongly flagged. */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { ALIAS, AXES, AXIS_OF, DISABLED_TAGS, MATRIX, UNPREFIXED, V2, allowedWords } from './grammar.mjs';

const EXTENSIONS = new Set(['.html', '.htm', '.erb', '.twig', '.php', '.jsx', '.tsx', '.vue', '.svelte', '.astro']);
const IGNORED = new Set(['node_modules', 'dist', '.git']);

// Template markers: their presence makes the value unanalyzable.
const DYNAMIC = /\{|\}|<%|%>|\$\{/;

const TAG = /<([a-zA-Z][\w:-]*)/g;
/* The unquoted form is not an edge case: HTML minifiers drop the quotes
   around any single-class value, so a minified page — which is exactly what
   a site's CI validates — would otherwise hide every element carrying one
   class. Unquoted values cannot contain whitespace, so they are always a
   single class. */
const CLASS_ATTR =
  /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/;

/* Unanalyzable zones — an example in a comment or a string in a `<script>`
   isn't rendered markup. They're blanked out while keeping line breaks, so
   line numbers stay accurate. */
const INERT = /<!--[\s\S]*?-->|\{\s*\/\*(?:(?!\*\/)[\s\S])*\*\/\s*\}|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/gi;
const blank = (source) =>
  source.replace(INERT, (block) => block.replace(/[^\n]/g, ' '));

export function collectFiles(target) {
  let stat;
  try {
    stat = statSync(target);
  } catch {
    const files = expandGlob(target);
    if (files.length > 0) return files;
    const e = new Error(`path not found: ${target}`);
    e.usage = true;
    throw e;
  }
  if (stat.isFile()) return [target];
  return readdirSync(target, { withFileTypes: true }).flatMap((e) => {
    if (IGNORED.has(e.name) || e.name.startsWith('.')) return [];
    const path = join(target, e.name);
    if (e.isDirectory()) return collectFiles(path);
    return EXTENSIONS.has(extname(e.name)) ? [path] : [];
  });
}

/* Globs — documented quoted, so no shell expands them, and Node only ships
   `globSync` from version 22. Supported: `*`, `**`, `?` and `{a,b}`. An
   existing path always wins, so a file named `[id].html` stays reachable. */
const expandBraces = (pattern) => {
  const group = pattern.match(/\{([^{}]*)\}/);
  if (!group) return [pattern];
  const before = pattern.slice(0, group.index);
  const after = pattern.slice(group.index + group[0].length);
  return group[1].split(',').flatMap((part) => expandBraces(before + part + after));
};

const GLOB_TOKEN = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' };
const toRegExp = (pattern) =>
  new RegExp(
    `^${pattern.replace(/\*\*\/|\*\*|[*?]|[\\^$.+()[\]{}|]/g, (t) => GLOB_TOKEN[t] ?? `\\${t}`)}$`,
  );

function expandGlob(pattern) {
  const files = new Set();
  for (const candidate of expandBraces(pattern)) {
    const segments = candidate.split('/');
    const magic = segments.findIndex((s) => /[*?]/.test(s));
    const literal = magic === -1 ? segments : segments.slice(0, magic);
    const base = literal.join('/') || (candidate.startsWith('/') ? '/' : '.');
    if (!candidate || !existsSync(base)) continue;
    if (magic === -1) {
      for (const file of collectFiles(base)) files.add(file);
      continue;
    }

    const matcher = toRegExp(segments.slice(magic).join('/'));
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        // Same folders skipped as in a directory scan, unless the pattern names them.
        if ((IGNORED.has(e.name) || e.name.startsWith('.')) && !segments.includes(e.name)) continue;
        const path = join(dir, e.name);
        if (e.isDirectory()) walk(path);
        else if (
          matcher.test(relative(base, path).split(sep).join('/')) &&
          // Not `e.isFile()`: a link says nothing about what it points to.
          statSync(path, { throwIfNoEntry: false })?.isFile()
        ) {
          files.add(path);
        }
      }
    };
    if (statSync(base).isDirectory()) walk(base);
  }
  return [...files];
}

const distance = (a, b) => {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previous = d[0]++;
    for (let j = 1; j <= b.length; j++) {
      const current = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return d[b.length];
};

/* Braces hold code in JSX, Svelte, Astro and Twig: the ">" of `() =>` or of a
   comparison doesn't end the tag, and the quotes in there are its own. */
const CODE = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\*[\s\S]*?\*\/|(?<=[\s{])\/\/.*|[{}]/g;
const LITERAL = /^\s*(["'`])([^"'`\\]*)\1\s*$/;

/** Index of the brace closing the one at `open`, -1 when there is none. */
function closingBrace(source, open) {
  CODE.lastIndex = open;
  let depth = 0;
  for (let m = CODE.exec(source); m; m = CODE.exec(source)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}' && --depth === 0) return m.index;
  }
  return -1;
}

/* Reads a tag from the end of its name: its attributes, where it ends, and the
   ranges of code it contains. Code is reduced to `{}` in the attributes, except
   a plain string: `className={"ms-btn"}` is as static as `className="ms-btn"`. */
function readTag(source, start, to) {
  const code = [];
  let attrs = '';
  for (let i = start; i < to; i++) {
    const c = source[i];
    if (c === '>') return { attrs, code, end: i + 1 };

    let close = -1;
    if (c === '"' || c === "'") {
      close = source.indexOf(c, i + 1);
      if (close === -1) return undefined;
      attrs += source.slice(i, close + 1);
    } else if (c === '{') {
      close = closingBrace(source, i);
      if (close !== -1) {
        const literal = source.slice(i + 1, close).match(LITERAL);
        attrs += literal ? `"${literal[2]}"` : '{}';
        if (!literal) code.push([i + 1, close]);
      }
    }

    if (close === -1) attrs += c;
    else i = close;
  }
  return undefined;
}

/** Extracts the elements carrying classes, with their tag and line. */
function elements(source, from = 0, to = source.length) {
  const found = [];
  const tags = new RegExp(TAG);
  tags.lastIndex = from;
  for (let m = tags.exec(source); m && m.index < to; m = tags.exec(source)) {
    const read = readTag(source, tags.lastIndex, to);
    if (!read) continue;
    const { attrs, code, end: next } = read;
    tags.lastIndex = next;
    const classAttr = attrs.match(CLASS_ATTR);
    const value = classAttr?.[1] ?? classAttr?.[2] ?? classAttr?.[3];
    const line = source.slice(0, m.index).split('\n').length;
    const rest = source.slice(next);
    // The element's text, child tags stripped. Stopping at the first "<"
    // would wrongly flag a <span> whose label sits inside a <b>.
    const end = rest.indexOf(`</${m[1]}`);

    found.push({
      tag: m[1].toLowerCase(),
      attrs,
      line,
      content: end === -1 ? '' : rest.slice(0, end).replace(/<[^>]*>/g, ''),
      classes: value !== undefined && !DYNAMIC.test(value) ? value.split(/\s+/).filter(Boolean) : [],
    });
    // Markup passed as a value: `icon={<i className="…" />}`.
    for (const [open, close] of code) found.push(...elements(source, open, close));
  }
  return found;
}

export function check(paths, manifest) {
  const known = new Map(manifest.map((e) => [e.name, e]));
  const blocks = new Set(manifest.filter((e) => e.kind === 'block').map((e) => e.name));
  const problems = [];

  for (const file of paths.flatMap(collectFiles)) {
    const source = blank(readFileSync(file, 'utf8'));
    const nodes = elements(source);
    const allClasses = new Set(nodes.flatMap((n) => n.classes));

    for (const n of nodes) {
      const add = (code, message, suggestion) =>
        problems.push({
          code,
          message,
          suggestion,
          file,
          line: n.line,
          severity: code === 'MS006' ? 'warning' : 'error',
        });

      const modifiers = [];
      const nodeBlocks = [];
      let hasBlock = false;
      // A part, or a name we can't resolve: the matrix can't judge the node.
      let offMatrix = false;

      for (const name of n.classes) {
        if (!name.startsWith('ms-')) {
          if (UNPREFIXED.has(name)) {
            add('MS007', `reserved unprefixed class "${name}"`, `"${UNPREFIXED.get(name)}"`);
          }
          continue;
        }

        if (V2.has(name)) {
          add('MS002', `"${name}" is a V2 class`, V2.get(name));
          offMatrix = true;
          continue;
        }

        const entry = known.get(name);
        if (!entry) {
          const seg = name.slice(3).split('-');
          const last = seg.at(-1);
          const head = `ms-${seg.slice(0, -1).join('-')}`;
          // The forbidden compound name breaks down mechanically.
          // A name the model invents: the target is known,
          // Levenshtein distance wouldn't have found it. Stays MS001 and not
          // MS002: these names never existed, nothing was "renamed".
          const suggestion =
            ALIAS.get(name) ??
            (seg.length > 1 && AXIS_OF.has(last) && blocks.has(head)
              ? `"${head} ms-${last}"`
              : (() => {
                  const [closest] = [...known.keys()]
                    .map((c) => [c, distance(name, c)])
                    .filter(([, d]) => d <= 3)
                    .sort((a, b) => a[1] - b[1]);
                  return closest ? `"${closest[0]}"` : undefined;
                })());
          add('MS001', `unknown class "${name}"`, suggestion);
          offMatrix = true;
          continue;
        }

        if (entry.kind === 'modifier') modifiers.push(entry);
        if (entry.kind === 'block') {
          hasBlock = true;
          nodeBlocks.push(name);
        }
        if (entry.kind === 'part') {
          hasBlock = true;
          offMatrix = true;
          for (const required of entry.requires) {
            if (!allClasses.has(required)) {
              add('MS006', `"${name}" without "${required}" in the file`);
            }
          }
        }
      }

      // MS003 — two modifiers on the same axis.
      const byAxis = new Map();
      for (const m of modifiers) byAxis.set(m.axis, [...(byAxis.get(m.axis) ?? []), m.name]);
      for (const [axis, names] of byAxis) {
        if (names.length > 1) {
          add('MS003', `"${names.join('" and "')}" are on the same axis (${axis})`);
        }
      }

      // MS004 — modifier without a block class on the SAME element. The DOM
      // is never walked upward: ancestry-based attachment wouldn't be
      // verifiable on a partial template.
      if (modifiers.length > 0 && !hasBlock) {
        add('MS004', `"${modifiers.map((m) => m.name).join('", "')}" without a block class`);
      }

      // MS005 — a modifier the block doesn't accept. One block accepting the
      // word is enough. "ms-disabled" and density escape the matrix.
      if (nodeBlocks.length > 0 && !offMatrix && nodeBlocks.every((b) => MATRIX[b])) {
        const accepted = (axis) =>
          AXES[axis].filter((w) => nodeBlocks.some((b) => allowedWords(b, axis).includes(w)));

        for (const { name, axis } of modifiers) {
          if (name === 'ms-disabled' || axis === 'Density') continue;
          const words = accepted(axis).map((w) => `ms-${w}`);
          if (words.includes(name)) continue;

          const subject = `"${name}" on "${nodeBlocks.join('" and "')}"`;
          if (words.length > 0) {
            add(
              'MS005',
              `${subject}: word not accepted on this axis (${axis})`,
              `accepted words: "${words.join('", "')}"`,
            );
          } else {
            const axes = Object.keys(AXES).filter((a) => accepted(a).length > 0);
            add(
              'MS005',
              `${subject}: axis not accepted (${axis})`,
              axes.length > 0 ? `accepted axes: ${axes.join(', ')}` : undefined,
            );
          }
        }
      }

      // MS005b — a native state is exposed to assistive technologies, a
      // class is not.
      if (n.classes.includes('ms-disabled') && DISABLED_TAGS.has(n.tag)) {
        add('MS005b', `"ms-disabled" on <${n.tag}>`, 'use the "disabled" attribute');
      }

      // MS008 — the tooltip pseudo-element isn't reliably exposed.
      if (
        /\bdata-ms-tooltip\b/.test(n.attrs) &&
        !/\baria-label(ledby)?\s*=/.test(n.attrs) &&
        n.content.trim() === ''
      ) {
        add('MS008', 'tooltip without an accessible name', 'add "aria-label"');
      }
    }
  }

  return problems;
}

export function report(problems) {
  const width = Math.max(0, ...problems.map((p) => `${p.file}:${p.line}`.length));
  for (const p of problems) {
    const position = `${p.file}:${p.line}`.padEnd(width);
    console.log(`${p.severity.padEnd(8)}${p.code.padEnd(7)}${position}   ${p.message}`);
    if (p.suggestion) console.log(`${' '.repeat(15 + width)}   → ${p.suggestion}`);
  }

  const errors = problems.filter((p) => p.severity === 'error').length;
  const warnings = problems.length - errors;
  const parts = [];
  if (errors) parts.push(`${errors} error${errors > 1 ? 's' : ''}`);
  if (warnings) parts.push(`${warnings} warning${warnings > 1 ? 's' : ''}`);
  console.log(`\n${parts.join(', ') || 'No errors.'}`);

  return errors;
}
