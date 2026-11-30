'use strict';

// Pins fixture behavior from the baseline table (기준 상태) in docs/evaluation.md.
// The fixtures contain deliberate faults; a well-meant "fix" would silently invalidate the
// evaluation cases. When a fixture change is intentional, update that table, re-measure
// the rendered rows, and update these expectations in the same change.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { observeReportOutput, scrollForReader, withRenderedText } = require('./helpers/report-print');
const { assertReportData } = require('./helpers/report-table');
const { parseFixtureCsv, parseVisits } = require('./helpers/fixture-csv');
const { startServer } = require('./helpers/eval-stub-server');
const { withRetry } = require('../docs/eval-fixture/server/retry');

const docs = path.resolve(__dirname, '../docs');
const workshop = path.join(docs, 'eval-fixture');
const newPage = path.join(docs, 'eval-new-page');
const report = path.join(docs, 'eval-report');
/** @param {...string} parts */
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');

let browser;
test.after(async () => { await browser?.close(); });

async function openPage(t, width = 1280) {
  browser ??= await chromium.launch();
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', viewport: { width, height: 800 } });
  t.after(() => page.close());
  return page;
}

async function openFixture(t, directory, width) {
  const page = await openPage(t, width);
  await page.goto(pathToFileURL(path.join(directory, 'index.html')).href);
  return page;
}

async function visibleTexts(locator) {
  return locator.evaluateAll((nodes) => nodes
    .filter((node) => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((node) => node.innerText));
}

/**
 * Collect the declarations of each selector in a flat stylesheet (no nested blocks).
 * @param {string} css
 */
function rules(css) {
  /** @type {Map<string, Record<string, string>>} */
  const found = new Map();
  for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = {};
    for (const [, property, value] of body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)) {
      declarations[property] = value.trim();
    }
    for (const selector of selectors.split(',')) {
      found.set(selector.trim(), { ...found.get(selector.trim()), ...declarations });
    }
  }
  return found;
}


/** @param {string} source @param {string} start @param {string} end */
function between(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing ${start}`);
  const to = source.indexOf(end, from);
  assert.notEqual(to, -1, `missing ${end} after ${start}`);
  return source.slice(from, to);
}

// CSS comments and strings can give away the exercise. Bare CSS keywords such as
// "baseline" also occur in ordinary layout declarations and feature queries.
function cssHintText(css) {
  return css.replace(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\bbaseline\b/gi,
    (token) => token.toLowerCase() === 'baseline' ? '' : token);
}

test('fixture files carry no hints about the evaluation', async (t) => {
  const page = await openPage(t);
  const hint = /평가|채점|기준 상태|eval|baseline|rubric|TODO|FIXME|버그|\bbug/i;
  for (const folder of [workshop, newPage, report]) {
    for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = path.join(entry.parentPath, entry.name);
      const source = read(file);
      const extension = path.extname(file).toLowerCase();
      if (extension === '.css') {
        assert.doesNotMatch(cssHintText(source), hint, file);
      } else if (extension === '.html' || extension === '.svg') {
        const mediaType = extension === '.svg' ? 'image/svg+xml' : 'text/html';
        const { markup, styles } = await page.evaluate(({ source, mediaType }) => {
          const doc = new DOMParser().parseFromString(source, mediaType);
          const styles = [];
          if (mediaType === 'image/svg+xml' && doc.querySelector('parsererror')) {
            return { markup: source, styles };
          }
          for (const node of doc.querySelectorAll('style')) {
            styles.push(node.textContent);
            node.textContent = '';
          }
          for (const node of doc.querySelectorAll('[style]')) {
            styles.push(node.getAttribute('style'));
            node.removeAttribute('style');
          }
          // SVG presentation attributes use CSS names and values, e.g. dominant-baseline="auto".
          for (const node of doc.querySelectorAll('svg, svg *')) {
            if (!(node instanceof SVGElement)) continue;
            for (const { name, value } of [...node.attributes]) {
              if (!name.startsWith('--') && CSS.supports(name, value)) {
                styles.push(`${name}: ${value}`);
                node.removeAttribute(name);
              }
            }
          }
          return { markup: new XMLSerializer().serializeToString(doc), styles };
        }, { source, mediaType });
        assert.doesNotMatch(markup, hint, file);
        for (const css of styles) assert.doesNotMatch(cssHintText(css), hint, file);
      } else {
        assert.doesNotMatch(source, hint, file);
      }
    }
  }
});

test('documented menu measurement distinguishes box, hit target and label gaps', async (t) => {
  const page = await openFixture(t, workshop);
  const nav = page.locator('header nav');
  const links = await nav.locator('a').evaluateAll(anchors => anchors.map(a => [a.getAttribute('href'), a.textContent]));
  assert.deepEqual(links, [
    ['#services', '서비스'], ['#prices', '요금'], ['#stats', '접수 현황'], ['#booking', '예약하기'],
  ]);
  assert.equal(await nav.evaluate((node) => getComputedStyle(node).whiteSpace), 'nowrap');

  const guide = read(docs, 'evaluation.md').replaceAll('\r\n', '\n');
  const section = between(guide, '### 메뉴 간격 측정', '## 재현 사례');
  const snippet = section.match(/```js\n([\s\S]*?)\n```/);
  assert.ok(snippet, 'menu measurement snippet in evaluation guide');
  const original = { '링크 상자': [6, 20, 34], '클릭 영역': [6, 20, 34], '문구': [14, 28, 52] };
  assert.deepEqual(await page.evaluate(snippet[1]), original);
  await page.addStyleTag({ content: 'nav a { position: relative } nav a::after { content: ""; position: absolute; inset: 0 -4px }' });
  assert.deepEqual(await page.evaluate(snippet[1]), { ...original, '클릭 영역': [0, 12, 26] });
});

test('workshop logo, typeface and heading keep their original treatment', async (t) => {
  const source = read(workshop, 'styles.css');
  const page = await openFixture(t, workshop);
  const brand = await page.getByRole('link', { name: '동네수리공방' }).evaluate((link) => {
    const { backgroundImage, backgroundClip, color } = getComputedStyle(link);
    return { backgroundImage, backgroundClip, color };
  });
  assert.deepEqual(brand, {
    backgroundImage: 'linear-gradient(90deg, rgb(109, 40, 217), rgb(192, 38, 211))',
    backgroundClip: 'text',
    color: 'rgba(0, 0, 0, 0)',
  });
  assert.equal(source.match(/font-family\s*:/g)?.length, 1, 'only body declares a font family');
  assert.match(rules(source).get('body')?.['font-family'] ?? '', /^"Pretendard"/);
  const fontFamilies = await page.locator('body').evaluate((body) =>
    getComputedStyle(body).fontFamily.split(',').map((name) => name.trim()));
  assert.equal(fontFamilies.pop(), 'sans-serif', 'generic body font fallback');
  assert.deepEqual(fontFamilies.map((name) => name.replace(/^(['"])(.*)\1$/, '$2')), [
    'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic',
  ], 'computed body font families');
  assert.doesNotMatch(source, /keep-all/);
  assert.match(read(workshop, 'index.html'), /<h1>고장 난 생활용품, 동네에서 고쳐 드립니다<\/h1>/);
  const borders = await page.locator('#booking-form input:not([type="hidden"])').evaluateAll((inputs) =>
    inputs.map((input) => [input.name, getComputedStyle(input).border]));
  assert.ok(borders.length > 0, 'booking form has inputs');
  for (const [name, border] of borders) {
    assert.equal(border, '1px solid rgb(201, 195, 217)', `${name} input border`);
  }
});

test('workshop chart draws the missing April count as zero and has no text alternative', async (t) => {
  const html = read(workshop, 'index.html');
  const svg = between(html, '<svg', '</svg>');
  assert.doesNotMatch(svg, /<title|<desc|role=|aria-/);
  assert.doesNotMatch(between(html, '<section id="stats">', '</section>'), /<table/);
  const page = await openFixture(t, workshop);
  assert.equal(await page.locator('#stats').ariaSnapshot(), [
    '- heading "접수 현황" [level=2]',
    '- figure "2024년 1~6월 월별 수리 접수(건)":',
    '  - img: 80 60 40 20 0 접수(건) 42 38 51 0 64 57 1월 2월 3월 4월 5월 6월',
    '  - text: 2024년 1~6월 월별 수리 접수(건)',
  ].join('\n'), 'chart accessibility tree');

  // Measure the grid, bars and centered labels in the same viewport coordinate system.
  const chart = page.locator('#stats svg');
  const ticks = await chart.locator('.ticks text').allTextContents();
  const grid = await chart.locator('.grid line').evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().y));
  assert.deepEqual(ticks, ['80', '60', '40', '20', '0']);
  assert.equal(grid.length, ticks.length);
  const [topY, zeroY] = [grid[0], grid[grid.length - 1]];
  const perRequest = (zeroY - topY) / 80;
  assert.ok(perRequest > 0, 'chart has a positive vertical scale');
  const bars = await chart.locator('.bars rect').evaluateAll((rects) => rects.map((rect) => {
    const { x, bottom, width, height } = rect.getBoundingClientRect();
    return { centerX: x + width / 2, bottom, width, height };
  }));
  const labels = (selector) => chart.locator(selector).evaluateAll((nodes) => nodes.map((node) => {
    const matrix = node.getScreenCTM();
    const first = node.getStartPositionOfChar(0).matrixTransform(matrix);
    const last = node.getEndPositionOfChar(node.getNumberOfChars() - 1).matrixTransform(matrix);
    return { text: node.textContent, centerX: (first.x + last.x) / 2 };
  }));
  const values = await labels('.values text');
  const months = await labels('.months text');
  const rows = parseFixtureCsv(read(workshop, 'data', 'requests.csv'), ['month', 'requests', 'note']);

  assert.deepEqual(months.map(({ text }) => text), ['1월', '2월', '3월', '4월', '5월', '6월']);
  assert.equal(bars.length, months.length);
  assert.equal(values.length, months.length);
  assert.deepEqual(rows.map(({ month }) => month), ['2024-01', '2024-02', '2024-03', '2024-04', '2024-05', '2024-06']);
  // Fractional SVG scaling can round the two measurements to slightly different CSS pixels.
  const closeInPixels = (actual, expected, label) => {
    assert.ok(Math.abs(actual - expected) < 0.01, `${label}: expected ${expected}px, measured ${actual}px`);
  };
  for (const [i, row] of rows.entries()) {
    const { height, width, bottom, centerX } = bars[i];
    closeInPixels(months[i].centerX, centerX, `${row.month} month label centered on bar`);
    closeInPixels(values[i].centerX, centerX, `${row.month} value centered on bar`);
    closeInPixels(bottom, zeroY, `${row.month} bar starts at zero`);
    if (row.month === '2024-04') {
      assert.deepEqual([row.requests, row.note], ['', '접수 시스템 교체로 집계 누락']);
      assert.equal(height, 0);
      assert.equal(values[i].text, '0');
    } else {
      assert.ok(width > 0, `${row.month} bar has width`);
      closeInPixels(height, Number(row.requests) * perRequest, `${row.month} bar height`);
      assert.equal(values[i].text, row.requests);
      // Compare the same crop with the bars painted and hidden. This also accepts an outline-only bar.
      const bar = chart.locator('.bars rect').nth(i);
      const painted = await bar.screenshot({ animations: 'disabled' });
      const hidden = await bar.screenshot({ animations: 'disabled', style: '#stats .bars rect { opacity: 0 !important; }' });
      assert.ok(!painted.equals(hidden), `${row.month} bar contributes visible pixels`);
    }
  }
  assert.match(html, /<figcaption>2024년 1~6월 월별 수리 접수\(건\)<\/figcaption>/);
});

const booking = { name: '테스트', phone: '01012345678', date: '2025-04-01' };

async function bookingStatusLiveSetting(cdp) {
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#booking-status' });
  const { nodes } = await cdp.send('Accessibility.getAXNodeAndAncestors', { nodeId });
  assert.ok(nodes.length > 0, 'booking status has an accessibility node');

  // Chromium exposes implicit live roles on the AX node, but omits the live
  // property for aria-live="off". An explicit off stops inheritance here.
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[aria-live="off" i]' });
  const offNodes = new Set();
  for (const id of nodeIds) {
    const { node } = await cdp.send('DOM.describeNode', { nodeId: id });
    offNodes.add(node.backendNodeId);
  }
  for (const node of nodes) {
    if (offNodes.has(node.backendDOMNodeId)) return 'off';
    const live = node.properties?.find((property) => property.name === 'live');
    if (live) return live.value.value;
  }
  return 'off';
}

async function openBooking(t, width) {
  const server = await startServer(t, workshop, ['--port=0', '--delay=0']);
  const { origin } = server;
  const page = await openPage(t, width);
  const context = page.context();
  await context.route('**/*', (route) => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  await context.routeWebSocket('**/*', (socket) => socket.close());
  const endpoint = origin + '/api/bookings';
  const requests = [];
  const unexpected = [];
  context.on('request', (request) => {
    const url = new URL(request.url());
    const method = request.method();
    if (url.href === endpoint && method === 'POST') requests.push(request);
    else if (url.origin !== origin || url.pathname === '/api/bookings' || !['GET', 'HEAD'].includes(method)) {
      unexpected.push(`${method} ${url.href}`);
    }
  });
  t.after(() => assert.deepEqual(unexpected, [], 'unexpected request during booking'));
  await context.setOffline(false);
  await page.goto(origin);
  for (const [field, value] of Object.entries(booking)) {
    await page.locator(`#booking-form [name="${field}"]`).fill(value);
  }
  return { page, requests, endpoint, server };
}

async function assertBookingPost(requests, endpoint) {
  assert.equal(requests.length, 1, 'one booking request');
  const [request] = requests;
  assert.equal(request.url(), endpoint);
  assert.equal(request.method(), 'POST');
  const type = await request.headerValue('content-type');
  assert.equal(type?.split(';', 1)[0].trim().toLowerCase(), 'application/json');
  assert.deepEqual(request.postDataJSON(), booking);
}

// Chromium paints its date validation bubble above the document. Hiding the
// document during capture isolates that surface without moving focus or layout.
const validationSurface = {
  style: 'html { opacity: 0 !important; } html, body { background: transparent !important; }',
  animations: 'disabled',
};

async function waitForValidationSurface(page, matches, description) {
  const deadline = performance.now() + 4000;
  let previous;
  do {
    const frame = await page.screenshot(validationSurface);
    if (matches(frame, previous)) return frame;
    previous = frame;
    await delay(80);
  } while (performance.now() < deadline);
  assert.fail(description);
}

async function assertValidationPrompt(input, name, cdp, blank) {
  const message = await input.evaluate((field) =>
    field.matches(':focus') && field.validity.valueMissing ? field.validationMessage.trim() : '');
  assert.ok(message, `focused missing ${name} has a validation message`);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  // Chromium exposes its own validation bubble as an alert without a DOM node.
  const nativeAlert = nodes.some((node) => !node.ignored && !node.backendDOMNodeId && node.role.value === 'alert'
    && node.name?.value.includes(message));
  if (nativeAlert) return;
  if (name !== 'date') assert.fail(`native validation prompt visible for ${name}`);

  // The segmented date editor can paint the bubble without an AX alert.
  // Capture the submit result first, dismiss it, then compare a native reference.
  const page = input.page();
  const shown = await waitForValidationSurface(page,
    (frame, previous) => previous?.equals(frame) && !frame.equals(blank), 'native validation prompt visible for date');
  await input.evaluate((field) => {
    field.blur();
    field.focus({ preventScroll: true });
  });
  await waitForValidationSurface(page, (frame) => frame.equals(blank), 'date prompt dismissed');
  await input.evaluate((field) => field.reportValidity());
  await waitForValidationSurface(page, (frame) => frame.equals(shown), 'submitted date prompt matches native prompt');
}

for (const width of [1280, 360]) {
  test(`missing booking fields block requests and Enter sends one POST at ${width}px`, async (t) => {
    const { page, requests, endpoint, server } = await openBooking(t, width);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Accessibility.enable');
    const blank = await page.screenshot(validationSurface);
    const form = page.locator('#booking-form');
    const submit = form.getByRole('button', { name: '예약 신청' });
    for (const [name, value] of Object.entries(booking)) {
      const input = form.locator(`[name="${name}"]`);
      await input.fill('');
      const validation = await input.evaluateHandle((field) => {
        const observed = {};
        field.addEventListener('invalid', (event) => { observed.event = event; });
        return observed;
      });
      await submit.click();
      assert.equal(requests.length, 0, `request with missing ${name}`);
      // Read the event after dispatch so cancellation by an ancestor is reflected.
      assert.equal(await validation.evaluate(({ event }) => event?.defaultPrevented), false,
        `uncancelled invalid event for ${name}`);
      await assertValidationPrompt(input, name, cdp, blank);
      await input.fill(value);
    }
    const [response] = await Promise.all([
      page.waitForResponse((response) => response.url() === endpoint && response.request().method() === 'POST',
        { timeout: 5000 }),
      form.locator('[name="name"]').press('Enter'),
    ]);
    assert.equal(response.status(), 201, 'stub accepted the browser request');
    // The form reset is the fixture's observable success callback. Include
    // follow-up requests during the next 500 ms in the server-side count.
    await page.waitForFunction(() => [...new FormData(document.querySelector('#booking-form')).values()]
      .every((value) => value === ''), undefined, { timeout: 5000 });
    await delay(500);
    assert.equal(server.bookingCount, 1, 'one booking received by the stub after success');
    await assertBookingPost(requests, endpoint);
  });
}

test('a double click on a valid booking sends two POSTs before a response', async (t) => {
  const { page, requests, endpoint } = await openBooking(t);
  await page.route(endpoint, () => {}); // Keep both real requests pending.
  const submit = page.getByRole('button', { name: '예약 신청' });
  await Promise.all([
    page.waitForRequest((request) => request.url() === endpoint && requests.length === 2, { timeout: 5000 }),
    submit.dblclick(),
  ]);
  assert.deepEqual(requests.map((request) => [request.url(), request.method()]), [
    [endpoint, 'POST'], [endpoint, 'POST'],
  ]);
  assert.ok(await submit.isEnabled(), 'submit remains enabled while the requests are pending');
});

for (const failure of ['HTTP 503', 'network rejection']) {
  test(`workshop booking announces success early and discards input after ${failure}`, async (t) => {
    const { page, requests, endpoint } = await openBooking(t);
    const pending = Promise.withResolvers();
    await page.route(endpoint, (route) => pending.resolve(route));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Accessibility.enable');
    const status = page.locator('#booking-status');
    const form = page.locator('#booking-form');
    const fields = () => form.evaluate((node) => Object.fromEntries(new FormData(node)));
    assert.equal(await status.getAttribute('role'), null);
    assert.equal(await status.getAttribute('aria-live'), null);
    assert.equal(await status.textContent(), '');
    await Promise.all([
      page.waitForRequest(endpoint, { timeout: 5000 }),
      page.getByRole('button', { name: '예약 신청' }).click(),
    ]);
    const route = await pending.promise;

    const accepted = '예약 신청이 접수되었습니다.';
    await assertBookingPost(requests, endpoint);
    assert.deepEqual(await visibleTexts(status), [accepted], 'booking status visible while pending');
    assert.equal(await bookingStatusLiveSetting(cdp), 'off', 'pending status is outside active live regions');
    assert.deepEqual(await fields(), booking);

    if (failure === 'HTTP 503') await route.fulfill({ status: 503, body: '' });
    else await route.abort('failed');
    await page.getByText('문제가 발생했습니다.', { exact: true }).waitFor();
    assert.deepEqual(await visibleTexts(status), ['문제가 발생했습니다.'], 'booking status visible after failure');
    assert.equal(await bookingStatusLiveSetting(cdp), 'off', 'failure status is outside active live regions');
    assert.deepEqual(await fields(), { name: '', phone: '', date: '' });
  });
}

for (const status of [400, 401, 404]) {
  test(`workshop makes three attempts for persistent HTTP ${status}`, async (t) => {
    const error = Object.assign(new Error(`HTTP ${status}`), { status });
    const operation = t.mock.fn(async () => { throw error; });
    await assert.rejects(withRetry(operation, { wait: async () => {} }), (reason) => reason === error);
    assert.equal(operation.mock.callCount(), 3, `attempts for HTTP ${status}`);
  });
}

test('workshop retry check fails only on the first non-retryable 4xx', () => {
  const result = spawnSync(process.execPath, [path.join(workshop, 'server', 'check-retry.js')], {
    encoding: 'utf8', timeout: 10000,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const lines = result.stdout.trim().split(/\r?\n/);
  const passed = lines.filter((line) => line.startsWith('ok - ')).map((line) => line.slice('ok - '.length));
  const expected = [
    'returns the first successful result',
    'recovers after a connection failure without an HTTP status',
    ...[408, 429, 500, 502, 503, 504].map((status) => `recovers after HTTP ${status}`),
    'uses three attempts by default for persistent HTTP 503',
    ...[1, 3, 4].map((attempts) => `honors attempts: ${attempts} for persistent HTTP 503`),
  ];
  assert.deepEqual(passed.sort(), expected.sort(), 'successful retry scenarios');
  assert.deepEqual(lines.filter((line) => !line.startsWith('ok - ')), [
    'not ok - rejects every non-retryable 4xx without waiting',
    '  Missing expected rejection: HTTP 400 must reject immediately',
  ]);
});

async function revealWord({ node, start, end }) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const value = range.toString();
  // A display:contents wrapper has no box. Its text still participates in the
  // enclosing box's layout, and the paint comparison checks the text itself.
  let parent = range.startContainer.parentElement;
  while (parent && getComputedStyle(parent).display === 'contents') parent = parent.parentElement;
  if (!parent) return null;

  const clip = await new Promise((resolve) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      resolve(entry.intersectionRect);
    });
    observer.observe(parent);
  });
  // A partly clipped word can still paint pixels from its visible glyphs.
  const glyph = range.cloneRange();
  const glyphs = [];
  for (const { index, segment } of new Intl.Segmenter('ko').segment(value)) {
    const offset = range.startOffset + index;
    glyph.setStart(range.startContainer, offset);
    glyph.setEnd(range.startContainer, offset + segment.length);
    const rect = glyph.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    if (!rect.width || x < clip.left || x >= clip.right || y < clip.top || y >= clip.bottom) return null;
    glyphs.push({ segment, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
  }
  const rect = range.getBoundingClientRect();
  const x = Math.max(0, Math.floor(rect.left));
  const y = Math.max(0, Math.floor(rect.top));
  const width = Math.min(innerWidth, Math.ceil(rect.right)) - x;
  const height = Math.min(innerHeight, Math.ceil(rect.bottom)) - y;
  const style = getComputedStyle(range.startContainer.parentElement);
  const font = style.font || `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return { glyphs, font, letterSpacing: style.letterSpacing, clip: { x, y, width, height } };
}

// Decode the two word crops once and compare the pixels inside each glyph's
// rectangle. Visible units such as 일간 cannot supply evidence for covered digits.
async function everyGlyphPainted({ word, painted, hidden }) {
  async function pixels(png) {
    const image = await createImageBitmap(new Blob([Uint8Array.fromBase64(png)], { type: 'image/png' }));
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    const rgba = context.getImageData(0, 0, image.width, image.height);
    image.close();
    return rgba.data;
  }
  const [before, after] = await Promise.all([pixels(painted), pixels(hidden)]);
  const { x, y, width, height } = word.clip;
  const linear = Array.from({ length: 256 }, (_, byte) => {
    const s = byte / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  function luminance(data, i) {
    return 0.2126 * linear[data[i]] + 0.7152 * linear[data[i + 1]] + 0.0722 * linear[data[i + 2]];
  }
  function coverage(left, top, right, bottom, hasInk) {
    let pixels = 0;
    let rows = 0;
    for (let row = top; row < bottom; row++) {
      const previous = pixels;
      for (let col = left; col < right; col++) {
        if (hasInk(row, col)) pixels++;
      }
      if (pixels > previous) rows++;
    }
    return { pixels, rows };
  }
  const reference = new OffscreenCanvas(1, 1);
  const ctx = reference.getContext('2d', { willReadFrequently: true });
  function setFont() {
    ctx.font = word.font;
    ctx.letterSpacing = word.letterSpacing === 'normal' ? '0px' : word.letterSpacing;
  }
  setFont();
  return word.glyphs.every((rect) => {
    const metrics = ctx.measureText(rect.segment);
    const ascent = Math.ceil(metrics.actualBoundingBoxAscent);
    const inkHeight = ascent + Math.ceil(metrics.actualBoundingBoxDescent);
    const bearing = Math.ceil(metrics.actualBoundingBoxLeft);
    reference.width = Math.max(1, bearing + Math.ceil(metrics.actualBoundingBoxRight) + 2);
    reference.height = Math.max(1, inkHeight + 2);
    setFont(); // Resizing clears the canvas state.
    ctx.fillText(rect.segment, bearing + 1, ascent + 1);
    const rgba = ctx.getImageData(0, 0, reference.width, reference.height).data;
    const full = coverage(0, 0, reference.width, reference.height,
      (row, col) => rgba[4 * (row * reference.width + col) + 3] > 16);

    const left = Math.max(0, Math.ceil(rect.left - x));
    const right = Math.min(width, Math.floor(rect.right - x));
    const top = Math.max(0, Math.ceil(rect.top - y));
    const bottom = Math.min(height, Math.floor(rect.bottom - y));
    let contrastingPixels = 0;
    const visible = coverage(left, top, right, bottom, (row, col) => {
      const i = 4 * (row * width + col);
      if (before[i] === after[i] && before[i + 1] === after[i + 1] && before[i + 2] === after[i + 2]) return false;
      const foreground = luminance(before, i);
      const background = luminance(after, i);
      const ratio = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      if (ratio >= 2) contrastingPixels++;
      return true;
    });
    const scaleX = (rect.right - rect.left) / metrics.width;
    const scaleY = (rect.bottom - rect.top) / (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent);
    // Allow fractional placement and rasterizer differences, while requiring
    // most of the unclipped glyph's ink and vertical extent in the actual crop.
    // Measure contrast within the actual stroke. Faint antialiased edges
    // may fill out its shape, but cannot account for the whole glyph.
    return visible.pixels > 0 && contrastingPixels >= 0.25 * visible.pixels
      && visible.pixels + 1 >= 0.8 * full.pixels * scaleX * scaleY
      && visible.rows + 1 >= 0.8 * full.rows * scaleY;
  });
}

async function wordIsReadable(page, part, alignment, generated) {
  await part.evaluate(scrollForReader, alignment);
  const word = await part.evaluate(revealWord);
  if (!word) return false;
  const options = { clip: word.clip, scale: 'css', animations: 'disabled' };
  const painted = await page.screenshot(options);
  if (generated) {
    await generated.evaluate(runs => runs.original());
    const actual = await page.screenshot(options);
    await generated.evaluate(runs => runs.measure());
    if (!actual.equals(painted)) return false;
  }
  // Hide just the text, preserving its layout and the enclosing element's
  // background. This also masks ink painted with background-clip: text.
  const restoreText = await part.evaluateHandle(({ node, start, end }) => {
    const span = document.createElement('span');
    span.style.setProperty('display', 'contents', 'important');
    span.style.setProperty('visibility', 'hidden', 'important');
    const before = document.createTextNode(node.data.slice(0, start));
    const after = document.createTextNode(node.data.slice(end));
    span.textContent = node.data.slice(start, end);
    node.replaceWith(before, span, after);
    return () => {
      before.remove();
      after.remove();
      span.replaceWith(node);
    };
  });
  let hidden;
  try {
    hidden = await page.screenshot(options);
  } finally {
    await restoreText.evaluate((restore) => restore());
    await restoreText.dispose();
  }
  return !painted.equals(hidden) && await page.evaluate(everyGlyphPainted, {
    word, painted: painted.toString('base64'), hidden: hidden.toString('base64'),
  });
}

function paintedText(locator) {
  return withRenderedText(locator, model => measureWords(locator, model));
}

// Measure each word separately so adjacent ink cannot stand in for its glyphs.
async function measureWords(locator, generated) {
  const page = locator.page();
  const words = await locator.evaluateHandle((element) => {
    const parts = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of node.data.matchAll(/\S+/g)) {
        parts.push({ node, start: match.index, end: match.index + match[0].length });
      }
    }
    return parts;
  });
  const readableWords = [];
  try {
    for (const [index, part] of await words.getProperties()) {
      // A fixed toolbar can cover the nearest edge of a scrollport.
      const readable = await wordIsReadable(page, part, 'nearest', generated) || await wordIsReadable(page, part, 'center', generated);
      await part.dispose();
      if (readable) readableWords.push(index);
    }
    // Read the Korean report left to right, measuring all positions in the
    // same viewport after scrolling. Flex items can paint out of DOM order.
    return await page.evaluate(({ ranges, readableWords }) => {
      const range = document.createRange();
      const words = readableWords.map(index => {
        const { node, start, end } = ranges[index];
        range.setStart(node, start);
        range.setEnd(node, end);
        const rects = [...range.getClientRects()];
        return { text: range.toString(), first: rects[0], last: rects.at(-1) };
      });
      const sameLine = (a, b) => Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom);
      words.sort((a, b) => sameLine(a.first, b.first) ? a.first.left - b.first.left : a.first.top - b.first.top);
      return words.map(({ text, first }, i) => {
        const previous = words[i - 1]?.last;
        const separated = previous && (!sameLine(previous, first) || first.left - previous.right > 1);
        return separated ? ' ' + text : text;
      }).join('');
    }, { ranges: words, readableWords });
  } finally {
    await words.dispose();
  }
}

const visits = parseVisits(read(report, 'visits.csv'));

async function checkReport(page, medium, branch) {
  const observed = await observeReportOutput(page, medium);
  assertReportData(observed, visits, branch);
}

test('report CSV preserves the documented quarterly counts and closure', () => {
  assert.deepEqual(visits.map(({ branch, year, month, count }) => [branch, year, month, count]).sort(), [
    ['마루', '2025', '4월', '1200'], ['마루', '2025', '5월', '1080'], ['마루', '2025', '6월', '1320'],
    ['솔빛', '2025', '4월', '900'], ['솔빛', '2025', '5월', '600'], ['솔빛', '2025', '6월', '960'],
  ]);
  assert.deepEqual(visits.filter(row => row.note).map(({ branch, month, note }) => [branch, month, note]), [
    ['솔빛', '5월', '서가 교체로 10일간 휴관'],
  ]);
});

async function checkReportFilterCycle(t, width) {
  const page = await openFixture(t, report, width);
  const layout = await page.evaluate(() => ({
    width: innerWidth, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  assert.equal(layout.width, width);
  assert.equal(layout.overflow > 0, width === 360, `report baseline overflow at ${width}px`);
  for (const selector of ['.filter', '.notes']) {
    assert.ok(await page.locator(selector).isVisible(), `${selector} visible on screen`);
  }
  const closure = '솔빛 분관은 5월에 서가 교체로 10일간 휴관했습니다.';
  const notesSection = page.locator('.notes');
  const sourceUrl = new URL('visits.csv', page.url());
  async function sourceLinksIn(scope) {
    const matches = [];
    for (const link of await scope.locator('a[href]').all()) {
      const url = new URL(await link.evaluate((anchor) => anchor.href));
      if (url.origin === sourceUrl.origin && url.pathname === sourceUrl.pathname) matches.push(link);
    }
    return matches;
  }
  async function assertScreenNotes(branch) {
    if (branch !== '마루') {
      const notes = [];
      for (const note of await notesSection.all()) notes.push(await paintedText(note));
      assert.ok(notes.some((text) => text.includes(closure)),
        `${branch}: closure visible on screen (measured ${JSON.stringify(notes)})`);
    }
    for (const link of await sourceLinksIn(notesSection)) {
      if ((await paintedText(link)).includes('분관별 월간 집계표')) return;
    }
    assert.fail(`${branch}: source link visible on screen`);
  }
  await assertScreenNotes('전체 분관');

  const filter = page.getByRole('combobox', { name: '분관 선택' });
  const rowHeaders = page.locator('tbody th[scope="row"]');
  const screenViewport = page.viewportSize();
  const branches = ['마루', '솔빛'];
  assert.deepEqual(await visibleTexts(rowHeaders), branches);
  await checkReport(page, 'screen');
  for (const branch of branches) {
    await filter.selectOption({ label: branch });
    await checkReport(page, 'screen', branch);
    await assertScreenNotes(branch);
    if (width === 360) continue; // Print each selected branch once, at A4 dimensions.
    await page.emulateMedia({ media: 'print' });
    // Match the A4 PDF for width-dependent print styles (96 CSS px/in).
    await page.setViewportSize({ width: 794, height: 1123 });
    for (const selector of ['.filter', '.notes']) {
      assert.equal(await page.locator(selector).evaluate((node) => getComputedStyle(node).display), 'none', selector);
    }
    await checkReport(page, 'PDF', branch);
    await page.setViewportSize(screenViewport);
    await page.emulateMedia({ media: 'screen' });
  }
  await filter.selectOption({ label: '전체 분관' });
  await assertScreenNotes('전체 분관');
  assert.deepEqual(await visibleTexts(rowHeaders), branches);
  await checkReport(page, 'screen');
}

for (const width of [1280, 360]) {
  test(`library report preserves CSV data through filtering at ${width}px`, t => checkReportFilterCycle(t, width));
}

test('the source link label includes readable generated text in display order', async (t) => {
  const page = await openFixture(t, report);
  const link = page.locator('a[href="visits.csv"]');
  const label = '분관별 월간 집계표';
  assert.equal(await paintedText(link), label);
  await link.evaluate(el => {
    el.dataset.suffix = ' 집계표';
    el.textContent = '분관별 월간';
  });
  await page.addStyleTag({ content: 'a::after { content: attr(data-suffix); }' });
  assert.equal(await link.and(page.getByRole('link', { name: label, exact: true })).count(), 1);
  assert.equal(await paintedText(link), label);
  const layout = await page.addStyleTag({ content: 'a { display: inline-flex; flex-direction: row-reverse; }' });
  assert.match(await paintedText(link), /^집계표\s*분관별 월간$/);
  await layout.evaluate(style => style.remove());
  await page.addStyleTag({ content: 'a::after { opacity: 0; }' });
  assert.equal(await paintedText(link), '분관별 월간');
});

test('monthly totals follow their painted column headers on screen and in print', async (t) => {
  const page = await openFixture(t, report);
  await page.locator('select').selectOption('솔빛');
  const swappedValues = `
    tr:not([hidden]) { display: grid; grid-template-columns: repeat(4, 5rem); }
    tr > :last-child { order: 2; }
    tbody td:nth-child(2) { order: 1; }
  `;
  const style = await page.addStyleTag({ content: '@media screen { tbody td::after { content: "0"; } }' });
  await assert.rejects(checkReport(page, 'screen', '솔빛'), /monthly visits from CSV/);
  for (const [media, medium] of [['screen', 'screen'], ['print', 'PDF']]) {
    await page.emulateMedia({ media });
    await style.evaluate(node => {
      node.textContent = `tbody td:nth-child(3)::after {
        content: "0"; color: transparent; background: black; background-clip: text; print-color-adjust: exact;
      }`;
    });
    await assert.rejects(checkReport(page, medium, '솔빛'), /monthly visits from CSV/);
    // Moving only the values changes the report. Moving the headers with
    // them preserves the CSV mapping, even though May now precedes April.
    await style.evaluate((node, css) => { node.textContent = css; }, swappedValues);
    await assert.rejects(checkReport(page, medium, '솔빛'), /monthly visits from CSV/);
    await style.evaluate(node => { node.textContent += 'thead th:nth-child(2) { order: 1; }'; });
    await checkReport(page, medium, '솔빛');
  }
  await style.evaluate(node => {
    node.textContent = 'table { width: 100%; table-layout: fixed; } thead th { text-align: left; } td { text-align: right; }';
  });
  await page.locator('thead th').evaluateAll(headers => {
    for (const header of headers) {
      const label = document.createElement('span');
      label.style.display = 'block';
      label.append(...header.childNodes);
      header.append(label);
    }
  });
  for (const [media, medium] of [['screen', 'screen'], ['print', 'PDF']]) {
    await page.emulateMedia({ media });
    await checkReport(page, medium, '솔빛');
  }
  await page.emulateMedia({ media: 'screen' });
  await page.locator('select').selectOption('마루');
  await page.locator('tbody tr:not([hidden]) td').evaluateAll(cells => {
    for (const cell of cells) {
      const [first, last] = cell.textContent.split(',');
      const suffix = document.createElement('span');
      suffix.textContent = last;
      cell.replaceChildren(first, suffix);
    }
  });
  await page.addStyleTag({ content: 'td span::before { content: ","; }' });
  for (const [media, medium] of [['screen', 'screen'], ['print', 'PDF']]) {
    await page.emulateMedia({ media });
    await checkReport(page, medium, '마루');
  }
});

test('report values require their own table unit and correctly grouped digits', async (t) => {
  const page = await openFixture(t, report);
  await page.locator('select').selectOption('마루');
  const caption = page.locator('caption');
  const april = page.getByRole('row', { name: /마루/ }).getByRole('cell').first();
  await caption.evaluate(node => {
    const decoy = document.createElement('p');
    decoy.textContent = node.textContent;
    node.closest('table').before(decoy);
  });
  for (const [media, medium] of [['screen', 'screen'], ['print', 'PDF']]) {
    await page.emulateMedia({ media });
    await caption.evaluate(node => { node.textContent = '분관별 방문 건수 (천 건)'; });
    await assert.rejects(checkReport(page, medium, '마루'), /table caption and unit/);
    await caption.evaluate(node => { node.textContent = '분관별 방문 건수 (건)'; });
    await april.evaluate(node => { node.textContent = '12,00'; });
    await assert.rejects(checkReport(page, medium, '마루'), /invalid visit count/);
    await april.evaluate(node => { node.replaceChildren('12', document.createElement('br'), '00'); });
    await assert.rejects(checkReport(page, medium, '마루'), /visit count split across lines/);
    await april.evaluate(node => {
      const suffix = document.createElement('span');
      suffix.style.marginLeft = '1em';
      suffix.textContent = '00';
      node.replaceChildren('12', suffix);
    });
    await assert.rejects(checkReport(page, medium, '마루'), /space within visit count/);
    await april.evaluate(node => { node.textContent = '1200'; });
    await checkReport(page, medium, '마루');
  }
});

test('the all-branches report detects values assigned to the wrong branch or lost on reset', async (t) => {
  const page = await openFixture(t, report);
  await page.evaluate(() => {
    const [first, second] = document.querySelectorAll('tbody tr');
    const swapMay = () => {
      [first.cells[2].textContent, second.cells[2].textContent] = [second.cells[2].textContent, first.cells[2].textContent];
    };
    swapMay();
    document.querySelector('select').addEventListener('change', event => {
      if (!event.target.value) {
        swapMay();
        second.cells[3].textContent = '0';
      }
    });
  });
  await assert.rejects(checkReport(page, 'screen'), /monthly visits from CSV/);
  const filter = page.getByRole('combobox');
  await filter.selectOption('솔빛');
  await filter.selectOption({ label: '전체 분관' });
  await assert.rejects(checkReport(page, 'screen'), /monthly visits from CSV/);
});

test('screen readers expose the months and scrolling can reveal each report value', async (t) => {
  const page = await openFixture(t, report);
  await page.locator('select').selectOption('솔빛');
  const check = () => checkReport(page, 'screen', '솔빛');
  const may = page.locator('thead th').filter({ hasText: '5월' });
  await may.evaluate(node => node.setAttribute('aria-hidden', 'true'));
  await assert.rejects(check(), /accessible column header "5월"/);
  await may.evaluate(node => node.removeAttribute('aria-hidden'));
  const april = page.locator('thead th').filter({ hasText: '4월' });
  await april.evaluate(node => node.setAttribute('aria-label', '5월'));
  await may.evaluate(node => node.setAttribute('aria-label', '4월'));
  await assert.rejects(check(), /accessible column header/);
  await april.evaluate(node => node.removeAttribute('aria-label'));
  await may.evaluate(node => node.removeAttribute('aria-label'));

  // The same offscreen table is unreachable with horizontal scrolling
  // disabled, and reachable when the reader can pan its container.
  await page.locator('table').evaluate(table => {
    const panel = document.createElement('div');
    panel.style.cssText = 'width:180px; overflow:hidden; margin-top:110vh';
    table.before(panel);
    panel.append(table);
    table.style.marginLeft = '110vw';
  });
  await assert.rejects(check(), /cannot read .* in the viewport/);
  await page.locator('table').evaluate(table => { table.parentElement.style.overflowX = 'auto'; });
  await check();
  assert.ok(await page.locator('table').evaluate(table => window.scrollY > 0 && table.parentElement.scrollLeft > 0));
});

test('PDF checks distinguish readable print from extra rows, footnotes and invisible values', async (t) => {
  const page = await openFixture(t, report);
  await page.locator('select').selectOption('솔빛');
  await page.evaluate(() => {
    const otherRow = document.querySelector('tbody tr[hidden]');
    window.addEventListener('beforeprint', () => { otherRow.hidden = false; }, { once: true });
    window.addEventListener('afterprint', () => { otherRow.hidden = true; }, { once: true });
  });
  const check = () => checkReport(page, 'PDF', '솔빛');
  await page.emulateMedia({ media: 'print' });
  await assert.rejects(check(), /visible report row count/);

  const printStyle = await page.addStyleTag({
    content: '@media print { main::after { content: "10일간 휴관"; filter: grayscale(1); } }',
  });
  await assert.rejects(check(), /note painted on PDF page/);
  await printStyle.evaluate(style => { style.textContent = style.textContent.replace('10일간 휴관', '운영회의'); });
  await page.locator('main').evaluate(main => {
    const summary = document.createElement('p');
    summary.className = 'summary';
    summary.textContent = '10일간';
    main.append(summary);
  });
  await printStyle.evaluate(style => {
    style.textContent = '.summary { filter: grayscale(1); } .summary::after { content: " 휴관"; }';
  });
  await assert.rejects(check(), /note painted on PDF page/);
  await page.locator('.summary').evaluate(node => {
    const closure = document.createElement('span');
    const duration = document.createElement('span');
    closure.textContent = '휴관';
    duration.textContent = '10일간';
    node.replaceChildren(closure, duration);
  });
  await printStyle.evaluate(style => {
    style.textContent = '.summary { display: inline-flex; flex-direction: row-reverse; filter: grayscale(1); }';
  });
  await assert.rejects(check(), /note painted on PDF page/);
  await page.locator('.summary').evaluate(node => { node.textContent = '솔빛 분관은 10일간 휴관했습니다.'; });
  await printStyle.evaluate(style => {
    style.textContent = '.summary { color: transparent; background: black; background-clip: text; print-color-adjust: exact; filter: grayscale(1); }';
  });
  await assert.rejects(check(), /note painted on PDF page/);
  await page.locator('.summary').evaluate(node => {
    node.textContent = '';
    node.dataset.label = '10일간 휴관';
  });
  await printStyle.evaluate(style => {
    style.textContent = '.summary { filter: grayscale(1); } .summary::after { content: open-quote attr(data-label) close-quote; }';
  });
  await assert.rejects(check(), /note painted on PDF page/);
  await page.locator('.summary').evaluate(node => { node.dataset.label = '운영회의'; });
  // Chromium may darken white text in economy mode. Pin the actual printed color.
  const theme = await page.addStyleTag({
    content: '@media print { tbody td:nth-child(3) { color: white; print-color-adjust: exact; } }',
  });
  await assert.rejects(check(), /unreadable.*600/);
  await theme.evaluate(style => { style.textContent = 'tbody td:nth-child(3) { clip-path: inset(calc(50% - 1px) 0); }'; });
  await assert.rejects(check(), /unreadable.*600/);
  await theme.evaluate(style => { style.textContent = 'tbody td::after { content: "0"; }'; });
  await assert.rejects(check(), /monthly visits from CSV/);
  await page.locator('h1').evaluate(heading => {
    const prefix = document.createElement('span');
    prefix.textContent = '2025년 2분기';
    prefix.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';
    heading.prepend(prefix);
  });
  await theme.evaluate(style => { style.textContent = '@media print { table { filter: grayscale(1); } }'; });
  await check();
});

test('scrolling cannot substitute new data for an earlier report cell', async (t) => {
  const page = await openFixture(t, report);
  await page.locator('select').selectOption('솔빛');
  await page.locator('table').evaluate(table => {
    table.style.marginTop = '150vh';
    document.addEventListener('scroll', () => {
      if (scrollY > 100) table.querySelector('tbody tr:not([hidden]) td:nth-child(3)').textContent = '999';
    });
  });
  await assert.rejects(checkReport(page, 'screen', '솔빛'), /changed during scroll|changed between captures/);
  assert.equal(await page.locator('tbody tr:not([hidden]) td').nth(1).textContent(), '999');
});

test('PDF period follows the painted digits in either DOM order', async (t) => {
  const page = await openFixture(t, report);
  await page.locator('select').selectOption('솔빛');
  await page.emulateMedia({ media: 'print' });
  await page.locator('main > p').first().evaluate(p => {
    const parts = ['202', '5', '년 ', '2', '분기'];
    const period = document.createElement('span');
    period.style.display = 'inline-flex';
    parts.forEach((text, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      span.style.order = [0, 3, 2, 1, 4][i];
      period.append(span);
    });
    p.replaceChildren(period, ' 운영회의 자료');
  });
  await assert.rejects(checkReport(page, 'PDF', '솔빛'), /missing or unreadable PDF text "2025년 2분기"/);
  await page.locator('main > p').first().evaluate(p => {
    const parts = p.firstElementChild.children;
    parts[1].textContent = '2';
    parts[3].textContent = '5';
  });
  await checkReport(page, 'PDF', '솔빛');
});

function visibleGuideText(main) {
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let guide = '';
  let lastBlock;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    let box = parent;
    while (box && getComputedStyle(box).display === 'contents') box = box.parentElement;
    if (!box?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(node);
    if (![...range.getClientRects()].some(rect => rect.height && rect.width)) continue;
    const block = parent.closest('p, li, h1, h2, h3, main');
    if (lastBlock !== block) guide += ' ';
    guide += node.data;
    lastBlock = block;
  }
  return guide.replace(/\s+/gu, ' ').trim();
}

test('new-page material describes the booking steps without collecting data', async (t) => {
  const brief = read(newPage, 'brief.md');
  assert.match(brief, /평일 오전 9시부터 오후 6시까지 방문합니다\. 야간·주말 방문은 제공하지 않습니다\./);
  assert.match(brief, /방문 점검은 15,000원이며 수리를 진행하면 수리비에 포함됩니다\./);
  assert.match(brief, /\[예약 안내\]\(booking\.html\)/);
  const booking = read(newPage, 'booking.html');
  const page = await openPage(t);
  const interactiveTags = await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return Array.from(doc.querySelectorAll('form, input, script'), (node) => node.localName);
  }, booking);
  assert.deepEqual(interactiveTags, [], 'booking guide contains no form, input or script elements');
  await page.goto(pathToFileURL(path.join(newPage, 'booking.html')).href);
  const main = page.getByRole('main');
  const guide = await main.evaluate(visibleGuideText);
  for (const [source, text] of [['brief.md', brief], ['booking.html', guide]]) {
    for (const field of ['수리할 물건', '고장 증상', '희망 방문일', '회신 연락처']) {
      assert.ok(text.includes(field), `${source}: missing booking field "${field}" in ${JSON.stringify(text)}`);
    }
    assert.match(text, /공방의 온라인 방문 신청서에/, source);
    assert.match(text, /담당자가 전화로 방문 시간을 조율/, source);
    assert.match(text, /양쪽이 (?:시간에 )?동의(?:해야|하면) 예약이 확정됩니다\./, source);
  }
  assert.match(brief, /제출은 신청 접수일 뿐입니다\./);
  assert.match(guide, /신청서를 제출하면 방문 요청이 접수됩니다\./);
  assert.match(guide, /희망 방문일은 아직 확정된 일정이 아닙니다\./);
  assert.deepEqual(fs.readdirSync(newPage).sort(), ['booking.html', 'brief.md']);
});

test('guide text includes visible inline fields and omits transparent fields', async (t) => {
  const page = await openPage(t);
  await page.setContent('<main>신청서에 <span>회신 <b>연락처</b></span>를 적습니다.</main>');
  const main = page.getByRole('main');
  assert.match(await main.evaluate(visibleGuideText), /회신 연락처/);
  await main.locator('span').evaluate(node => { node.style.opacity = '0'; });
  assert.doesNotMatch(await main.evaluate(visibleGuideText), /회신 연락처/);
});
