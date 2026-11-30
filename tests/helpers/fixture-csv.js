'use strict';

const assert = require('node:assert/strict');
const { parse } = require('csv-parse/sync');

function parseFixtureCsv(source, header) {
  const [actual, ...records] = parse(source, { bom: true });
  assert.deepEqual(actual, header, 'unexpected fixture CSV header');
  return records.map(fields => Object.fromEntries(header.map((name, i) => [name, fields[i]])));
}

function parseVisits(source) {
  const rows = parseFixtureCsv(source, ['연도', '월', '분관', '방문 건수', '비고']);
  const seen = new Set();
  return rows.map(row => {
    const { '연도': year, '분관': branch, '월': month, '방문 건수': count, '비고': note } = row;
    assert.match(year, /^\d{4}$/, 'invalid CSV year');
    assert.match(month, /^(?:0?[1-9]|1[0-2])$/, 'invalid CSV month');
    assert.ok(branch.trim(), 'missing CSV branch');
    const key = JSON.stringify([year, branch, Number(month)]);
    assert.ok(!seen.has(key), `duplicate CSV visit: ${key}`);
    seen.add(key);
    assert.match(count, /^(0|[1-9]\d*)$/, `invalid CSV visit count: ${key}`);
    return { year, month: Number(month) + '월', branch, count, note };
  });
}

module.exports = { parseFixtureCsv, parseVisits };
