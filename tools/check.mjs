/* Validator behind `minstyle check`.

   Tolerant scan: `class` / `className` attributes are extracted without
   parsing each template language. Accepted trade-off, and documented — in an
   attribute built at run time, only the names written out in full are read,
   and the summary counts those attributes.

   A script is read when it's named, never in the scan of a folder: its strings
   also hold ids, addresses and messages, and a build folder is full of them. */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { ALIAS, AXES, AXIS_OF, DISABLED_TAGS, MATRIX, UNPREFIXED, V2, allowedWords } from './grammar.mjs';

const EXTENSIONS = new Set(['.html', '.htm', '.erb', '.twig', '.php', '.jsx', '.tsx', '.vue', '.svelte', '.astro', '.njk', '.liquid', '.hbs', '.ejs']);
const SCRIPTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts']);
const IGNORED = new Set(['node_modules', 'dist', '.git']);

// Template markers: the value is only complete at run time.
const DYNAMIC = /\{|\}|<%|%>|<\?|\?>|\$\{|^\s*\[/;

/* What can still be read there: a name written out in full, as in
   `cx("ms-btn", on && "ms-active")`. A name glued to an expression —
   `ms-${size}`, `"ms-" + size` — is only a fragment. */
const LITERAL_NAME = /(?<![\w$}>-])ms-[a-z0-9]+(?:-[a-z0-9]+)*(?![\w-]|\$?\{|<[%?]|["'`]\s*\+)/g;

/* A condition of a template language renders nothing itself: without it, a name
   glued to it — `{% if on %}ms-active{% endif %}` — is one written out in full. */
const CONDITION = /\{%-?\s*(\w+)[\s\S]*?%\}|<%-?\s*(if|unless|else|elsif|end)\b[\s\S]*?%>|<\?(?:php)?\s*(if|else|elseif|endif)\b[\s\S]*?\?>|\{\{([#/]|else\b)[\s\S]*?\}\}/g;
const withoutConditions = (value) =>
  value.replace(CONDITION, (_, ...words) => (/^(?:if|unless|#)$/.test(words.slice(0, 4).find(Boolean)) ? '' : ' '));

/* Content that comes from elsewhere: a component, a slot, a template tag. What
   it renders isn't in the file, so nothing can be called missing. */
const FOREIGN = /<%|<\?|<[A-Z]|<[a-z]+-[a-z]|<slot\b/;
const RAW_HTML = /\b(?:dangerouslySetInnerHTML|v-html|set:html)\b/;

const TAG = /<([a-zA-Z][\w:-]*)/g;
/* The unquoted form is not an edge case: HTML minifiers drop the quotes
   around any single-class value, so a minified page — which is exactly what
   a site's CI validates — would otherwise hide every element carrying one
   class. Unquoted values cannot contain whitespace, so they are always a
   single class. */
const ATTR = /([^\s"'=<>/{}]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const CLASS_NAME = /^class(?:Name)?$/i;
/* Vue's and Alpine's bindings, whose value is always code. */
const CLASS_BINDING = /^(?::|v-bind:|x-bind:)class$/;

/* Unanalyzable zones — an example in a comment or a string in a `<script>`
   isn't rendered markup. They're blanked out while keeping line breaks, so
   line numbers stay accurate. The case matters: `<Script>` is a component. */
const INERT = new RegExp(
  [
    /<!--[\s\S]*?-->/,
    /\{\s*\/\*(?:(?!\*\/)[\s\S])*\*\/\s*\}/,
    // Twig, Blade, Handlebars, ERB. Svelte's `{#if}` never has a space.
    /\{#[\s-][\s\S]*?#\}|\{\{--[\s\S]*?--\}\}|\{\{!--[\s\S]*?--\}\}|<%#[\s\S]*?%>/,
    /<(script|style|SCRIPT|STYLE)\b[\s\S]*?<\/\1>/,
  ].map((r) => r.source).join('|'),
  'g',
);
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
    // Not `e.isFile()`: a link says nothing about what it points to.
    return EXTENSIONS.has(extname(e.name)) && statSync(path, { throwIfNoEntry: false })?.isFile() ? [path] : [];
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

// Two swapped letters count as one mistake: "gird" is "grid", not "card".
const distance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
};

/* The closest known name, or nothing: a wrong suggestion gets followed. The
   shorter the name, the fewer letters may differ. */
const closest = (name, names) => {
  const length = name.length - 3;
  const limit = length < 5 ? 1 : length < 8 ? 2 : 3;
  const [best] = [...names]
    .map((c) => [c, distance(name, c)])
    .filter(([, d]) => d <= limit)
    .sort((a, b) => a[1] - b[1]);
  return best && `"${best[0]}"`;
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

/** Index of the quote closing the one at `open`, past those of a template tag. */
function closingQuote(source, open) {
  const next = new RegExp(`<%[\\s\\S]*?%>|<\\?[\\s\\S]*?\\?>|${source[open]}`, 'g');
  next.lastIndex = open + 1;
  for (let m = next.exec(source); m; m = next.exec(source)) if (m[0].length === 1) return m.index;
  return -1;
}

/* Reads a tag from the end of its name: its attributes, where it ends, and the
   ranges of code it contains. Code is reduced to `{}` in the attributes, except
   a plain string: `className={"ms-btn"}` is as static as `className="ms-btn"`. */
function readTag(source, start, to) {
  const code = [];
  let attrs = '';
  let classCode = '';
  for (let i = start; i < to; i++) {
    const c = source[i];
    if (c === '>') return { attrs, code, classCode, end: i + 1 };

    // `<?php if ($a->b): ?>` between two attributes.
    const marker = c === '<' && { '%': '%>', '?': '?>' }[source[i + 1]];
    const past = marker ? source.indexOf(marker, i) : -1;
    if (past !== -1) {
      attrs += '{}';
      i = past + 1;
      continue;
    }

    let close = -1;
    if (c === '"' || c === "'") {
      close = closingQuote(source, i);
      if (close === -1) return undefined;
      attrs += c + source.slice(i + 1, close).replaceAll(c, '`') + c;
    } else if (c === '{') {
      close = closingBrace(source, i);
      if (close !== -1) {
        const literal = source.slice(i + 1, close).match(LITERAL);
        if (!literal && /\sclass(?:Name|:list)?\s*=\s*$/.test(attrs)) classCode = source.slice(i + 1, close);
        attrs += literal ? `"${literal[2]}"` : '{}';
        if (!literal) code.push([i + 1, close]);
      }
    }

    if (close === -1) attrs += c;
    else i = close;
  }
  return undefined;
}

/** The names of a tag's class attributes: those known in full, and the code. */
function readClasses(attrs, classCode) {
  const classes = [];
  const code = [classCode];
  for (const [, name, ...values] of attrs.matchAll(ATTR)) {
    const value = values.find((v) => v !== undefined) ?? '';
    if (CLASS_BINDING.test(name)) code.push(value);
    else if (name.startsWith('class:ms-')) code.push(name.slice(6));
    else if (CLASS_NAME.test(name)) {
      if (DYNAMIC.test(value)) code.push(value);
      else classes.push(...value.split(/\s+/).filter(Boolean));
    }
  }
  return { classes, dynamic: withoutConditions(code.filter(Boolean).join(' ')) };
}

/** What an element contains, `undefined` when its closing tag isn't found. */
function inside(source, { tag, end }) {
  const tags = new RegExp(`<(/?)${tag}(?=[\\s/>])`, 'gi');
  tags.lastIndex = end;
  let depth = 1;
  for (let m = tags.exec(source); m; m = tags.exec(source)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return source.slice(end, m.index);
  }
  return undefined;
}

/** Extracts the elements carrying classes, with their tag and line. */
function elements(source, from = 0, to = source.length) {
  const found = [];
  const tags = new RegExp(TAG);
  tags.lastIndex = from;
  let line = source.slice(0, from).split('\n').length;
  let read = from;
  for (let m = tags.exec(source); m && m.index < to; m = tags.exec(source)) {
    const tag = readTag(source, tags.lastIndex, to);
    if (!tag) continue;
    const { attrs, code, classCode, end: next } = tag;
    tags.lastIndex = next;
    const { classes, dynamic } = readClasses(attrs, classCode);
    line += source.slice(read, m.index).split('\n').length - 1;
    read = m.index;

    found.push({
      tag: m[1].toLowerCase(),
      attrs,
      line,
      start: m.index,
      end: next,
      dynamic,
      literals: dynamic.match(LITERAL_NAME) ?? [],
      classes,
    });
    // Markup passed as a value: `icon={<i className="…" />}`.
    for (const [open, close] of code) found.push(...elements(source, open, close));
  }
  return found;
}

const STRING = /"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/y;
const REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\//y;
/* What comes before a "/" that opens a regular expression, and not a division. */
const BEFORE_REGEX = /(?:^|[(,=:[!&|?;{\n]|\breturn)[ \t]*$/;

/** A script with its comments blanked out, and the ranges of its strings. */
function readScript(source) {
  const strings = [];
  // What is open around the current character: "{" a block, "`" a template,
  // "$" the code inside one.
  const open = [];
  let text = '';
  let from = 0;
  const skip = (to) => {
    text += source.slice(text.length, to).replace(/[^\n]/g, ' ');
    return to - 1;
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (open.at(-1) === '`') {
      if (c === '\\') i++;
      else if (c === '`' || (c === '$' && source[i + 1] === '{')) {
        strings.push([from, i]);
        if (c === '`') open.pop();
        else {
          open.push('$');
          i++;
        }
      }
    } else if (c === '`') {
      open.push(c);
      from = i + 1;
    } else if (c === '{') open.push(c);
    else if (c === '}') {
      if (open.pop() === '$') from = i + 1;
    } else if (c === '"' || c === "'") {
      // No end on the line: an apostrophe in the text of a JSX tag.
      STRING.lastIndex = i;
      if (!STRING.test(source)) continue;
      strings.push([i + 1, STRING.lastIndex - 1]);
      i = STRING.lastIndex - 1;
    } else if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      text += source.slice(text.length, i);
      i = skip(end === -1 ? source.length : end + 2);
    } else if (c === '/' && source[i + 1] === '/' && source[i - 1] !== ':') {
      const end = source.indexOf('\n', i);
      text += source.slice(text.length, i);
      i = skip(end === -1 ? source.length : end);
    } else if (c === '/' && BEFORE_REGEX.test(source.slice(Math.max(0, i - 80), i))) {
      REGEX.lastIndex = i;
      if (REGEX.test(source)) i = REGEX.lastIndex - 1;
    }
  }
  return { text: text + source.slice(text.length), strings };
}

/* A module, or an id. */
const NOT_A_CLASS = /(?:\b(?:from|import|require|getElementById)\s*\(?\s*)["'`]$/;

/** The names written out in full in the strings of a script, markup aside. */
function scriptNames({ text, strings }, nodes) {
  const found = [];
  for (const [start, end] of strings) {
    if (NOT_A_CLASS.test(text.slice(Math.max(0, start - 40), start))) continue;
    const inString = new RegExp(LITERAL_NAME);
    inString.lastIndex = start;
    for (let m = inString.exec(text); m && m.index + m[0].length <= end; m = inString.exec(text)) {
      const [name] = m;
      const before = text[m.index - 1];
      // An id, a path, a file, an address. After a dot, it's a selector.
      if (/[#/@]/.test(before) || (before !== '.' && /[./:]/.test(text[m.index + name.length]))) continue;
      if (nodes.some((n) => n.start <= m.index && m.index < n.end && [...n.classes, ...n.literals].includes(name))) continue;
      found.push({
        tag: '',
        attrs: '',
        line: text.slice(0, m.index).split('\n').length,
        start: m.index,
        end: m.index + name.length,
        dynamic: '',
        literals: [name],
        classes: [],
      });
    }
  }
  return found;
}

/* `'<div>' + rows + '</div>'`: a part of the content is elsewhere. */
const CONCATENATED = /["'`]\s*\+|\+\s*["'`]/;

const hasLabelFor = (source, attrs) => {
  const id = attrs.match(/\bid\s*=\s*["']?([^"'\s>]+)/)?.[1];
  return id !== undefined && [`for="${id}"`, `for='${id}'`, `for=${id}`, `htmlFor="${id}"`].some((f) => source.includes(f));
};

// A partial template may hold only half of what these rules look for.
const WARNINGS = new Set(['MS006', 'MS009', 'MS010']);

/** `stats` receives what was read: files, classes, attributes built at run
    time, and the files in a format that isn't read, where nothing was found. */
export function check(paths, manifest, stats = {}) {
  const known = new Map(manifest.map((e) => [e.name, e]));
  const blocks = new Set(manifest.filter((e) => e.kind === 'block').map((e) => e.name));
  const requiredParts = new Map();
  for (const e of manifest) {
    if (e.required) requiredParts.set(e.requires[0], [...(requiredParts.get(e.requires[0]) ?? []), e.name]);
  }
  const problems = [];
  const files = paths.flatMap(collectFiles);
  if (files.length === 0) {
    const e = new Error(`no file to check in ${paths.join(', ')} (read: ${[...EXTENSIONS].join(' ')}, and ${[...SCRIPTS].join(' ')} when named)`);
    e.usage = true;
    throw e;
  }
  Object.assign(stats, { files: files.length, classes: 0, dynamic: 0, unread: [] });

  for (const file of files) {
    const type = extname(file).toLowerCase();
    const script = SCRIPTS.has(type) && readScript(readFileSync(file, 'utf8'));
    const source = blank(script ? script.text : readFileSync(file, 'utf8'));
    const nodes = elements(source);
    if (script) {
      nodes.push(...scriptNames({ ...script, text: source }, nodes));
      nodes.sort((a, b) => a.start - b.start);
    } else if (!EXTENSIONS.has(type) && !nodes.some((n) => n.classes.length > 0 || n.dynamic)) stats.unread.push(file);
    const allClasses = new Set(nodes.flatMap((n) => [...n.classes, ...n.literals]));

    for (const n of nodes) {
      const add = (code, message, suggestion) =>
        problems.push({
          code,
          message,
          suggestion,
          file,
          line: n.line,
          severity: WARNINGS.has(code) ? 'warning' : 'error',
        });

      if (n.dynamic) stats.dynamic++;
      stats.classes += [...n.classes, ...n.literals].filter((name) => name.startsWith('ms-')).length;

      /** The manifest entry, or `undefined` once the name has been reported. */
      const resolve = (name) => {
        if (V2.has(name)) {
          add('MS002', `"${name}" is a V2 class`, V2.get(name));
          return undefined;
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
              : closest(name, known.keys()));
          add('MS001', `unknown class "${name}"`, suggestion);
        }
        return entry;
      };

      n.literals.forEach(resolve);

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

        const entry = resolve(name);
        if (!entry) {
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
      if (modifiers.length > 0 && !hasBlock && !n.dynamic) {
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

      // MS008 — the tooltip pseudo-element isn't reliably exposed. Any other
      // name does: text in a child tag, an image's `alt`, a `title`.
      if (
        /\bdata-ms-tooltip\b/.test(n.attrs) &&
        !/\baria-label(ledby)?\s*=|(?:^|[\s:])(?:title|alt)\s*=/.test(n.attrs) &&
        !/\balt\s*=\s*(?:["']\s*[^\s"']|[^\s"'>])/.test(inside(source, n) ?? '') &&
        (inside(source, n) ?? '').replace(/<[^>]*>/g, '').trim() === ''
      ) {
        add('MS008', 'tooltip without an accessible name', 'add "aria-label"');
      }

      // MS009, MS010 — what the block is missing inside. Judged only when all
      // of its content is in the file.
      const incomplete = n.classes.filter((name) => requiredParts.has(name));
      const isField = n.classes.includes('ms-field') && n.tag !== 'label';
      if ((incomplete.length === 0 && !isField) || n.attrs.endsWith('/') || RAW_HTML.test(n.attrs)) continue;

      const inner = inside(source, n);
      if (inner === undefined || (script && CONCATENATED.test(inner)) || FOREIGN.test(inner) || DYNAMIC.test(inner.replace(/<[^>]*>/g, ''))) continue;
      const children = nodes.filter((c) => c.start >= n.end && c.start < n.end + inner.length);

      /* Only a block with nothing of the framework inside: a card may well
         hold a table directly, and a menu a dropdown. */
      const structured = children.some((c) =>
        [...c.classes, ...c.literals].some((name) => ['block', 'part'].includes(known.get(name)?.kind)),
      );
      if (!structured) {
        for (const name of incomplete) {
          add('MS009', `"${name}" without its required "${requiredParts.get(name).join('", "')}"`);
        }
      }

      if (isField && !/<label\b/i.test(inner)) {
        const nameless = children.find(
          (c) =>
            (c.tag === 'select' || c.tag === 'textarea' ||
              (c.tag === 'input' && !/\btype\s*=\s*["']?(?:hidden|submit|button|reset|image)\b/i.test(c.attrs))) &&
            // `aria-label` and `title` name it, a spread or an outer `<label for>` may.
            !/\b(?:aria-label(?:ledby)?|title)\s*=|(?:^|\s)\{|\bid\s*=\s*["']?\{/.test(c.attrs) &&
            !hasLabelFor(source, c.attrs),
        );
        if (nameless) add('MS010', `<${nameless.tag}> without a label`, 'add a <label>, or "aria-label"');
      }
    }
  }

  return problems;
}

const count = (n, word, plural = `${word}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? word : plural}`;

export function report(problems, stats) {
  const width = Math.max(0, ...problems.map((p) => `${p.file}:${p.line}`.length));
  for (const p of problems) {
    const position = `${p.file}:${p.line}`.padEnd(width);
    console.log(`${p.severity.padEnd(8)}${p.code.padEnd(7)}${position}   ${p.message}`);
    if (p.suggestion) console.log(`${' '.repeat(15 + width)}   → ${p.suggestion}`);
  }

  // "No errors" on a file that wasn't understood would read as "valid".
  const unread = stats?.unread ?? [];
  for (const file of unread) console.log(`warning nothing read in ${file}: not a format this command knows`);

  const errors = problems.filter((p) => p.severity === 'error').length;
  const warnings = problems.length - errors + unread.length;
  const parts = [];
  if (errors) parts.push(count(errors, 'error'));
  if (warnings) parts.push(count(warnings, 'warning'));
  console.log(`\n${parts.join(', ') || 'No errors.'}`);
  if (stats) {
    console.log(`${count(stats.files, 'file')}, ${count(stats.classes, 'class', 'classes')} checked`);
    if (stats.dynamic) {
      console.log(
        `${count(stats.dynamic, 'class attribute')} built at run time: only the names written out in full were checked`,
      );
    }
  }

  return errors;
}
