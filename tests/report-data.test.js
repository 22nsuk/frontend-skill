'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseVisits } = require('./helpers/fixture-csv');
const { readingLines, assertSameTable } = require('./helpers/report-observation');
const { assertReportData } = require('./helpers/report-table');

const header = '연도,월,분관,방문 건수,비고';
const csv = header + '\r\n2025,4,마루,"1200","문구, ""인용""\r\n다음 줄"\r\n';
const visits = parseVisits(csv);

test('visit CSV preserves quoted fields and rejects malformed source records', () => {
  assert.deepEqual(visits, [{ year: '2025', month: '4월', branch: '마루', count: '1200', note: '문구, "인용"\r\n다음 줄' }]);
  for (const [invalid, reason] of [
    [header.replace('비고', '분관') + '\n2025,4,마루,1200,', /CSV header/],
    [header + '\n2025,4,마루,1200', { code: 'CSV_RECORD_INCONSISTENT_FIELDS_LENGTH' }],
    [header + '\n2025,4,마루,1200,,extra', { code: 'CSV_RECORD_INCONSISTENT_FIELDS_LENGTH' }],
    [header + '\n2025,4,마루,"1200,', { code: 'CSV_QUOTE_NOT_CLOSED' }],
    [csv + '2025,04,마루,999,', /duplicate CSV visit/],
  ]) assert.throws(() => parseVisits(invalid), reason);
  assert.equal(parseVisits(csv + '2026,4,마루,100,\r\n2025,4,솔빛,900,').length, 3);
});

test('scroll observations can change offsets and glyph IDs but must describe the same cells', () => {
  const cell = { index: 2, text: '600', layout: { box: [0, 70, 20, 40] },
    glyphs: [...'600'].map((value, id) => ({ value, id })) };
  const initial = { viewport: [360, 800], selection: '솔빛', caption: cell, rows: [[cell]] };
  const next = structuredClone(initial);
  next.rows[0][0] = { ...next.rows[0][0], left: -20, glyphs: cell.glyphs.map(g => ({ ...g, id: g.id + 10 })) };
  assertSameTable(initial, next);
  next.rows[0][0].text = '999';
  assert.throws(() => assertSameTable(initial, next), /600.*999/);
  assert.throws(() => assertSameTable(initial, { ...initial, selection: '마루' }), /selection/);
});

test('CSV judgement uses painted lines, the selected branch and the displayed row and column', () => {
  function cell(text, x, y) {
    const box = { left: x - 15, right: x + 15, top: y - 6, bottom: y + 6, textCenter: x, textMiddle: y, text };
    return { box, x, y, left: x - 4, right: x + 4, top: y - 3, bottom: y + 3, pageIndex: 0,
      lines: [{ text }], text, accessible: true };
  }
  const april = cell('1,200', 50, 25);
  const observation = { medium: 'screen', selection: '마루', viewport: [360, 800],
    caption: { text: '분관별방문건수(건)' }, rows: [[cell('분관', 15, 10), cell('4월', 50, 10)], [cell('마루', 15, 25), april]] };
  const check = () => assertReportData(observation, visits, '마루');
  check();
  april.text = '1200';
  check();
  const digit = (value, left, top) => ({ value, left, top, bottom: top + 6, pageIndex: 0 });
  april.lines = readingLines([digit('0', 15, 20), digit('2', 15, 10), digit('1', 8, 10), digit('0', 8, 20)]);
  assert.deepEqual(april.lines.map(l => l.text), ['12', '00']);
  assert.throws(check, /split across lines/);
});
