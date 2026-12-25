/* Geometry checks, in a real browser.

   The visual baselines only cover the markup shown on the demo page, and
   axe-core doesn't measure positions. These cases are the compositions the
   docs recommend and the demo doesn't show. Distances only, never a text
   size: the result must not depend on the machine's fonts. */

import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const css = readFileSync(new URL('../dist/minstyle.min.css', import.meta.url), 'utf8');

const IMAGE =
  '<img class="ms-article-image" alt="" src="data:image/svg+xml,' +
  "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'/%3E" + '">';

const cover = (modifiers = '') => `<article class="ms-article ${modifiers}" style="max-width: 22rem">
  ${IMAGE}
  <div class="ms-article-overlay"></div>
  <h3 class="ms-article-title">Title</h3>
  <p class="ms-article-meta">August 2026</p>
  <p class="ms-article-text">Excerpt.</p>
</article>`;

const alert = (modifiers, html) => `<div class="ms-alert ${modifiers}">${html}</div>`;

const failures = [];
const expect = (label, ok, detail) => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};
const near = (a, b) => Math.abs(a - b) <= 1;

const browser = await chromium.launch();
const page = await browser.newPage();

const render = async (html) => {
  await page.setContent(`<style>${css}</style><main>${html}</main>`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
};

/* The space above the first line and below the last must be the same, however
   the text is wrapped. */
console.log('ms-alert — same space above and below the text');
for (const [label, html] of [
  ['wrapped title and paragraph, ms-inline', alert('ms-inline', '<div><strong>T</strong><p>Text</p></div><button class="ms-btn ms-sm">x</button>')],
  ['wrapped paragraph, ms-inline', alert('ms-inline', '<div><p>Text</p></div>')],
  ['wrapped title and list', alert('', '<div><strong>T</strong><ul><li>A</li><li>B</li></ul></div>')],
  ['title and paragraph', alert('', '<strong>T</strong><p>Text</p>')],
  ['paragraph alone', alert('', '<p>Text</p>')],
]) {
  await render(html);
  const [above, below] = await page.evaluate(() => {
    const box = document.querySelector('.ms-alert');
    const range = document.createRange();
    const text = [...box.querySelectorAll('strong, p, li')].map((node) => {
      range.selectNodeContents(node);
      return range.getBoundingClientRect();
    });
    const { top, bottom } = box.getBoundingClientRect();
    return [
      Math.min(...text.map((r) => r.top)) - top,
      bottom - Math.max(...text.map((r) => r.bottom)),
    ];
  });
  // Half-leading differs between an inline <strong> and a block: a few px.
  expect(label, Math.abs(above - below) <= 4, `${above}px above, ${below}px below`);
}

await render(alert('', '<div><p>One</p><p>Two</p></div>'));
const between = await page.evaluate(() => {
  const [a, b] = document.querySelectorAll('p');
  return b.getBoundingClientRect().top - a.getBoundingClientRect().bottom;
});
expect('two wrapped paragraphs stay apart', between >= 8, `${between}px`);

console.log('\nms-alert — a leading icon gets its own column');
const icon = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"></svg>';
for (const modifiers of ['', 'ms-solid', 'ms-xs', 'ms-xl']) {
  await render(alert(modifiers, `${icon}<strong>Title</strong><p>Text</p>`));
  const r = await page.evaluate(() =>
    Object.fromEntries(['svg', 'strong', 'p'].map((tag) => [tag, document.querySelector(`.ms-alert ${tag}`).getBoundingClientRect().toJSON()])),
  );
  const name = modifiers || 'default';
  expect(`${name}: the text lines up under the title`, near(r.strong.left, r.p.left) && r.svg.right < r.strong.left, JSON.stringify(r));
  expect(`${name}: the icon is centered on the title`, near(r.svg.top + r.svg.height / 2, r.strong.top + r.strong.height / 2), JSON.stringify(r));
}

console.log('\nms-btn, ms-field, ms-tab — one height per size');
for (const [size, height] of [['ms-xs', 28], ['ms-sm', 32], ['', 36], ['ms-lg', 40], ['ms-xl', 44]]) {
  await render(
    `<button class="ms-btn ${size}">Send</button><div class="ms-field ${size}"><label>A</label><input><select><option>B</option></select></div>` +
      `<nav class="ms-tab ms-soft ${size}"><a class="ms-tab-link">C</a></nav>`,
  );
  const heights = await page.evaluate(() =>
    ['.ms-btn', 'input', 'select', '.ms-tab'].map((s) => document.querySelector(s).getBoundingClientRect().height),
  );
  expect(`${size || 'default'}: ${height}px`, heights.every((h) => h === height), heights.join(', '));
}

console.log('\nms-field-group — the box of a plain field, the control inside without its own');
for (const size of ['ms-xs', 'ms-sm', '', 'ms-lg', 'ms-xl']) {
  await render(
    `<div class="ms-field ${size}"><label for="a">A</label><input id="a"></div>` +
      `<div class="ms-field ${size}"><label for="b">B</label><div class="ms-field-group">${icon}<input id="b"><button class="ms-btn ms-xs">Go</button></div></div>`,
  );
  const [plain, group] = await page.evaluate(() =>
    ['#a', '.ms-field-group'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()),
  );
  // A 28px button can't fit in the frame of a 28px field.
  const taller = size === 'ms-xs' ? 2 : 0;
  expect(`${size || 'default'}: same box`, plain.width === group.width && group.height === plain.height + taller, `${plain.height} and ${group.height}`);
}
await page.focus('#b');
const rings = await page.evaluate(() => ['.ms-field-group', '#b'].map((s) => getComputedStyle(document.querySelector(s)).outlineStyle));
expect('the group shows the focus', rings.join() === 'solid,none', rings.join());

console.log('\nms-field type="range" — a target of 24px');
await render('<div class="ms-field"><label for="r">R</label><input id="r" type="range"></div>');
const range = await page.evaluate(() => document.querySelector('#r').getBoundingClientRect().height);
expect('tall enough', range >= 24, `${range}px`);

console.log('\naria-invalid="true" — the field looks like ms-danger, whatever its intent');
const CONTROLS = {
  input: (a) => `<input ${a}>`,
  select: (a) => `<select ${a}><option>A</option></select>`,
  textarea: (a) => `<textarea ${a}></textarea>`,
  group: (a) => `<div class="ms-field-group"><input ${a}></div>`,
  checkbox: (a) => `<label><input type="checkbox" ${a}> A</label>`,
  'checked checkbox': (a) => `<label><input type="checkbox" checked ${a}> A</label>`,
  'checked radio': (a) => `<label><input type="radio" checked ${a}> A</label>`,
};
for (const [name, control] of Object.entries(CONTROLS)) {
  const field = (intent, a) => `<div class="ms-field ${intent}">${control(a)}<p class="ms-field-hint">H</p></div>`;
  await render(
    field('ms-danger', '') + field('', 'aria-invalid="true"') + field('ms-success', 'aria-invalid="true"') +
      field('', '') + field('', 'aria-invalid="false"'),
  );
  // Colors only: the background carries the fill, the border the frame.
  const [danger, invalid, over, plain, valid] = await page.evaluate(() =>
    [...document.querySelectorAll('.ms-field')].map((f) =>
      [f.querySelector('.ms-field-group') ?? f.querySelector('input, select, textarea'), f.querySelector('.ms-field-hint')]
        .map((e) => getComputedStyle(e))
        .map((s) => `${s.borderTopColor} ${s.backgroundColor} ${s.color}`)
        .join(' / '),
    ),
  );
  expect(name, invalid === danger && over === danger && valid === plain && plain !== danger, [danger, invalid, over, plain, valid].join('\n      '));
}

console.log('\nms-list-title — the parts line up, whichever are there');
const row = (html) => `<li>${html}</li>`;
await render(
  `<ul class="ms-list">${row(`${icon}<p class="ms-list-title">A</p>`)}` +
    `${row(`${icon}<p class="ms-list-title">B</p><p class="ms-list-meta">b</p><div class="ms-list-actions"><button class="ms-btn">x</button></div>`)}` +
    `${row('<p class="ms-list-title">C</p><p class="ms-list-meta">c</p>')}${row('D')}</ul>`,
);
const items = await page.evaluate(() => {
  const box = (n) => n?.getBoundingClientRect().toJSON();
  return [...document.querySelectorAll('li')].map((li) => {
    const range = document.createRange();
    range.selectNodeContents(li);
    const { title, meta, actions } = Object.fromEntries(['title', 'meta', 'actions'].map((p) => [p, box(li.querySelector(`.ms-list-${p}`))]));
    return { li: box(li), text: box(range), icon: box(li.querySelector('svg')), title, meta, actions };
  });
});
const middle = (r) => r.top + r.height / 2;
expect('title alone: centered on the icon', near(middle(items[0].title), middle(items[0].icon)), JSON.stringify(items[0]));
expect('title and line: same edge, one above the other', items[1].title.left === items[1].meta.left && items[1].title.bottom <= items[1].meta.top + 1, JSON.stringify(items[1]));
expect('actions: at the end, centered', near(items[1].li.right - items[1].actions.right, 16) && near(middle(items[1].actions), middle(items[1].li)), JSON.stringify(items[1]));
expect('no image: no hole', near(items[2].title.left, items[3].text.left), `${items[2].title.left} and ${items[3].text.left}`);

console.log('\ndata-ms-tooltip — on hover and on keyboard focus, never cut');
const bubble = () => page.evaluate(() => {
  const { content, position } = getComputedStyle(document.querySelector('[data-ms-tooltip]'), '::after');
  return `${content} ${position}`;
});
await render('<div class="ms-card"><button class="ms-btn" data-ms-tooltip="Archive">x</button></div>');
expect('at rest: nothing', (await bubble()).startsWith('none'), await bubble());
await page.hover('.ms-btn');
expect('hovered: the text, out of the card', /^"Archive".* fixed$/.test(await bubble()), await bubble());
await page.mouse.move(0, 500);
await page.keyboard.press('Tab');
expect('focused: the text', (await bubble()).startsWith('"Archive"'), await bubble());

console.log('\nms-dialog — closed until opened, centered or held to an edge');
for (const [modifiers, held] of [['', ''], ['ms-xl', ''], ['ms-pin-start', 'top left bottom'], ['ms-pin-end', 'top right bottom'], ['ms-pin-bottom', 'left right bottom']]) {
  await render(
    `<button command="show-modal" commandfor="d">Open</button><dialog class="ms-dialog ${modifiers}" id="d" aria-label="D">` +
      `<div class="ms-dialog-body">${'<p>Text</p>'.repeat(modifiers === 'ms-xl' ? 60 : 1)}</div>` +
      '<form class="ms-dialog-actions" method="dialog"><button class="ms-btn" value="ok">OK</button></form></dialog>',
  );
  const name = modifiers || 'default';
  const hidden = await page.evaluate(() => document.querySelector('dialog').getBoundingClientRect().height === 0);
  await page.click('button');
  const r = await page.evaluate(async () => {
    const dialog = document.querySelector('dialog');
    await Promise.all(dialog.getAnimations().map((a) => a.finished));
    const { top, left, right, bottom } = dialog.getBoundingClientRect();
    const actions = document.querySelector('.ms-dialog-actions').getBoundingClientRect().bottom;
    return { open: dialog.open, top, left, right: innerWidth - right, bottom: innerHeight - bottom, visible: actions <= innerHeight };
  });
  const edges = ['top', 'left', 'right', 'bottom'].filter((e) => near(r[e], 0)).sort().join(' ');
  expect(`${name}: hidden, then open`, hidden && r.open, JSON.stringify(r));
  expect(`${name}: ${held ? `on ${held}` : 'centered'}`, edges === held.split(' ').sort().join(' ') && (held || (near(r.left, r.right) && near(r.top, r.bottom))), JSON.stringify(r));
  expect(`${name}: the actions stay in view`, r.visible, JSON.stringify(r));
  await page.click('.ms-dialog-actions button');
  expect(`${name}: the form closes it`, await page.evaluate(() => !document.querySelector('dialog').open), 'still open');
}

console.log('\nms-article-overlay — the cover is the image, not the whole article');
for (const modifiers of ['', 'ms-outline', 'ms-stacked']) {
  await render(cover(modifiers));
  const r = await page.evaluate(() =>
    Object.fromEntries(
      ['image', 'overlay', 'title', 'meta', 'text'].map((part) => {
        const { top, bottom } = document.querySelector(`.ms-article-${part}`).getBoundingClientRect();
        return [part, { top, bottom }];
      }),
    ),
  );
  const name = modifiers || 'default';
  expect(`${name}: overlay matches the image`, near(r.overlay.top, r.image.top) && near(r.overlay.bottom, r.image.bottom), JSON.stringify(r));
  expect(`${name}: title sits on the image`, r.title.top >= r.image.top && r.title.bottom <= r.image.bottom, JSON.stringify(r));
  expect(`${name}: meta and text stay below it`, r.meta.top >= r.image.bottom && r.text.top >= r.meta.bottom, JSON.stringify(r));
}

console.log('\nms-article ms-inline — the text stacks beside the image');
for (const [label, style] of [['default width', ''], ['own width', 'width: 5rem']]) {
  await render(`<article class="ms-article ms-inline" style="width: 40rem">
    ${IMAGE.replace('<img', `<img style="${style}"`)}
    <h3 class="ms-article-title">Title</h3>
    <p class="ms-article-meta">August 2026</p>
    <p class="ms-article-text">Excerpt.</p>
    <p class="ms-article-tags"><span class="ms-badge">CSS</span></p>
  </article>`);
  const [image, ...parts] = await page.evaluate(() =>
    [...document.querySelector('.ms-article').children].map((node) => node.getBoundingClientRect().toJSON()),
  );
  expect(`${label}: every part starts right after the image`, parts.every((p) => p.left >= image.right && p.left - image.right <= 16.5), JSON.stringify([image, ...parts]));
  expect(`${label}: parts stack without spreading`, parts.slice(1).every((p, i) => p.top >= parts[i].bottom && p.top - parts[i].bottom <= 8.5), JSON.stringify(parts));
  expect(`${label}: the image keeps a third at most`, image.width <= 640 / 3 + 1, `${image.width}px`);
}

console.log('\nms-code — the bar touches the code, the code touches the frame');
await render('<div class="ms-code"><p class="ms-code-bar">a.css</p><pre class="ms-code-content"><code>a</code></pre></div>');
const code = await page.evaluate(() =>
  ['.ms-code', '.ms-code-bar', '.ms-code-content'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()),
);
expect('no gap', near(code[1].top, code[0].top + 1) && near(code[2].top, code[1].bottom) && near(code[2].bottom, code[0].bottom - 1), JSON.stringify(code));

console.log('\nms-divider — one continuous line without a label, two around a label');
const gapOf = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ms-divider')).rowGap));
for (const modifiers of ['ms-inline', 'ms-inline ms-xl', 'ms-stacked']) {
  await render(`<div style="display: flex; height: 2rem"><div class="ms-divider ${modifiers}" role="separator"></div></div>`);
  expect(`${modifiers}: no hole`, (await gapOf()) === 0, `${await gapOf()}px`);
}
await render('<div class="ms-divider" role="separator">Or</div>');
expect('the label keeps its space', (await gapOf()) > 0, 'no gap');

console.log('\nms-field — checkbox and radio follow the theme, the switch keeps its own drawing');
await render(`<form><div class="ms-field ms-inline">
  <input id="off" type="checkbox"><input id="on" type="checkbox" checked><input id="some" type="checkbox">
  <input id="radio" type="radio" checked><input id="required" type="checkbox" required>
  <input id="switch" class="ms-switch" type="checkbox" checked>
</div></form><input id="bare" class="ms-switch" type="checkbox" checked>`);
const box = await page.evaluate(() => {
  const $ = (id) => document.getElementById(id);
  $('some').indeterminate = true;
  const read = (id, pseudo) => {
    const c = getComputedStyle($(id), pseudo);
    return { width: c.width, height: c.height, bg: c.backgroundColor, border: c.borderTopColor, radius: c.borderRadius, mark: c.content };
  };
  return {
    off: read('off'), on: read('on'), radio: read('radio'), switch: read('switch'), bare: read('bare'),
    marks: ['off', 'on', 'some', 'switch'].map((id) => read(id, '::before').mark),
  };
});
expect('square, whatever its state', new Set([box.off, box.on, box.radio].flatMap((b) => [b.width, b.height])).size === 1, JSON.stringify(box));
expect('checked is filled', box.on.bg !== box.off.bg, box.on.bg);
expect('a mark on checked and indeterminate only', box.marks.join() === 'none,"","",none', box.marks.join());
expect('the switch is untouched', JSON.stringify(box.switch) === JSON.stringify(box.bare), JSON.stringify([box.switch, box.bare]));
// `:user-invalid` only applies after interaction: check it, then uncheck it.
await page.click('#required');
await page.click('#required');
await page.mouse.move(0, 0);
expect('an invalid checkbox takes the danger border', await page.evaluate(() => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = 'var(--ms-danger)';
  return getComputedStyle(document.getElementById('required')).borderTopColor === getComputedStyle(probe).color;
}), 'border not in danger color');

/* Inside its <label>, the box sits on the text's baseline: a mark that took
   part in it would move the box, and the page below, on every click. */
for (const size of ['', 'ms-sm', 'ms-xl']) {
  await render(`<div class="ms-field ${size}"><label><input type="checkbox"> Text</label></div><p id="after">After</p>`);
  const tops = await page.evaluate(() => {
    const input = document.querySelector('input');
    const read = () => [input, document.getElementById('after')].map((n) => n.getBoundingClientRect().top).join();
    const all = [read()];
    input.checked = true;
    all.push(read());
    input.checked = false;
    input.indeterminate = true;
    all.push(read());
    return all;
  });
  expect(`${size || 'default'}: ticking the box moves nothing`, new Set(tops).size === 1, tops.join(' / '));
}

/* The ring is all that tells a checked radio from the others: 3:1 on the
   surface it is drawn on (WCAG 1.4.11). */
for (const scheme of ['light', 'dark']) {
  await page.emulateMedia({ colorScheme: scheme });
  await render(['', 'ms-success', 'ms-warning', 'ms-danger', 'ms-info', 'ms-gradient']
    .map((intent) => `<div class="ms-field ${intent}"><input type="radio" checked></div>`).join(''));
  const ratios = await page.evaluate(() => {
    const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const luminance = (color) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data]
        .map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll('input')].map((input) => {
      const { borderTopColor, backgroundColor } = getComputedStyle(input);
      const [hi, lo] = [luminance(borderTopColor), luminance(backgroundColor)].sort((a, b) => b - a);
      return [input.parentElement.className, (hi + 0.05) / (lo + 0.05)];
    });
  });
  const low = ratios.filter(([, ratio]) => ratio < 3);
  expect(`${scheme}: a checked radio stands out in every intent`, low.length === 0, JSON.stringify(low));
}

await browser.close();

if (failures.length > 0) {
  console.error(`\n${failures.length} layout check(s) failed.`);
  process.exit(1);
}
console.log('\nLayout holds.');
