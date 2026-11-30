'use strict';

const assert = require('node:assert/strict');

const note = /10일간\s*휴관|분관별\s*월간\s*집계표/;

// Observe the report after its own beforeprint handlers. Controls hide text
// in place and restore the original nodes after printing.
function preparePrint({ phrases, mask, notePattern }) {
  const observed = {};
  window.addEventListener('beforeprint', () => {
    const letters = [];
    let text = '';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('script, style')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!range.getClientRects().length || getComputedStyle(node.parentElement).visibility !== 'visible') continue;
      for (const match of node.data.matchAll(/\S/gu)) {
        letters.push({ node, start: match.index, value: match[0], offset: text.length });
        text += match[0];
      }
    }
    const inText = (start, end) => letters.filter(letter => letter.offset >= start && letter.offset < end);
    const requirements = [];
    const visible = element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    observed.rows = [...document.querySelectorAll('table tr')].filter(visible)
      .map(row => [...row.cells].filter(visible).map(cell => {
        const value = cell.innerText.trim();
        requirements.push({ label: value, occurrences: [letters.filter(letter => cell.contains(letter.node))] });
        return value;
      }));
    for (const phrase of phrases) {
      const compact = phrase.replace(/\s+/g, '');
      const occurrences = [];
      for (let i = text.indexOf(compact); i >= 0; i = text.indexOf(compact, i + compact.length)) {
        occurrences.push(inText(i, i + compact.length));
      }
      requirements.push({ label: phrase, occurrences });
    }
    const required = new Set(requirements.flatMap(({ occurrences }) => occurrences.flat()));
    const glyphs = letters.filter(letter => required.has(letter));
    const context = document.createElement('canvas').getContext('2d');
    observed.metrics = glyphs.map((glyph, i) => {
      glyph.id = i + 1;
      const style = getComputedStyle(glyph.node.parentElement);
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const box = context.measureText(glyph.value);
      return [box.actualBoundingBoxLeft + box.actualBoundingBoxRight, box.actualBoundingBoxAscent + box.actualBoundingBoxDescent];
    });
    observed.requirements = requirements.map(({ label, occurrences }) => ({
      label, occurrences: occurrences.map(group => group.map(glyph => glyph.id)),
    }));
    if (mask === undefined) return;

    const undo = [];
    const notes = new RegExp(notePattern, 'g');
    const hidden = mask === 'notes'
      ? [...text.matchAll(notes)].flatMap(match => inText(match.index, match.index + match[0].length))
      : glyphs.filter(glyph => mask === 'all' || (typeof mask === 'number' && (glyph.id & mask) !== 0));
    // Split from the end so earlier offsets in the same text node stay valid.
    for (const { node, start, value } of hidden.reverse()) {
      const tail = node.splitText(start + value.length);
      const selected = node.splitText(start);
      const span = document.createElement('span');
      span.style.cssText = 'display:contents!important;visibility:hidden!important';
      selected.replaceWith(span);
      span.append(selected);
      undo.push(() => {
        node.appendData(selected.data + tail.data);
        span.remove();
        tail.remove();
      });
    }
    if (mask === 'notes' || mask === 'cell-content') {
      const style = document.createElement('style');
      for (const pseudo of ['before', 'after']) {
        const attr = `data-fixture-mask-${pseudo}`;
        let hosts = ':is(tbody td, tbody td *)';
        if (mask === 'notes') {
          for (const host of document.querySelectorAll('body, body *')) {
            if (!getComputedStyle(host, '::' + pseudo).content.match(notes)) continue;
            host.setAttribute(attr, '');
            undo.push(() => host.removeAttribute(attr));
          }
          hosts = `[${attr}]`;
        }
        style.textContent += `${hosts}::${pseudo} {
          -webkit-text-fill-color: transparent !important;
          -webkit-text-stroke-width: 0 !important;
          text-shadow: none !important;
        }`;
      }
      document.head.append(style);
      undo.push(() => style.remove());
    }
    window.addEventListener('afterprint', () => {
      for (const restore of undo.reverse()) restore();
    }, { once: true });
  }, { once: true });
  return observed;
}

async function pagePixels(page, canvasFactory) {
  const viewport = page.getViewport({ scale: 96 / 72 });
  const target = canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    await page.render({ canvas: target.canvas, viewport }).promise;
    const { width, height } = target.canvas;
    return { width, pixels: Buffer.from(target.context.getImageData(0, 0, width, height).data.buffer) };
  } finally {
    canvasFactory.destroy(target);
  }
}

// Compare the ink left by each required glyph with the same print without
// it. Vector text and rasterized text use exactly the same contrast check.
const linear = Array.from({ length: 256 }, (_, byte) => {
  const s = byte / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
});
function luminance(pixels, i) {
  return 0.2126 * linear[pixels[i]] + 0.7152 * linear[pixels[i + 1]] + 0.0722 * linear[pixels[i + 2]];
}

function contrastingPixels(original, masked) {
  const ink = [];
  for (let i = 0; i < original.length; i += 4) {
    if (original[i] === masked[i] && original[i + 1] === masked[i + 1] && original[i + 2] === masked[i + 2]) continue;
    const fg = luminance(original, i) + 0.05;
    const bg = luminance(masked, i) + 0.05;
    if (Math.max(fg, bg) >= 2 * Math.min(fg, bg)) ink.push({ offset: i, id: 0 });
  }
  return ink;
}

async function readableGlyphs(original, metrics, control) {
  // In control 1 hide glyphs 1,3,5,...; in control 2 hide 2,3,6,7,...
  // The controls in which a pixel disappears identify the glyph that painted
  // it. For example, 63 glyphs need just six identification prints.
  const blank = await control('all');
  const ink = original.map(({ pixels }, i) => contrastingPixels(pixels, blank[i].pixels));
  for (let bit = 1; bit <= metrics.length; bit *= 2) {
    const hidden = await control(bit);
    ink.forEach((points, pageIndex) => {
      for (const point of points) {
        if (hidden[pageIndex].pixels.readUInt32LE(point.offset) === blank[pageIndex].pixels.readUInt32LE(point.offset)) {
          point.id += bit;
        }
      }
    });
  }
  const coversGlyph = (positions, size) => positions.size >= Math.max(1, Math.floor(0.6 * size));
  const readable = new Set();
  ink.forEach((points, pageIndex) => {
    const columns = metrics.map(() => new Set());
    const rows = metrics.map(() => new Set());
    const { width } = original[pageIndex];
    for (const { id, offset } of points) {
      if (id < 1 || id > rows.length) continue;
      const pixel = offset / 4;
      columns[id - 1].add(pixel % width);
      rows[id - 1].add(Math.floor(pixel / width));
    }
    metrics.forEach(([w, h], i) => {
      // Allow A4 shrink-to-fit and antialiasing at 96 dpi while requiring
      // contrasting strokes across both dimensions of each expected glyph.
      if (coversGlyph(columns[i], w) && coversGlyph(rows[i], h)) readable.add(i + 1);
    });
  });
  return readable;
}

function assertReportTable(rows, branch, expectedVisits, medium) {
  const label = `${branch} ${medium}`;
  assert.equal(rows.length, 2, `${label}: expected one header and one data row`);
  const [[branchHeader, ...months], [rowBranch, ...counts]] = rows;
  assert.equal(branchHeader, '분관', label);
  assert.equal(rowBranch, branch, label);
  assert.equal(counts.length, months.length, `${label}: monthly cells`);
  const visits = months.map((month, i) => [month, counts[i].replace(/,/g, '')]).sort();
  assert.deepEqual(visits, expectedVisits, `${label}: monthly visits from CSV`);
}

async function assertReportPrint(page, { branch, sourceUrl, expectedVisits, phrases }) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  async function print(inspect) {
    const bytes = await page.pdf({ format: 'A4' });
    const task = getDocument({ data: new Uint8Array(bytes) });
    try {
      const pdf = await task.promise;
      const pages = [];
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const sheet = await pdf.getPage(i);
        if (inspect) {
          const { items } = await sheet.getTextContent();
          text += items.map(item => item.str).join('');
          for (const link of await sheet.getAnnotations()) {
            if (link.subtype !== 'Link' || !link.unsafeUrl) continue;
            const target = new URL(link.unsafeUrl, page.url());
            assert.ok(target.origin !== sourceUrl.origin || target.pathname !== sourceUrl.pathname,
              `${branch}: printed link to visits.csv`);
          }
        }
        pages.push(await pagePixels(sheet, pdf.canvasFactory));
      }
      if (inspect) {
        assert.doesNotMatch(text.normalize('NFC').replace(/\s+/g, ''), note, `${branch}: printed closure or source text`);
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }

  async function capture(mask) {
    const handle = await page.evaluateHandle(preparePrint, { phrases, mask, notePattern: note.source });
    try {
      const pages = await print(mask === undefined);
      return { pages, state: await handle.jsonValue() };
    } finally {
      await handle.dispose();
    }
  }

  const { pages: original, state } = await capture();
  assertReportTable(state.rows, branch, expectedVisits, 'PDF');
  async function control(mask) {
    const result = await capture(mask);
    assert.deepEqual(result.state, state, `${branch}: print content changed between captures`);
    assert.equal(result.pages.length, original.length, `${branch}: print page count changed`);
    return result.pages;
  }

  for (const [mask, message] of [['notes', 'note painted on PDF page'],
    ['cell-content', 'generated text changes printed monthly value on PDF page']]) {
    const hidden = await control(mask);
    original.forEach(({ pixels }, i) => assert.ok(pixels.equals(hidden[i].pixels), `${branch}: ${message} ${i + 1}`));
  }

  const readable = await readableGlyphs(original, state.metrics, control);
  for (const { label, occurrences } of state.requirements) {
    assert.ok(occurrences.some(ids => ids.length && ids.every(id => readable.has(id))),
      `${branch}: missing or unreadable printed text "${label}"`);
  }
}

module.exports = { assertReportPrint, assertReportTable };
