'use strict';

const assert = require('node:assert/strict');

// Interpret the same painted table for a screenshot or a PDF. DOM row order
// alone cannot associate values with headers when CSS moves a cell.
function paintedCell(cell, ink) {
  const glyphs = cell.glyphs.map(({ id, value }) => ({ ...ink.get(id), value }));
  const { pageIndex } = glyphs[0];
  assert.ok(glyphs.every(glyph => glyph.pageIndex === pageIndex), `split cell "${cell.text}"`);
  const left = Math.min(...glyphs.map(g => g.left));
  const right = Math.max(...glyphs.map(g => g.right));
  const top = Math.min(...glyphs.map(g => g.top));
  const bottom = Math.max(...glyphs.map(g => g.bottom));
  glyphs.sort((a, b) => {
    if (a.bottom < b.top) return -1;
    if (b.bottom < a.top) return 1;
    return a.left - b.left;
  });
  return {
    box: cell, pageIndex, text: glyphs.map(g => g.value).join(''),
    left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2,
  };
}

function readVisitCells(columns, body, ink, label) {
  // Two painted headers establish the CSS-to-output scale even when Chromium
  // shrinks an A4 page. Project the header boxes onto the output so left- and
  // right-aligned numbers in the same column are both valid.
  const first = columns[0];
  const last = columns.at(-1);
  const scale = (last.x - first.x) / (last.box.textCenter - first.box.textCenter);
  const cells = body.flat().map(cell => paintedCell(cell, ink));
  const byColumn = new Map();
  for (const column of columns) {
    const left = column.x + (column.box.left - column.box.textCenter) * scale;
    const right = column.x + (column.box.right - column.box.textCenter) * scale;
    const values = cells.filter(cell => cell.pageIndex === column.pageIndex && cell.top > column.bottom
      && cell.left >= Math.floor(left) && cell.right <= Math.ceil(right));
    assert.equal(values.length, body.length, `${label}: values under "${column.text}"`);
    assert.ok(!byColumn.has(column.text), `${label}: duplicate column "${column.text}"`);
    byColumn.set(column.text, values);
  }
  const branches = byColumn.get('분관');
  assert.ok(branches, `${label}: missing branch column`);
  byColumn.delete('분관');

  const actual = [];
  for (const branch of branches) {
    const top = branch.y + (branch.box.top - branch.box.textMiddle) * scale;
    const bottom = branch.y + (branch.box.bottom - branch.box.textMiddle) * scale;
    for (const [month, values] of byColumn) {
      const inRow = values.filter(cell => cell.pageIndex === branch.pageIndex
        && cell.top >= Math.floor(top) && cell.bottom <= Math.ceil(bottom));
      assert.equal(inRow.length, 1, `${label}: value for ${branch.text} ${month}`);
      actual.push({ branch: branch.text, month, value: inRow[0] });
    }
  }
  return actual;
}

function assertReportTable({ caption, rows: [header, ...body] }, ink, expectedVisits, label) {
  assert.equal(paintedCell(caption, ink).text, '분관별방문건수(건)', `${label}: report table caption and unit`);
  const columns = header.map(cell => paintedCell(cell, ink)).sort((a, b) => a.x - b.x);
  // Generate the permitted spellings from the CSV. Never repair punctuation
  // in the observed text: "12,00" must stay distinguishable from "1,200".
  const counts = new Map();
  for (const { count } of expectedVisits) {
    counts.set(count, count);
    counts.set(BigInt(count).toLocaleString('en-US'), count);
  }
  const actual = readVisitCells(columns, body, ink, label).map(({ branch, month, value }) => {
    assert.doesNotMatch(value.box.text, /[0-9,]\p{Zs}+[0-9,]/u, `${label}: space within visit count for ${branch} ${month}`);
    assert.ok(counts.has(value.text), `${label}: monthly visits from CSV: invalid visit count "${value.text}" for ${branch} ${month}`);
    return [branch, month, counts.get(value.text)];
  });
  const expected = expectedVisits.map(({ branch, month, count }) => [branch, month, count]);
  assert.deepEqual(actual.sort(), expected.sort(), `${label}: monthly visits from CSV`);
  return columns.map(({ box, text }) => ({ index: box.index, text }));
}

module.exports = { assertReportTable };
