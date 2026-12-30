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

/* A line chart is a table: its geometry is only CSS, and depends on the number
   of rows as much as on the width. */
console.log('\nms-line — the line joins the dots, the text never collides');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const line = (points, modifiers = '') => {
  const values = Array.from({ length: points }, (_, i) => ((i * 37) % 100) / 100);
  return `<table class="ms-line ${modifiers}"><caption>Orders</caption><tbody>${values.map((value, i) =>
    `<tr style="--ms-from: ${values[i - 1] ?? value}; --ms-to: ${value}"><th scope="row">${MONTHS[i % 12]}</th><td>1,${100 + i}</td></tr>`,
  ).join('')}</tbody></table>`;
};

for (const dir of ['ltr', 'rtl']) {
  await render(`<div dir="${dir}" style="width: 400px">${line(7)}</div>`);
  const gap = await page.evaluate(() => {
    const place = (host, pseudo) => {
      const style = getComputedStyle(host, pseudo);
      const row = host.closest('tr').getBoundingClientRect();
      const px = (name) => parseFloat(style[name]);
      const { a, b, f } = new DOMMatrix(style.transform);
      return { x: row.left + px('left') + px('width') / 2, y: row.top + px('top') + 4 + f, half: px('width') / 2 - 4, a, b };
    };
    const rows = [...document.querySelectorAll('tbody tr')];
    const dots = rows.map((row) => place(row.cells[0], '::after'));
    return Math.max(...rows.slice(1).flatMap((row, i) => {
      const bar = place(row, '::after');
      const ends = [dots[i], dots[i + 1]].sort((p, q) => p.x - q.x);
      return ends.map((dot, side) => {
        const reach = side ? bar.half : -bar.half;
        return Math.hypot(bar.x + reach * bar.a - dot.x, bar.y + reach * bar.b - dot.y);
      });
    }));
  });
  expect(`${dir}: every segment ends on two dots`, gap <= 1, `${gap}px off`);
}

for (const width of [288, 640]) {
  const wrong = [];
  for (const points of [2, 6, 7, 12, 24, 30, 31, 52, 90]) {
    await render(`<div style="width: ${width}px">${line(points)}</div>`);
    const read = await page.evaluate(() => {
      const range = document.createRange();
      const rows = [...document.querySelectorAll('tbody tr')];
      // What's visible of a cell's text. A figure too wide for its room wraps below its own box.
      const seen = (cell) => {
        const { overflowX, opacity } = getComputedStyle(cell);
        range.selectNodeContents(cell);
        const text = range.getBoundingClientRect();
        const box = cell.getBoundingClientRect();
        if (opacity === '0' || text.top >= box.bottom - 1) return [];
        return [overflowX === 'visible' ? [text.left, text.right]
          : [Math.max(text.left, box.left), Math.min(text.right, box.right)]];
      };
      const overlap = (cells) => Math.max(0, ...cells.slice(1).map(([start], i) => cells[i][1] - start));
      const [labels, figures] = [0, 1].map((k) => rows.flatMap((row) => seen(row.cells[k])));
      return { labels: labels.length, overlap: Math.max(overlap(labels), overlap(figures)), last: seen(rows.at(-1).cells[1]).length };
    });
    if (read.overlap > 1 || read.labels < 2 || !read.last) wrong.push(`${points} points: ${JSON.stringify(read)}`);
  }
  expect(`${width}px: from 2 to 90 points, no text overlaps and the last figure is there`, wrong.length === 0, wrong.join(', '));
}

await render(`<div id="box" style="width: 288px; overflow-x: auto">${line(30)}</div>`);
const marker = [];
for (const n of [1, 2, 15, 29, 30]) {
  const row = page.locator(`tbody tr:nth-child(${n})`);
  const { x, y, width } = await row.boundingBox();
  await page.mouse.move(x + width / 2, y + 20);
  marker.push(await row.evaluate((tr) => [...tr.cells].every((cell) => getComputedStyle(cell).opacity === '1')
    && document.querySelector('#box').scrollWidth <= 288));
}
await page.mouse.move(0, 0);
expect('30 points: each one shows its label and figure under the pointer, without a scrollbar', marker.every(Boolean), marker.join(' / '));

await render(`<div style="display: flex"><div>${line(30).replace('<caption>', '<caption class="ms-sr-only">')}</div></div>`);
const alone = await page.evaluate(() => document.querySelector('table').offsetWidth);
expect('a parent that shrinks to fit neither hides nor stretches it', alone >= 100 && alone <= 200, `${alone}px`);

/* A share starts where the previous ones end, and only layout knows where that
   is: the angle is read back from the measuring cell. */
console.log('\nms-donut — the shares follow one another around the ring');
const donut = (shares) => `<table class="ms-donut"><caption>Traffic</caption><tbody>${shares.map((share, i) =>
  `<tr style="--ms-value: ${share}"><th scope="row">Source ${i + 1}</th><td>${share}</td></tr>`,
).join('')}</tbody><tfoot><tr><th scope="row">Visits</th><td>12,480</td></tr></tfoot></table>`;

for (const dir of ['ltr', 'rtl']) {
  for (const width of [288, 640]) {
    const wrong = [];
    for (const shares of [[1], [0.62, 0.38], [0.6, 0, 0.4], [0.46, 0.28, 0.16, 0.1], [0.34, 0.22, 0.16, 0.12, 0.09, 0.07], [0.32, 0.21, 0.09], [0.3, 0.2, 0.2, 0.1, 0.1, 0.05, 0.05]]) {
      await render(`<div id="box" dir="${dir}" style="width: ${width}px; overflow-x: auto">${donut(shares)}</div>`);
      const { angles, scroll, apart } = await page.evaluate(() => {
        const table = document.querySelector('table');
        const cells = [...table.tBodies[0].rows].slice(0, 6).map((row) => row.cells[1]);
        const [body, foot] = [cells[0], table.tFoot].map((node) => node.getBoundingClientRect());
        const ring = parseFloat(getComputedStyle(cells[0], '::before').width);
        const center = foot.left + foot.width / 2;
        return {
          angles: cells.map((cell) => parseFloat(getComputedStyle(cell, '::before').rotate)),
          scroll: document.querySelector('#box').scrollWidth,
          // The legend is beside the ring, or under it, never on it.
          apart: body.top >= foot.bottom || body.left >= center + ring / 2 || body.right <= center - ring / 2,
        };
      });
      let sum = 0;
      const off = Math.max(...angles.map((angle, i) => {
        const middle = 360 * (sum + shares[i] / 2);
        sum += shares[i];
        return Math.abs(angle - middle);
      }));
      if (!(off <= 1) || scroll > width || !apart) wrong.push(`${shares}: ${off}deg off, ${scroll}px wide, apart: ${apart}`);
    }
    expect(`${dir}, ${width}px: every arc is in its place, the legend clear of the ring`, wrong.length === 0, wrong.join(' | '));
  }
}

await render(donut([0.46, 0.28, 0.16, 0.1]));
const hit = await page.evaluate(() => {
  const ring = document.querySelector('tfoot').getBoundingClientRect();
  const [x, y] = [ring.left + ring.width / 2, ring.top + ring.height / 2];
  return [0.23, 0.6, 0.82, 0.95].map((turn) => {
    const reach = ring.width * 0.43;
    const node = document.elementFromPoint(x + reach * Math.sin(2 * Math.PI * turn), y - reach * Math.cos(2 * Math.PI * turn));
    return node?.closest('tbody tr')?.rowIndex;
  });
});
expect('pointing at an arc finds its row', hit.join() === '0,1,2,3', hit.join());

console.log('\nms-chat — the log follows the last message');
const chat = (turns, dir = 'ltr') => `<div class="ms-chat" dir="${dir}" style="block-size: 400px; inline-size: 288px">
  <div class="ms-chat-log" role="log" aria-label="Conversation" tabindex="0"><div>${`
    <article class="ms-chat-user"><p>Question</p></article>
    <article class="ms-chat-reply"><p>${'An answer over several lines. '.repeat(6)}</p></article>`.repeat(turns)}
    <article class="ms-chat-user"><p>${'x'.repeat(120)}</p></article>
    <article class="ms-chat-reply" id="last"><p>Start.</p></article>
  </div></div>
  <form class="ms-chat-form"><textarea aria-label="Message"></textarea><button class="ms-btn">Send</button></form>
</div>`;
// How far the end of the last message is below the visible part of the log.
const hidden = () => page.evaluate(() => {
  const log = document.querySelector('.ms-chat-log').getBoundingClientRect();
  return Math.round(document.querySelector('#last').getBoundingClientRect().bottom - log.bottom);
});
const write = () => page.evaluate(() => {
  document.querySelector('#last').insertAdjacentHTML('beforeend', '<p>One more line.</p>'.repeat(10));
});

await render(chat(6));
const opened = await hidden();
await write();
const followed = await hidden();
expect('it opens on the last message, and follows it as it grows', opened <= 1 && followed <= 1, `${opened}px, then ${followed}px hidden`);

await page.evaluate(() => { document.querySelector('.ms-chat-log').scrollTop = -300; });
const before = await page.evaluate(() => document.querySelector('.ms-chat-reply').getBoundingClientRect().top);
await write();
const moved = await page.evaluate((top) => document.querySelector('.ms-chat-reply').getBoundingClientRect().top - top, before);
expect('a reader who scrolled up is left where they are', Math.abs(moved) <= 1, `moved by ${moved}px`);

await render(chat(0));
const start = await page.evaluate(() => document.querySelector('.ms-chat-user').getBoundingClientRect().top
  - document.querySelector('.ms-chat').getBoundingClientRect().top);
expect('a short conversation starts at the top', near(start, 0), `${start}px lower`);

for (const dir of ['ltr', 'rtl']) {
  await render(chat(1, dir));
  const { side, over } = await page.evaluate((d) => {
    const log = document.querySelector('.ms-chat-log');
    const [box, bubble] = [log, document.querySelector('.ms-chat-user')].map((n) => n.getBoundingClientRect());
    return { side: d === 'ltr' ? box.right - bubble.right : bubble.left - box.left, over: log.scrollWidth - log.clientWidth };
  }, dir);
  expect(`${dir}: a question sits at the end of the line, a long word doesn't widen the log`, side <= 20 && over <= 0, `${side}px away, ${over}px too wide`);
}

await render(chat(6));
const [low, high] = await page.evaluate(() => {
  const area = document.querySelector('textarea');
  const height = area.offsetHeight;
  area.value = 'line\n'.repeat(40);
  return [height, area.offsetHeight];
});
const left = await page.evaluate(() => document.querySelector('.ms-chat').getBoundingClientRect().bottom
  - document.querySelector('.ms-chat-form').getBoundingClientRect().bottom);
expect('the box grows with the text, up to a point, and stays in the block', high > low && high < 400 && near(left, 0), `${low}px to ${high}px, ${left}px left`);

/* What a computed style settles, and that no example of the demo shows. */
console.log('Compositions — one class must not undo another');
const style = (selector, property) =>
  page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [selector, property]);

const TEXT = '<p>Text <a href="#">link</a> <code>code</code></p>';
for (const [label, html] of [
  ['ms-bg-primary', `<div class="ms-bg-primary">${TEXT}</div>`],
  ['ms-alert ms-solid', alert('ms-solid', TEXT)],
  ['ms-hero ms-solid', `<section class="ms-hero ms-solid"><div class="ms-hero-body">${TEXT}</div></section>`],
  ['a question in ms-chat ms-solid', `<div class="ms-chat ms-solid"><article class="ms-chat-user">${TEXT}</article></div>`],
]) {
  await render(html);
  const [text, link, code, behind] = [
    await style('p', 'color'), await style('a', 'color'), await style('code', 'color'), await style('code', 'backgroundColor'),
  ];
  expect(`${label}: a link and code take the color of the text`, link === text && code === text && behind === 'rgba(0, 0, 0, 0)',
    `text ${text}, link ${link}, code ${code} on ${behind}`);
}

for (const [name, html] of [
  ['ms-menu', '<nav class="ms-menu"><a class="ms-menu-brand" id="t" href="#">A</a></nav>'],
  ['ms-list', '<ul class="ms-list"><li id="t">A</li></ul>'],
  ['ms-accordion', '<div class="ms-accordion"><details><summary id="t">A</summary></details></div>'],
  ['ms-code', '<div class="ms-code"><pre class="ms-code-content" id="t">A</pre></div>'],
]) {
  await render(`<p id="page">A</p><div class="ms-bg-primary">${html}</div>`);
  const [own, wanted] = [await style('#t', 'color'), await style('#page', 'color')];
  expect(`${name} on a fill keeps the text color of its own surface`, own === wanted, `${own}, expected ${wanted}`);
}

await render('<div class="ms-bg-primary"><ul class="ms-list ms-ghost"><li>A</li></ul></div>');
const [bare, fill] = [await style('li', 'color'), await style('div', 'color')];
expect('ms-list ms-ghost, without a surface, takes the color of the fill', bare === fill, `${bare}, expected ${fill}`);

await render('<nav class="ms-pagination ms-sharp"><a class="ms-pagination-link" href="#">1</a></nav>');
expect('ms-sharp reaches the links of ms-pagination', (await style('a', 'borderRadius')) === '0px', await style('a', 'borderRadius'));
await render('<nav class="ms-breadcrumb ms-soft ms-sharp"></nav>');
expect('ms-sharp reaches ms-breadcrumb', (await style('nav', 'borderRadius')) === '0px', await style('nav', 'borderRadius'));

await render('<button class="ms-btn ms-pos-absolute" data-ms-tooltip="Close">x</button>');
expect('a tooltip leaves ms-pos-absolute alone', (await style('button', 'position')) === 'absolute', await style('button', 'position'));

await render('<div class="ms-container ms-xl"><input class="ms-switch" type="checkbox"></div>');
expect("a switch is 24px tall, whatever the size of the container around it", (await style('input', 'height')) === '24px', await style('input', 'height'));

const step = '<li class="ms-step-item"><span class="ms-step-icon"></span><h3>A heading that is long enough</h3><p>Text</p></li>';
for (const [width, rows] of [[700, 1], [340, 3]]) {
  await render(`<div style="width: ${width}px"><ol class="ms-step">${step.repeat(3)}</ol></div>`);
  const got = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('h3'));
    const icon = document.querySelector('.ms-step-icon').getBoundingClientRect();
    return {
      rows: new Set([...document.querySelectorAll('li')].map((li) => li.offsetTop)).size,
      out: document.querySelector('ol').scrollWidth - document.querySelector('ol').clientWidth,
      covered: [...range.getClientRects()].some((r) => r.right > icon.left && r.top < icon.bottom),
    };
  });
  expect(`ms-step in ${width}px: ${rows} row(s), nothing out, no heading under an icon`, got.rows === rows && got.out <= 0 && !got.covered, JSON.stringify(got));
}

await render('<div dir="rtl"><div dir="ltr"><input class="ms-switch" type="checkbox" checked></div></div>');
const thumb = await style('input', 'backgroundPosition');
expect('a switch follows the direction of its own text', thumb.startsWith('100%'), thumb);

// The ring is 2px wide: any offset above -2px puts it under the edge that clips.
await render(`<ul class="ms-list"><li><a class="ms-list-link" href="#">A</a></li></ul>
<div class="ms-card"><div class="ms-card-body">A</div><div class="ms-card-section"><a class="ms-card-section-item" href="#">A</a></div></div>
<div class="ms-code"><pre class="ms-code-content" tabindex="0">A</pre></div>`);
for (const part of ['ms-list-link', 'ms-card-section-item', 'ms-code-content']) {
  await page.keyboard.press('Tab');
  const offset = await page.evaluate((c) => document.activeElement.classList.contains(c) && getComputedStyle(document.activeElement).outlineOffset, part);
  expect(`${part}: the focus ring is drawn inside`, offset === '-2px', offset);
}

console.log('States — focus, forced theme, direction, forced colors');
await render('<a href="#">A</a><button class="ms-btn">A</button><input class="ms-switch" type="checkbox">');
for (const tag of ['a', 'button', 'input']) {
  await page.keyboard.press('Tab');
  const [ring, width] = [await style(`${tag}:focus-visible`, 'outlineStyle'), await style(`${tag}:focus-visible`, 'outlineWidth')];
  expect(`<${tag}>: focus draws a ring`, ring === 'solid' && parseFloat(width) >= 2, `${width} ${ring}`);
}

// The system's theme and the attribute are two copies of the same tokens.
const theme = () => page.evaluate(() => {
  const root = getComputedStyle(document.documentElement);
  const names = [...document.styleSheets[0].cssRules].flatMap(function walk(rule) {
    return [...(rule.style ?? []), ...[...(rule.cssRules ?? [])].flatMap(walk)];
  });
  return [...new Set(names)].filter((n) => n.startsWith('--ms-')).sort().map((n) => `${n}: ${root.getPropertyValue(n)}`);
});
for (const [forced, system] of [['dark', 'light'], ['light', 'dark']]) {
  await page.emulateMedia({ colorScheme: forced });
  await render('');
  const wanted = await theme();
  await page.emulateMedia({ colorScheme: system });
  await render('');
  await page.evaluate((t) => { document.documentElement.dataset.msTheme = t; }, forced);
  const got = await theme();
  const apart = got.filter((line, i) => line !== wanted[i]);
  expect(`data-ms-theme="${forced}" on a ${system} system: the same tokens`, wanted.length > 30 && apart.length === 0, apart.join(', '));
}
await page.emulateMedia({ colorScheme: null });

for (const dir of ['ltr', 'rtl']) {
  await render(`<div dir="${dir}">${['ps', 'pe', 'ms', 'me'].map((f) => `<p class="ms-${f}-3">A</p>`).join('')}</div>`);
  const got = await page.evaluate(() => [...document.querySelectorAll('p')].map((p) => {
    const c = getComputedStyle(p);
    return [c.paddingLeft, c.paddingRight, c.marginLeft, c.marginRight].map(parseFloat).join(' ');
  }).join(', '));
  const wanted = { ltr: '12 0 0 0, 0 12 0 0, 0 0 12 0, 0 0 0 12', rtl: '0 12 0 0, 12 0 0 0, 0 0 0 12, 0 0 12 0' }[dir];
  expect(`${dir}: spacing goes to the start and to the end`, got === wanted, got);
}

const rects = (selectors) =>
  page.evaluate((list) => list.map((s) => {
    const { top, right, bottom, left } = document.querySelector(s).getBoundingClientRect();
    return { top, right, bottom, left };
  }), selectors);

/* `hidden` hides whatever carries it: each block, each part, and a display
   utility. `until-found` is left to the browser, which must be able to find
   the text. */
{
  const names = JSON.parse(readFileSync(new URL('../dist/minstyle.classes.json', import.meta.url), 'utf8'))
    .filter((e) => e.kind === 'block' || e.kind === 'part' || e.name.startsWith('ms-d-'))
    .map((e) => e.name);
  await render(names.map((n) => `<div class="${n}" hidden>A</div>`).join(''));
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll('main > [hidden]')].filter((n) => getComputedStyle(n).display !== 'none').map((n) => n.className));
  expect('hidden: no block, part or display utility stays visible', names.length > 100 && shown.length === 0, shown.join(', '));
  await render('<div class="ms-card" hidden="until-found">A</div>');
  const kept = await style('.ms-card', 'display');
  expect('hidden="until-found": left to the browser', kept === 'flex', kept);
}

/* A sidebar in a flex column, to push a button to its bottom, and the toggle
   of its menu: the window decides, like for the shell around it, since the
   sidebar itself is narrow on every screen. */
{
  const shell = (side, expanded = 'false') => `<div class="ms-shell">
    <aside class="ms-shell-side ${side}">
      <nav class="ms-menu ms-stacked ms-ghost" aria-label="Main">
        <button class="ms-menu-toggle ms-btn" type="button" aria-expanded="${expanded}">Menu</button>
        <p class="ms-menu-title">Analytics</p>
        <ul class="ms-menu-list"><li><a class="ms-menu-link" href="#">Overview</a></li><li><a class="ms-menu-link" href="#">Reports</a></li></ul>
      </nav>
      <button class="ms-btn" type="button">Log out</button>
    </aside>
    <main class="ms-shell-main"></main>
  </div>`;
  const wide = page.viewportSize();
  for (const side of ['', 'ms-d-flex ms-flex-col']) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await render(shell(side));
    const r = await rects(['.ms-shell-side', '.ms-menu', '.ms-menu-title', '.ms-menu-list']);
    const [box, menu, title, list] = r;
    expect(`${side || 'plain'} sidebar: the list is under its title, inside the sidebar`,
      list.top >= title.bottom && near(list.left, title.left) && list.right <= box.right && list.bottom <= menu.bottom + 1, JSON.stringify(r));
  }
  for (const [width, expanded, toggle, list] of [
    [1280, 'false', 'none', 'flex'], [1280, 'true', 'none', 'flex'],
    [700, 'false', 'inline-flex', 'none'], [700, 'true', 'inline-flex', 'flex'],
    [390, 'false', 'inline-flex', 'none'], [390, 'true', 'inline-flex', 'flex'],
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await render(shell('', expanded));
    // An item of a flex column: `inline-flex` computes to `flex`.
    const got = [(await style('.ms-menu-toggle', 'display')).replace(/^flex$/, 'inline-flex'), await style('.ms-menu-list', 'display')];
    expect(`sidebar menu, ${width}px, aria-expanded="${expanded}": toggle ${toggle}, list ${list}`, got.join() === [toggle, list].join(), got.join());
  }
  await page.setViewportSize(wide);
}

/* A group of checkboxes: the frame of the browser is gone, and a long line
   doesn't widen it. */
await render('<fieldset class="ms-field"><legend>Notify me</legend><label><input type="checkbox"> By email</label></fieldset>');
{
  const got = [await style('fieldset', 'borderTopWidth'), await style('fieldset', 'paddingLeft'), await style('fieldset', 'minInlineSize'), await style('legend', 'paddingLeft')];
  expect('fieldset and legend: no border, no padding, no minimum width', got.join() === '0px,0px,0px,0px', got.join());
  const [legend, first] = await rects(['legend', 'label']);
  expect('a legend keeps the distance of a label', near(first.top - legend.bottom, 8), `${first.top - legend.bottom}px`);
}

/* Safari on iOS zooms the page on a focused field under 16px. */
{
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const screen = await phone.newPage();
  await screen.setContent(`<style>${css}</style>${['', 'ms-xs', 'ms-xl'].map((size) => `
    <div class="ms-field ${size}"><input aria-label="A"><select aria-label="A"><option>A</option></select><textarea aria-label="A"></textarea>
      <div class="ms-field-group"><input aria-label="A"></div></div>
    <div class="ms-chat ${size}"><form class="ms-chat-form"><textarea aria-label="A"></textarea></form></div>`).join('')}`);
  const [coarse, sizes] = await screen.evaluate(() => [
    matchMedia('(pointer: coarse)').matches,
    [...document.querySelectorAll('input, select, textarea')].map((n) => parseFloat(getComputedStyle(n).fontSize)),
  ]);
  expect('touch screen: every text field is 16px or more, and ms-xl stays larger', coarse && sizes.length === 15 && sizes.every((s) => s >= 16) && sizes.slice(10).every((s) => s > 16), `coarse ${coarse}: ${sizes.join(' ')}`);
  await phone.close();
}

await page.emulateMedia({ forcedColors: 'active' });
await render('<input class="ms-switch" type="checkbox"><input class="ms-switch" type="checkbox" id="on" checked><span class="ms-rating" role="img" aria-label="4 out of 5"></span>');
const [off, on] = [await style('input', 'backgroundColor'), await style('#on', 'backgroundColor')];
expect('forced colors: a switch shows its state', off !== on, `both ${on}`);
expect('forced colors: a rating keeps its name', (await page.getByRole('img', { name: '4 out of 5' }).count()) === 1, 'not in the accessibility tree');
await page.emulateMedia({ forcedColors: null });

await browser.close();

if (failures.length > 0) {
  console.error(`\n${failures.length} layout check(s) failed.`);
  process.exit(1);
}
console.log('\nLayout holds.');
