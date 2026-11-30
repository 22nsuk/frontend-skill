'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { script, startServer } = require('./helpers/eval-stub-server');
const test = require('node:test');

const fixture = path.resolve(__dirname, '../docs/eval-fixture');
const fields = { name: '예시', phone: '000', date: '2027-01-01' };
const booking = {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(fields),
};

async function expectLine(lines, expected) {
  assert.equal((await lines.next()).value, expected);
}

function timerProbe(delay) {
  return ['--import', `data:text/javascript,${encodeURIComponent(`(${observeBookingDelay})(${delay});`)}`];
}

// Observe the booking timer inside the child while letting Node schedule and cancel it.
function observeBookingDelay(delay) {
  const schedule = globalThis.setTimeout;
  const cancel = globalThis.clearTimeout;
  const pending = new Set();
  globalThis.setTimeout = (callback, ms, ...args) => {
    if (ms !== delay) return schedule(callback, ms, ...args);
    const timer = schedule(function (...callbackArgs) {
      pending.delete(timer);
      console.log('booking delay elapsed');
      callback.apply(this, callbackArgs);
    }, ms, ...args);
    pending.add(timer);
    console.log('booking delay scheduled');
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    cancel(timer);
    if (pending.delete(timer)) console.log('booking delay cleared');
  };
}

test('refuses to serve without an explicit workspace directory', () => {
  for (const args of [[], [''], ['--port', '0'], [script], [path.join(fixture, 'missing')]]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 3000 });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /existing workspace directory/);
  }
});

test('rejects invalid options before serving the workspace', () => {
  const cases = [
    [['--port', '0', '--stats', '503'], /--stats/],
    [['--status'], /--status/],
    [['--status', '--delay', '0'], /--status/],
    [['--delay', 'two-seconds'], /--delay/],
    [['--delay=-1'], /--delay/],
    [['--delay=2147483648'], /--delay/],
    [['--status=503.5'], /--status/],
    [['--status=199'], /--status/],
    [['--status=600'], /--status/],
    [['--port=65536'], /--port/],
    [['--status', '201', '--status=503'], /--status/],
    [['extra'], /extra/],
  ];
  for (const [args, diagnostic] of cases) {
    const result = spawnSync(process.execPath, [script, fixture, ...args], { encoding: 'utf8', timeout: 3000 });
    assert.equal(result.status, 1, `expected ${args.join(' ')} to fail before listening`);
    assert.match(result.stderr, diagnostic);
    assert.doesNotMatch(result.stdout, /serving /);
  }
});

test('serves static files only within the resolved workspace', { timeout: 8000 }, async (t) => {
  const tempRoot = await fs.realpath(os.tmpdir());
  const temp = await fs.mkdtemp(path.join(tempRoot, 'frontend-stub-'));
  t.after(async () => {
    assert.equal(path.dirname(await fs.realpath(temp)), tempRoot);
    await fs.rm(temp, { recursive: true, force: true });
  });
  const workspace = path.join(temp, 'site');
  const assets = path.join(workspace, 'assets');
  const sibling = path.join(temp, 'site-other');
  await fs.mkdir(assets, { recursive: true });
  await fs.mkdir(sibling);
  await fs.writeFile(path.join(sibling, 'empty.css'), '');
  await fs.writeFile(path.join(assets, 'theme.css'), 'body { color: navy; }');
  await fs.writeFile(path.join(assets, 'brand.woff2'), 'wOF2');
  await fs.writeFile(path.join(assets, 'PHOTO.PNG'), 'png');
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  await fs.symlink(assets, path.join(workspace, 'theme'), linkType);
  await fs.symlink(sibling, path.join(workspace, 'other'), linkType);

  const { origin } = await startServer(t, workspace, ['--port', '0']);
  for (const directory of ['assets', 'theme']) {
    const response = await fetch(`${origin}/${directory}/theme.css`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/css/);
    assert.equal(await response.text(), 'body { color: navy; }');
  }
  for (const [file, type] of [['brand.woff2', 'font/woff2'], ['PHOTO.PNG', 'image/png']]) {
    const response = await fetch(`${origin}/assets/${file}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), type);
    await response.arrayBuffer();
  }
  for (const method of ['GET', 'HEAD']) {
    const denied = await fetch(`${origin}/other/empty.css`, { method });
    assert.equal(denied.status, 403);
    assert.equal(await denied.text(), '');
  }
  const head = await fetch(`${origin}/theme/theme.css`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await fetch(`${origin}/missing.css`)).status, 404);
});

test('only the exact reservation endpoint counts as a booking', { timeout: 8000 }, async (t) => {
  const { origin, lines } = await startServer(t, fixture, ['--port=0', '--delay=0']);
  for (const method of ['GET', 'HEAD']) {
    const response = await fetch(origin + '/api/bookings', { method });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'POST');
    await expectLine(lines, `unexpected ${method} /api/bookings`);
  }
  assert.equal((await fetch(origin + '/api/bookings?draft=1', booking)).status, 400);
  await expectLine(lines, 'unexpected POST /api/bookings (unexpected URL)');
  assert.equal((await fetch(origin + '/data/requests.csv')).status, 200);
  const accepted = await fetch(origin + '/api/bookings', booking);
  assert.equal(accepted.status, 201);
  assert.deepEqual(await accepted.json(), { id: 'stub-1' });
  await expectLine(lines, '#1 POST /api/bookings');
  await expectLine(lines, '#1 responded 201');
});

test('tells the browser not to reuse responses from another workspace', { timeout: 8000 }, async (t) => {
  const { origin } = await startServer(t, fixture, ['--port=0', '--delay=0']);
  const requests = [
    [`${origin}/`, undefined, 200],
    [`${origin}/missing.css`, undefined, 404],
    [`${origin}/index.html`, { method: 'PUT' }, 405],
    [`${origin}/api/bookings`, booking, 201],
    [`${origin}/api/bookings`, { ...booking, body: '{' }, 400],
  ];
  for (const [url, init, expected] of requests) {
    const response = await fetch(url, init);
    assert.equal(response.status, expected, url);
    assert.equal(response.headers.get('cache-control'), 'no-store', url);
    await response.arrayBuffer();
  }
});

test('explains how to recover when the port is already in use', { timeout: 8000 }, async (t) => {
  const { origin } = await startServer(t, fixture, ['--port=0']);
  const port = new URL(origin).port;
  const result = spawnSync(process.execPath, [script, fixture, '--port', port], { encoding: 'utf8', timeout: 3000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, new RegExp(`Port ${port} on 127\\.0\\.0\\.1 is already in use.*--port`));
  assert.doesNotMatch(result.stderr, /Unhandled|\n\s+at /);
  assert.doesNotMatch(result.stdout, /serving /);
});

for (const status of [201, 503]) {
  test(`only valid JSON bookings receive the configured ${status} response`, { timeout: 8000 }, async (t) => {
    const options = status === 201
      ? ['--port', '0', '--delay', '0', '--status', String(status)]
      : ['--port=0', '--delay=0', `--status=${status}`];
    const { origin, lines } = await startServer(t, fixture, options);
    const replacement = Buffer.from(JSON.stringify({ ...fields, name: '예시\uFFFD' }));
    const malformed = Buffer.from(replacement);
    malformed[malformed.indexOf('\uFFFD')] = 0xff;
    const cases = [
      ['application/x-www-form-urlencoded', new URLSearchParams(fields).toString(), 415],
      ['application/json', '{', 400],
      ['application/json', malformed, 400],
      ['application/json', '\uFEFF' + JSON.stringify(fields), 400],
      ['application/json', replacement, status],
      ['application/json', 'null', 400],
      ['application/json', JSON.stringify({ ...fields, phone: '' }), 400],
      ['application/json', JSON.stringify({ ...fields, date: 1 }), 400],
      ['application/json', ' '.repeat(65537), 413],
      ['application/json; charset=utf-8', JSON.stringify(fields), status],
    ];
    for (const [index, [type, body, expected]] of cases.entries()) {
      const response = await fetch(`${origin}/api/bookings`, { method: 'POST', headers: { 'Content-Type': type }, body });
      assert.equal(response.status, expected, `${type}, expected ${expected}`);
      const result = await response.json();
      if (expected === 201) assert.equal(result.id, `stub-${index + 1}`);
      else assert.ok(result.error);
      await expectLine(lines, `#${index + 1} POST /api/bookings`);
      await expectLine(lines, `#${index + 1} responded ${expected}`);
    }
  });
}

test('holds a valid booking response for a positive configured delay', { timeout: 8000 }, async (t) => {
  const delay = 125;
  const { origin, lines } = await startServer(t, fixture, ['--port=0', `--delay=${delay}`], timerProbe(delay));
  const response = await fetch(`${origin}/api/bookings`, booking);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: 'stub-1' });
  await expectLine(lines, '#1 POST /api/bookings');
  await expectLine(lines, 'booking delay scheduled');
  await expectLine(lines, 'booking delay elapsed');
  await expectLine(lines, '#1 responded 201');
});

test('counts disconnected bookings during upload and clears a pending response delay', { timeout: 8000 }, async (t) => {
  const delay = 60_001;
  const { origin, lines } = await startServer(t, fixture, ['--port=0', `--delay=${delay}`], timerProbe(delay));
  const url = `${origin}/api/bookings`;
  const uploading = http.request(url, {
    method: booking.method,
    headers: { ...booking.headers, 'Content-Length': Buffer.byteLength(booking.body) },
    agent: false,
  });
  uploading.on('error', () => {});
  t.after(() => { uploading.destroy(); });
  uploading.write(booking.body.slice(0, 1));
  await expectLine(lines, '#1 POST /api/bookings');
  uploading.destroy();
  await expectLine(lines, '#1 disconnected');

  const abort = new AbortController();
  t.after(() => { abort.abort(); });
  const pending = fetch(url, { ...booking, signal: abort.signal }).catch((error) => error);
  await expectLine(lines, '#2 POST /api/bookings');
  await expectLine(lines, 'booking delay scheduled');
  abort.abort();
  assert.equal((await pending).name, 'AbortError');
  await expectLine(lines, 'booking delay cleared');
  await expectLine(lines, '#2 disconnected');

  const response = await fetch(url, { ...booking, body: '{' });
  assert.equal(response.status, 400);
  await expectLine(lines, '#3 POST /api/bookings');
  await expectLine(lines, '#3 responded 400');
});
