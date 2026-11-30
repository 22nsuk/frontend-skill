'use strict';

const assert = require('node:assert/strict');

const note = /10일간\s*휴관|분관별\s*월간\s*집계표/;

// Called in Chromium with either a table cell or a text range.
function scrollForReader(target, alignment) {
  const range = document.createRange();
  const element = target instanceof Element ? target : target.node.parentElement;
  if (target instanceof Element) range.selectNodeContents(target);
  else {
    range.setStart(target.node, target.start);
    range.setEnd(target.node, target.end);
  }
  // scrollIntoView also scrolls overflow:hidden. Move only the axes
  // a reader can scroll, from the innermost panel to the document.
  for (let box = element; box; box = box.parentElement) {
    const root = box === document.scrollingElement;
    let style = getComputedStyle(box);
    if (root && style.overflow === 'visible') {
      // In an uncontained HTML document the body's overflow applies to the viewport.
      const body = getComputedStyle(document.body);
      const uncontained = (elementStyle) => elementStyle.contain === 'none'
        && elementStyle.contentVisibility === 'visible' && !elementStyle.containerType.includes('size');
      if (uncontained(style) && uncontained(body) && body.display !== 'none') style = body;
    }
    const canScroll = (overflow) => /^(auto|scroll|overlay)$/.test(overflow) || (root && overflow === 'visible');
    const bounds = box.getBoundingClientRect();
    const left = root ? 0 : bounds.left + box.clientLeft;
    const top = root ? 0 : bounds.top + box.clientTop;
    const rect = range.getBoundingClientRect();
    const delta = (start, size, edge, available) => alignment === 'center'
      ? start - edge + (size - available) / 2
      : Math.min(0, start - edge) + Math.max(0, start + size - edge - available);
    box.scrollBy({
      left: canScroll(style.overflowX) ? delta(rect.left, rect.width, left, box.clientWidth) : 0,
      top: canScroll(style.overflowY) ? delta(rect.top, rect.height, top, box.clientHeight) : 0,
      behavior: 'instant',
    });
  }
}

// Observe the screen as it is, or the print layout after the report's own
// beforeprint handlers. Controls hide text in place for one capture.
function prepareReport({ print, phrases, mask, notePattern }) {
  const observed = {};
  const undo = [];
  const restore = () => { for (const action of undo.splice(0).reverse()) action(); };
  function prepare() {
    // Keep DOM glyphs and generated strings in reading order. The source
    // of each match tells the control exactly which ink to hide.
    const parts = [];
    function pseudo(host, side) {
      if (mask !== 'notes') return;
      const style = getComputedStyle(host, '::' + side);
      if (['none', 'normal'].includes(style.content) || style.display === 'none'
        || style.visibility !== 'visible' || Number(style.opacity) === 0) return;
      // The rendered portion precedes optional CSS alternative text. Quoted
      // strings can follow other items such as open-quote or an image.
      let depth = 0;
      for (const [token, literal] of style.content.matchAll(/"((?:[^"\\]|\\.)*)"|[()/]|[^\s"()/]+/gu)) {
        if (token === '(') depth++;
        else if (token === ')') depth--;
        else if (depth === 0) {
          if (token === '/') break;
          parts.push({ value: (literal ?? '\uFFFC').replace(/\s+/g, ''), host, side });
        }
      }
    }
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const range = document.createRange();
        range.selectNodeContents(node);
        if (!range.getClientRects().length || getComputedStyle(node.parentElement).visibility !== 'visible') return;
        for (const match of node.data.matchAll(/\S/gu)) {
          parts.push({ node, start: match.index, value: match[0] });
        }
      } else if (node instanceof Element && !node.matches('script, style')) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.opacity === '0') return;
        pseudo(node, 'before');
        for (const child of node.childNodes) visit(child);
        pseudo(node, 'after');
      }
    }
    visit(document.body);
    function matches(sources, pattern) {
      let text = '';
      const starts = sources.map(source => {
        const start = text.length;
        text += source.value;
        return start;
      });
      return [...text.matchAll(pattern)].map(({ index, 0: value }) =>
        sources.filter((source, i) => starts[i] < index + value.length && starts[i] + source.value.length > index));
    }
    const letters = parts.filter(part => part.node);
    const requirements = [];
    const visible = element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const cells = [...document.querySelectorAll('table th, table td')];
    const rows = [...document.querySelectorAll('table tr')].filter(visible)
      .map(row => [...row.cells].filter(visible).map(cell => {
        const value = cell.innerText.trim();
        const glyphs = letters.filter(letter => cell.contains(letter.node));
        requirements.push({ label: value, occurrences: [glyphs] });
        const { left, right, top } = cell.getBoundingClientRect();
        // A range over the cell includes block wrappers. Only the text runs
        // correspond to the ink used to align the printed page with CSS.
        const range = document.createRange();
        const bounds = glyphs.map(({ node, start, value }) => {
          range.setStart(node, start);
          range.setEnd(node, start + value.length);
          return range.getBoundingClientRect();
        });
        const textCenter = (Math.min(...bounds.map(r => r.left)) + Math.max(...bounds.map(r => r.right))) / 2;
        return { text: value, glyphs, index: cells.indexOf(cell), left, right, top, textCenter };
      }));
    for (const phrase of phrases) {
      const compact = phrase.replace(/\s+/g, '');
      requirements.push({ label: phrase, occurrences: matches(letters, new RegExp(RegExp.escape(compact), 'g')) });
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

    const noteMatches = mask === 'notes' ? matches(parts, new RegExp(notePattern, 'g')) : [];
    // Hide each matched run in place. Transparent foreground alone still
    // paints text-clipped backgrounds. Work backwards to keep offsets valid.
    for (const match of noteMatches.slice().reverse()) {
      for (const [node, run] of Map.groupBy(match.filter(part => part.node), part => part.node)) {
        const last = run.at(-1);
        const tail = node.splitText(last.start + last.value.length);
        const text = node.splitText(run[0].start);
        const span = document.createElement('span');
        span.style.cssText = 'display: contents !important; visibility: hidden !important';
        text.replaceWith(span);
        span.append(text);
        undo.push(() => { node.appendData(text.data + tail.data); span.remove(); tail.remove(); });
      }
    }
    const hidden = glyphs.filter(glyph => mask === 'all' || (typeof mask === 'number' && (glyph.id & mask) !== 0));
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
        const hosts = mask === 'notes'
          ? new Set(noteMatches.flat().filter(part => part.side === pseudo).map(part => part.host))
          : document.querySelectorAll('th, td, th *, td *');
        for (const host of hosts) {
          const css = getComputedStyle(host, '::' + pseudo);
          if (css.content === 'none' || css.content === 'normal') continue;
          // A text-clipped background paints the glyph even with transparent fill.
          const clipsText = css.backgroundClip.split(', ').includes('text');
          const previous = host.getAttribute(attr);
          host.setAttribute(attr, clipsText ? 'text-background' : '');
          undo.push(() => previous === null ? host.removeAttribute(attr) : host.setAttribute(attr, previous));
        }
        style.textContent += `[${attr}="text-background"]::${pseudo} { background: none !important; }`;
        style.textContent += `[${attr}]::${pseudo} {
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
  return columns;
}

// Decode Chromium's screenshot with the browser's own PNG decoder.
async function screenPixels(page) {
  const png = await page.screenshot({ scale: 'css', animations: 'disabled' });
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

  async function inspectView() {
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
    return { state, readable };
  }

  const { state, readable } = await inspectView();
  if (!printing) {
    const cells = state.rows.flat();
    for (const target of cells) {
      if (target.glyphs.every(({ id }) => readable.has(id))) continue;
      await page.locator('table th, table td').nth(target.index).evaluate(scrollForReader, 'center');
      const view = await inspectView();
      assert.ok(target.glyphs.every(({ id }) => view.readable.has(id)),
        `${branch}: cannot read "${target.text}" in the viewport after scrolling`);

      // Associate cells seen in different viewports using the layout in the
      // first capture. The ink itself must come from a reachable viewport.
      for (const [i, cell] of view.state.rows.flat().entries()) {
        if (!cell.glyphs.every(({ id }) => view.readable.has(id))) continue;
        const dx = cells[i].left - cell.left;
        const dy = cells[i].top - cell.top;
        for (const { id } of cell.glyphs) {
          const ink = view.readable.get(id);
          readable.set(id, { pageIndex: 0, left: ink.left + dx, right: ink.right + dx,
            top: ink.top + dy, bottom: ink.bottom + dy });
        }
      }
    }
  }
  for (const { label, occurrences } of state.requirements) {
    assert.ok(occurrences.some(ids => ids.length && ids.every(id => readable.has(id))),
      `${branch}: missing or unreadable ${medium} text "${label}"`);
  }
  const columns = assertReportTable(state.rows, readable, branch, expectedVisits, medium);
  if (!printing) {
    const cells = page.locator('table th, table td');
    for (const { index, text } of columns) {
      const namedHeader = page.getByRole('columnheader', { name: text, exact: true });
      assert.equal(await cells.nth(index).and(namedHeader).count(), 1, `${branch}: accessible column header "${text}"`);
    }
  }
}

module.exports = { assertReportOutput, scrollForReader };
