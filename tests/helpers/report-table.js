'use strict';

const assert = require('node:assert/strict');

// Geometry and text have already been observed. This module has no browser or PDF dependencies.
function readVisitCells(columns, body, label) {
  // Two painted headers establish the CSS-to-output scale even when Chromium
  // shrinks an A4 page. Project the header boxes onto the output so left- and
  // right-aligned numbers in the same column are both valid.
  const first = columns[0];
  const last = columns.at(-1);
  const scale = (last.x - first.x) / (last.box.textCenter - first.box.textCenter);
  const cells = body.flat();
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

function assertReportData({ medium, selection, viewport, caption, rows, blocks, printNotes }, visits, branch = '') {
  const label = `${branch || '전체 분관'} ${medium} (${viewport.join('×')})`;
  assert.equal(selection, branch || '전체 분관', `${label}: selected branch`);
  const expectedVisits = branch ? visits.filter(visit => visit.branch === branch) : visits;
  const branches = new Set(expectedVisits.map(visit => visit.branch));
  const months = new Set(expectedVisits.map(visit => visit.month));
  assert.ok(branches.size, `${label}: no CSV records`);
  assert.equal(rows.length, branches.size + 1, `${label}: visible report row count`);
  for (const row of rows) assert.equal(row.length, months.size + 1, `${label}: monthly cells`);
  assert.equal(caption.text, '분관별방문건수(건)', `${label}: report table caption and unit`);
  const [header, ...body] = rows;
  const columns = [...header].sort((a, b) => a.x - b.x);
  if (medium === 'PDF') {
    assert.ok(!printNotes.sourceLink, `${label}: printed link to visits.csv`);
    assert.ok(!printNotes.text, `${label}: printed closure or source text`);
    assert.ok(!printNotes.painted, `${label}: note painted on PDF page`);
    const passages = blocks.flatMap(lines => [...Map.groupBy(lines, line => line.pageIndex).values()]
      .map(pageLines => pageLines.map(line => line.text).join('')));
    for (const phrase of ['2025년 2분기', '한 사람이 여러 번 방문하면 방문할 때마다 한 건으로 셉니다.']) {
      assert.ok(passages.some(text => text.includes(phrase.replace(/\s+/g, ''))),
        `${label}: missing or unreadable PDF text "${phrase}"`);
    }
  } else {
    for (const column of columns) {
      assert.ok(column.accessible, `${label}: accessible column header "${column.text}"`);
    }
  }
  // Generate the permitted spellings from the CSV. Never repair punctuation
  // in the observed text: "12,00" must stay distinguishable from "1,200".
  const counts = new Map();
  for (const { count } of expectedVisits) {
    counts.set(count, count);
    counts.set(BigInt(count).toLocaleString('en-US'), count);
  }
  const actual = readVisitCells(columns, body, label).map(({ branch, month, value }) => {
    assert.equal(value.lines.length, 1, `${label}: visit count split across lines for ${branch} ${month}`);
    assert.ok(!value.wordGap && !/[0-9,]\p{Zs}+[0-9,]/u.test(value.box.text),
      `${label}: space within visit count for ${branch} ${month}`);
    assert.ok(counts.has(value.text), `${label}: monthly visits from CSV: invalid visit count "${value.text}" for ${branch} ${month}`);
    return [branch, month, counts.get(value.text)];
  });
  const expected = expectedVisits.map(({ branch, month, count }) => [branch, month, count]);
  assert.deepEqual(actual.sort(), expected.sort(), `${label}: monthly visits from CSV`);
}

module.exports = { assertReportData };
