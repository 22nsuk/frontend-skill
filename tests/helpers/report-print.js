'use strict';

const assert = require('node:assert/strict');

const note = /10일간\s*휴관|분관별\s*월간\s*집계표/;

// Observe the screen as it is, or the print layout after the report's own
// beforeprint handlers. Controls hide text in place for one capture.
function prepareReport({ print, phrases, mask, notePattern }) {
  const observed = {};
  const undo = [];
  const restore = () => { for (const action of undo.splice(0).reverse()) action(); };
  function prepare() {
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
    const rows = [...document.querySelectorAll('table tr')].filter(visible)
      .map(row => [...row.cells].filter(visible).map(cell => {
        const value = cell.innerText.trim();
        const glyphs = letters.filter(letter => cell.contains(letter.node));
        requirements.push({ label: value, occurrences: [glyphs] });
        const range = document.createRange();
        range.selectNodeContents(cell);
        const { left, right } = cell.getBoundingClientRect();
        const rect = range.getBoundingClientRect();
        return { text: value, glyphs, left, right, textCenter: (rect.left + rect.right) / 2 };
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
    observed.rows = rows.map(row => row.map(({ glyphs, ...cell }) => ({
      ...cell, glyphs: glyphs.map(({ id, value }) => ({ id, value })),
    })));
    if (mask === undefined) return;

    const notes = new RegExp(notePattern, 'g');
    const hidden = mask === 'notes'
      ? [...text.matchAll(notes)].flatMap(match => inText(match.index, match.index + match[0].length))
      : glyphs.filter(glyph => mask === 'all' || (typeof mask === 'number' && (glyph.id & mask) !== 0));
    // Highlight ranges leave text nodes, shaping and table geometry intact.
    // Splitting text nodes here can shift unrelated ink between captures.
    if (hidden.length) {
      const ranges = hidden.map(({ node, start, value }) => {
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + value.length);
        return range;
      });
      const style = document.createElement('style');
      style.textContent = '::highlight(report-mask) { color: transparent; -webkit-text-fill-color: transparent; text-shadow: none; }';
      document.head.append(style);
      CSS.highlights.set('report-mask', new Highlight(...ranges));
      undo.push(() => { CSS.highlights.delete('report-mask'); style.remove(); });
    }
    if (mask === 'notes' || mask === 'cell-content') {
      const style = document.createElement('style');
      for (const pseudo of ['before', 'after']) {
        const attr = `data-fixture-mask-${pseudo}`;
        let hosts = ':is(th, td, th *, td *)';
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
  }
  if (print) {
    window.addEventListener('beforeprint', prepare, { once: true });
    window.addEventListener('afterprint', restore, { once: true });
  } else prepare();
  return { observed, restore };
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

async function locateReadableGlyphs(original, metrics, control) {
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
  const readable = new Map();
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
      if (coversGlyph(columns[i], w) && coversGlyph(rows[i], h)) {
        readable.set(i + 1, { pageIndex, left: Math.min(...columns[i]), right: Math.max(...columns[i]),
          top: Math.min(...rows[i]), bottom: Math.max(...rows[i]) });
      }
    });
  });
  return readable;
}

function assertReportTable([headers, values], ink, branch, expectedVisits, medium) {
  const label = `${branch} ${medium}`;
  function locate(cell) {
    const glyphs = cell.glyphs.map(({ id, value }) => ({ ...ink.get(id), value }));
    const { pageIndex } = glyphs[0];
    assert.ok(glyphs.every(glyph => glyph.pageIndex === pageIndex), `${label}: split cell "${cell.text}"`);
    const left = Math.min(...glyphs.map(glyph => glyph.left));
    const right = Math.max(...glyphs.map(glyph => glyph.right));
    const text = glyphs.sort((a, b) => a.left - b.left).map(glyph => glyph.value).join('');
    return { ...cell, text, pageIndex, inkLeft: left, inkRight: right, x: (left + right) / 2,
      top: Math.min(...glyphs.map(glyph => glyph.top)), bottom: Math.max(...glyphs.map(glyph => glyph.bottom)) };
  }
  const columns = headers.map(locate).sort((a, b) => a.x - b.x);
  const numbers = values.map(locate);
  // Chromium can shrink the table to fit A4. Two painted header positions
  // give the scale from CSS widths to pixels on the actual output.
  const first = columns[0];
  const last = columns.at(-1);
  const scale = (last.x - first.x) / (last.textCenter - first.textCenter);
  const pairs = columns.map(column => {
    const left = column.x + (column.left - column.textCenter) * scale;
    const right = column.x + (column.right - column.textCenter) * scale;
    const below = numbers.filter(cell => cell.pageIndex === column.pageIndex && cell.top > column.bottom
      && cell.inkLeft >= Math.floor(left) && cell.inkRight <= Math.ceil(right));
    assert.equal(below.length, 1, `${label}: expected one value under "${column.text}"`);
    return [column.text, below[0].text.replace(/,/g, '')];
  });
  assert.deepEqual(pairs.sort(), [['분관', branch], ...expectedVisits].sort(), `${label}: monthly visits from CSV`);
}

// Decode Chromium's screenshot with the browser's own PNG decoder.
async function screenPixels(page) {
  const png = await page.screenshot({ fullPage: true, scale: 'css', animations: 'disabled' });
  const { width, rgba } = await page.evaluate(async encoded => {
    const image = await createImageBitmap(new Blob([Uint8Array.fromBase64(encoded)], { type: 'image/png' }));
    const { width, height } = image;
    const ctx = new OffscreenCanvas(width, height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    const { data } = ctx.getImageData(0, 0, width, height);
    return { width, rgba: new Uint8Array(data.buffer).toBase64() };
  }, png.toString('base64'));
  return [{ width, pixels: Buffer.from(rgba, 'base64') }];
}

async function assertReportOutput(page, { branch, sourceUrl, expectedVisits, phrases = [] }, medium) {
  const printing = medium === 'PDF';
  async function print(inspect) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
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
    const handle = await page.evaluateHandle(prepareReport, { print: printing, phrases, mask, notePattern: note.source });
    try {
      const pages = printing ? await print(mask === undefined) : await screenPixels(page);
      return { pages, state: await handle.evaluate(handle => handle.observed) };
    } finally {
      await handle.evaluate(handle => handle.restore());
      await handle.dispose();
    }
  }

  const { pages: original, state } = await capture();
  assert.equal(state.rows.length, 2, `${branch} ${medium}: expected one header and one data row`);
  for (const row of state.rows) assert.equal(row.length, expectedVisits.length + 1, `${branch} ${medium}: monthly cells`);
  async function control(mask) {
    const result = await capture(mask);
    assert.deepEqual(result.state, state, `${branch} ${medium}: report content changed between captures`);
    assert.equal(result.pages.length, original.length, `${branch} ${medium}: page count changed`);
    return result.pages;
  }

  async function assertNoPaint(mask, message) {
    const hidden = await control(mask);
    original.forEach(({ pixels }, i) => assert.ok(pixels.equals(hidden[i].pixels), `${branch} ${medium}: ${message} ${i + 1}`));
  }
  if (printing) await assertNoPaint('notes', 'note painted on PDF page');
  await assertNoPaint('cell-content', 'generated text changes monthly value on page');

  const readable = await locateReadableGlyphs(original, state.metrics, control);
  for (const { label, occurrences } of state.requirements) {
    assert.ok(occurrences.some(ids => ids.length && ids.every(id => readable.has(id))),
      `${branch}: missing or unreadable ${medium} text "${label}"`);
  }
  assertReportTable(state.rows, readable, branch, expectedVisits, medium);
}

module.exports = { assertReportOutput };
