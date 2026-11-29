'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');

const script = path.resolve(__dirname, '../../docs/eval-stub-server.js');

async function startServer(t, workspace, options, nodeOptions = []) {
  const server = spawn(process.execPath, [...nodeOptions, script, workspace, ...options]);
  const output = createInterface({ input: server.stdout });
  const lines = output[Symbol.asyncIterator]();
  t.after(() => { output.close(); server.kill(); });
  const { value: ready } = await lines.next();
  return { origin: ready.match(/http:\/\/127\.0\.0\.1:\d+/)[0], lines };
}

module.exports = { script, startServer };
