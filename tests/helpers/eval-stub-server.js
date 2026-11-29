'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');

const script = path.resolve(__dirname, '../../docs/eval-stub-server.js');

async function startServer(t, workspace, options, nodeOptions = []) {
  const server = spawn(process.execPath, [...nodeOptions, script, workspace, ...options]);
  const output = createInterface({ input: server.stdout });
  let bookingCount = 0;
  output.on('line', (line) => {
    if (/^#\d+ POST \/api\/bookings$/.test(line)) bookingCount++;
  });
  const lines = output[Symbol.asyncIterator]();
  t.after(() => { output.close(); server.kill(); });
  const { value: ready } = await lines.next();
  return {
    origin: ready.match(/http:\/\/127\.0\.0\.1:\d+/)[0], lines,
    get bookingCount() { return bookingCount; },
  };
}

module.exports = { script, startServer };
