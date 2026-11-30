'use strict';

const assert = require('node:assert/strict');

// Form lines before ordering their glyphs. A pairwise "same line" sort is
// ambiguous when punctuation and taller letters have different ink bounds.
function readingLines(glyphs) {
  const lines = [];
  for (const glyph of [...glyphs].sort((a, b) => a.pageIndex - b.pageIndex || a.top - b.top)) {
    let line = lines.at(-1);
    if (!line || line.pageIndex !== glyph.pageIndex || glyph.top > line.bottom + 1) {
      line = { pageIndex: glyph.pageIndex, top: glyph.top, bottom: glyph.bottom, glyphs: [] };
      lines.push(line);
    }
    line.bottom = Math.max(line.bottom, glyph.bottom);
    line.glyphs.push(glyph);
  }
  return lines.map(({ glyphs, ...bounds }) => {
    glyphs.sort((a, b) => a.left - b.left);
    return { ...bounds, text: glyphs.map(g => g.value).join('') };
  });
}

function paintedCell(cell, ink, medium) {
  assert.ok(cell.glyphs.length && cell.glyphs.every(({ id }) => ink.has(id)),
    `missing or unreadable ${medium} text "${cell.text}"`);
  const glyphs = cell.glyphs.map(({ id, value }) => ({ ...ink.get(id), value }));
  const { pageIndex } = glyphs[0];
  assert.ok(glyphs.every(glyph => glyph.pageIndex === pageIndex), `split cell "${cell.text}"`);
  const left = Math.min(...glyphs.map(g => g.left));
  const right = Math.max(...glyphs.map(g => g.right));
  const top = Math.min(...glyphs.map(g => g.top));
  const bottom = Math.max(...glyphs.map(g => g.bottom));
  const lines = readingLines(glyphs);
  const { index, text, textCenter, textMiddle } = cell;
  const box = { index, text, textCenter, textMiddle, left: cell.left, right: cell.right, top: cell.top, bottom: cell.bottom };
  return { box, lines, wordGap: cell.wordGap, text: lines.map(line => line.text).join(''),
    pageIndex, left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2 };
}

function assertSameTable(before, after, when = 'during scroll') {
  assert.equal(after.selection, before.selection, `report selection changed ${when}`);
  assert.deepEqual(after.viewport, before.viewport, `report viewport changed ${when}`);
  assert.equal(after.rows.length, before.rows.length, `visible report row count changed ${when}`);
  assert.ok(after.caption, `report table caption changed ${when}`);
  for (const [r, row] of [[before.caption], ...before.rows].entries()) {
    const current = r === 0 ? [after.caption] : after.rows[r - 1];
    assert.equal(current.length, row.length, `column count changed ${when} in row ${r}`);
    for (const [c, cell] of row.entries()) {
      const next = current[c];
      const label = `report changed ${when} at row ${r}, column ${c + 1} ("${cell.text}" → "${next.text}")`;
      assert.equal(next.index, cell.index, label);
      assert.equal(next.text, cell.text, label);
      assert.deepEqual(next.glyphs.map(g => g.value), cell.glyphs.map(g => g.value), label);
      assert.deepEqual(next.layout, cell.layout, label);
    }
  }
}

module.exports = { readingLines, paintedCell, assertSameTable };
