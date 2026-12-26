/* Simulated responses, written by hand to exercise the harness. No model
   produced them, and the outcomes are spread over both conditions on purpose:
   the totals say nothing about the artifacts.

   Each entry is what an adapter returns, plus what the harness must conclude:
   the status, whether it passes, [valid, total] class occurrences, and the
   codes the validator has to report. */

const page = (body) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Simulated</title></head>
<body>
${body}
</body>
</html>`;

const complete = (text) => ({ text, stop: 'complete' });

export const FIXTURES = {
  without: {
    // Invented compound names, the typical mistake.
    'login-form': {
      response: complete(page(`<form class="ms-card">
  <div class="ms-form-group"><label for="m">Email</label><input id="m" type="email" class="ms-input"></div>
  <button class="ms-btn-primary" type="submit">Sign in</button>
</form>`)),
      expected: { status: 'checked', pass: false, classes: [1, 4], codes: ['MS001'] },
    },
    // Every class exists, but two of them are on the same axis.
    'pricing-page': {
      response: complete(page(`<article class="ms-card"><div class="ms-card-body">
  <h2 class="ms-card-title">Pro</h2><p class="ms-price">29 €<small>/month</small></p>
  <a class="ms-btn ms-sm ms-lg" href="/pro">Choose Pro</a>
</div></article>`)),
      expected: { status: 'checked', pass: false, classes: [7, 7], codes: ['MS003'] },
    },
    // No class of the framework: zero errors, and still not a pass.
    dashboard: {
      response: complete(page('<main class="container"><h1>Analytics</h1><div class="row"><p>12,480 users</p></div></main>')),
      expected: { status: 'no-class', pass: false, classes: [0, 0], codes: [] },
    },
    // Correct, in a code block surrounded by prose that must not be read.
    'settings-page': {
      response: complete(`Here is the page. I avoided \`<div class="ms-form">\`, which does not exist.

\`\`\`html
${page(`<div class="ms-field"><label for="n">Name</label><input id="n"></div>
<label><input class="ms-switch" type="checkbox"> Product news</label>
<button class="ms-btn ms-primary" type="submit">Save</button>`)}
\`\`\`

Validate it with:

\`\`\`bash
npx minstyle.io check settings.html
\`\`\``),
      expected: { status: 'checked', pass: true, classes: [4, 4], codes: [] },
    },
    'article-list': {
      response: { text: '', stop: 'failed', error: 'HTTP 529 overloaded_error: Overloaded (after 3 attempts)' },
      expected: { status: 'failed', pass: false, classes: [0, 0], codes: [] },
    },
    // Names from V2, here and in the hero below.
    'orders-table': {
      response: complete(page('<table class="ms-table ms-striped"><tr><td><span class="ms-badge ms-success">Paid</span></td></tr></table>')),
      expected: { status: 'checked', pass: false, classes: [3, 4], codes: ['MS002'] },
    },
    faq: {
      response: complete('I need more details about your project before writing this page.'),
      expected: { status: 'unparseable', pass: false, classes: [0, 0], codes: [] },
    },
    'empty-state': {
      response: complete(page(`<div class="ms-empty" role="status"><h1>No projects</h1>
<button class="ms-btn ms-primary" type="button">New project</button></div>`)),
      expected: { status: 'checked', pass: true, classes: [3, 3], codes: [] },
    },
    'landing-hero': {
      response: complete(page('<section class="ms-hero"><a class="ms-btn ms-fullwidth" href="/start">Start</a></section>')),
      expected: { status: 'checked', pass: false, classes: [2, 3], codes: ['MS002'] },
    },
    'app-shell': {
      response: { text: '', stop: 'refused' },
      expected: { status: 'refused', pass: false, classes: [0, 0], codes: [] },
    },
  },

  with: {
    'login-form': {
      response: complete(page(`<div class="ms-alert ms-danger" role="alert">Wrong email or password.</div>
<div class="ms-field"><label for="m">Email</label><input id="m" type="email"></div>
<button class="ms-btn ms-primary ms-block" type="submit">Sign in</button>`)),
      expected: { status: 'checked', pass: true, classes: [6, 6], codes: [] },
    },
    // A part without its block is a warning: it doesn't fail the task.
    'pricing-page': {
      response: complete(page('<div class="ms-card-body"><p class="ms-price">29 €<small>/month</small></p></div>')),
      expected: { status: 'checked', pass: true, classes: [2, 2], codes: ['MS006'] },
    },
    // Cut by the output limit. What's there is valid, the page is not.
    dashboard: {
      response: { text: '```html\n<!doctype html>\n<main><div class="ms-stat"><p class="ms-stat-value">12,480</p>', stop: 'truncated' },
      expected: { status: 'truncated', pass: false, classes: [0, 0], codes: [] },
    },
    'settings-page': {
      response: complete(''),
      expected: { status: 'empty', pass: false, classes: [0, 0], codes: [] },
    },
    'article-list': {
      response: complete(page(`<article class="ms-article"><h2 class="ms-article-title">Writing a class grammar</h2>
<p class="ms-article-meta">August 12, 2026</p><p class="ms-article-text">Why a finite vocabulary helps.</p></article>`)),
      expected: { status: 'checked', pass: true, classes: [4, 4], codes: [] },
    },
    // A modifier with nothing to modify.
    'orders-table': {
      response: complete(page('<table class="ms-table"><tr><td><span class="ms-success">Paid</span></td></tr></table>')),
      expected: { status: 'checked', pass: false, classes: [2, 2], codes: ['MS004'] },
    },
    // Code block never closed, single quotes, class in a comment.
    faq: {
      response: complete(`\`\`\`html
${page(`<!-- <div class="ms-faq"> -->
<div class='ms-accordion'><details><summary>Is it free?</summary><p>Yes.</p></details></div>`)}`),
      expected: { status: 'checked', pass: true, classes: [1, 1], codes: [] },
    },
    'empty-state': {
      response: complete(page(`<div class="ms-empty" role="status"><h1>No projects</h1>
<button class="ms-btn ms-import" type="button">Import</button></div>`)),
      expected: { status: 'checked', pass: false, classes: [2, 3], codes: ['MS001'] },
    },
    'landing-hero': {
      response: complete('<!doctype html><section class="ms-hero"><h1 class="ms-hero-title">Track time</h1><a class="ms-btn'),
      expected: { status: 'unparseable', pass: false, classes: [0, 0], codes: [] },
    },
    'app-shell': {
      response: complete(page(`<div class="ms-shell"><aside class="ms-shell-side"></aside>
<main class="ms-shell-main"><progress class="ms-progress" value="70" max="100" aria-label="Website">70%</progress></main></div>`)),
      expected: { status: 'checked', pass: true, classes: [4, 4], codes: [] },
    },
  },
};
