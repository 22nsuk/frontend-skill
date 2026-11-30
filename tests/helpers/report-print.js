'use strict';

const assert = require('node:assert/strict');
const { readingLines, paintedCell, assertSameTable } = require('./report-observation');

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

// DOM ranges cannot select generated text. Callers compare the same-style
// spans with pixels from the original screen or PDF before trusting them.
function prepareTextRuns(root, marker) {
  const hosts = [root, ...root.querySelectorAll('*')].filter(host =>
    ['::before', '::after'].some(side => !['normal', 'none'].includes(getComputedStyle(host, side).content)));
  const style = document.createElement('style');
  style.textContent = `[${marker}="run"]::before, [${marker}="run"]::after { content: none !important; }\n`;
  const copies = [];
  hosts.forEach((host, index) => host.setAttribute(marker, String(index)));
  return {
    count: hosts.length,
    prepare(runs) {
      for (const { index, side, fragments } of runs) {
        const host = hosts[index];
        const css = getComputedStyle(host, side);
        const span = document.createElement('span');
        span.setAttribute(marker, 'run');
        for (const property of css) span.style.setProperty(property, css.getPropertyValue(property));
        span.style.content = 'normal';
        span.append(...fragments.map(text => document.createTextNode(text)));
        style.textContent += `[${marker}="${index}"]${side} { content: none !important; }\n`;
        copies.push({ host, side, span });
      }
    },
    measure() {
      document.head.append(style);
      for (const { host, side, span } of copies) {
        if (side === '::before') host.prepend(span);
        else host.append(span);
      }
    },
    original() {
      style.remove();
      for (const { span } of copies) span.remove();
    },
    restore() {
      this.original();
      for (const host of hosts) host.removeAttribute(marker);
    },
  };
}

async function renderedPseudoText(page, marker) {
  const printing = await page.evaluate(() => matchMedia('print').matches);
  const cdp = await page.context().newCDPSession(page);
  try {
    const { documents: [doc], strings } = await cdp.send('DOMSnapshot.captureSnapshot', { computedStyles: [] });
    const runs = new Map();
    const key = strings.indexOf(marker);
    for (const [i, node] of doc.layout.nodeIndex.entries()) {
      const side = strings[doc.nodes.nodeName[node]];
      const text = strings[doc.layout.text[i]];
      if (!text || !['::before', '::after'].includes(side)) continue;
      const attrs = doc.nodes.attributes[doc.nodes.parentIndex[node]];
      const pos = attrs.indexOf(key);
      if (pos < 0) continue;
      if (!runs.has(node)) runs.set(node, { index: Number(strings[attrs[pos + 1]]), side, fragments: [] });
      runs.get(node).fragments.push(text);
    }
    return [...runs.values()];
  } finally {
    await cdp.detach();
    // Detaching a Chromium debugging session resets print-media emulation.
    if (printing) await page.emulateMedia({ media: 'print' });
  }
}

async function withRenderedText(locator, measure) {
  const marker = `data-report-${crypto.randomUUID()}`;
  const model = await locator.evaluateHandle(prepareTextRuns, marker);
  try {
    if (!await model.evaluate(runs => runs.count)) return await measure();
    const text = await renderedPseudoText(locator.page(), marker);
    await model.evaluate((runs, text) => { runs.prepare(text); runs.measure(); }, text);
    return await measure(model);
  } finally {
    await model.evaluate(runs => runs.restore());
    await model.dispose();
  }
}

// Observe the screen as it is, or the print layout after the report's own
// beforeprint handlers. Controls hide text in place for one capture.
function prepareReport({ print, mask, notePattern }) {
  const observed = {};
  const undo = [];
  const restore = () => { for (const action of undo.splice(0).reverse()) action(); };
  // Capture any remaining generated content after the text runs are set up.
  // A beforeprint handler can introduce new strings too late for the snapshot.
  function generatedContent() {
    const content = [];
    for (const host of document.body.querySelectorAll('*')) {
      for (const side of ['::before', '::after']) {
        const value = getComputedStyle(host, side).content;
        if (value !== 'none' && value !== 'normal') content.push(value);
      }
    }
    return JSON.stringify(content);
  }
  const beforePrint = print && mask === 'notes' ? generatedContent() : undefined;
  function prepare() {
    if (beforePrint !== undefined && beforePrint !== generatedContent()) observed.changedPrintContent = true;
    const letters = [];
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const range = document.createRange();
        range.selectNodeContents(node);
        if (!range.getClientRects().length || getComputedStyle(node.parentElement).visibility !== 'visible') return;
        for (const match of node.data.matchAll(/\S/gu)) {
          letters.push({ node, start: match.index, value: match[0] });
        }
      } else if (node instanceof Element && !node.matches('script, style')) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.opacity === '0') return;
        for (const child of node.childNodes) visit(child);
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
    observed.selection = document.querySelector('select')?.selectedOptions[0]?.label;
    observed.viewport = [innerWidth, innerHeight];
    const context = document.createElement('canvas').getContext('2d');
    const setFont = (element) => {
      const style = getComputedStyle(element);
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    };
    const visible = element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const elements = [...document.querySelectorAll('table :is(caption, th, td)')];
    function measureCell(cell) {
      const value = cell.innerText.trim();
      const glyphs = letters.filter(letter => cell.contains(letter.node));
      const tableBox = cell.closest('table').getBoundingClientRect();
      const { left, right, top, bottom } = cell.getBoundingClientRect();
      // A range over the cell includes block wrappers. Only the text runs
      // correspond to the ink used to align the printed page with CSS.
      const range = document.createRange();
      const bounds = glyphs.map(({ node, start, value }) => {
        range.setStart(node, start);
        range.setEnd(node, start + value.length);
        return range.getBoundingClientRect();
      });
      const textCenter = (Math.min(...bounds.map(r => r.left)) + Math.max(...bounds.map(r => r.right))) / 2;
      const textMiddle = (Math.min(...bounds.map(r => r.top)) + Math.max(...bounds.map(r => r.bottom))) / 2;
      // Keep table-relative geometry separate from viewport offsets changed by scrolling.
      const layout = { box: [left - tableBox.left, right - tableBox.left, top - tableBox.top, bottom - tableBox.top],
        glyphs: bounds.map(r => [r.left - left, r.top - top, r.width, r.height]) };
      // Range boxes include the glyph advances. A separate inline box can
      // introduce a word-sized blank without adding whitespace to innerText.
      const horizontal = [...bounds].sort((a, b) => a.left - b.left);
      setFont(cell);
      const space = context.measureText(' ').width;
      const wordGap = horizontal.some((r, i) => i > 0 && r.left - horizontal[i - 1].right >= Math.max(1, space - 0.1));
      return { text: value, glyphs, index: elements.indexOf(cell), layout, wordGap, left, right, top, bottom, textCenter, textMiddle };
    }
    const tables = [...document.querySelectorAll('table')].filter(visible);
    const table = tables[0];
    const caption = table?.caption && visible(table.caption) ? measureCell(table.caption) : null;
    const rows = Array.from(table?.rows ?? []).filter(visible).map(row => [...row.cells].filter(visible).map(measureCell));
    // Measure narrative text independently of which phrases the evaluator expects.
    // Preserve the block boundary so fragments in unrelated paragraphs cannot match.
    const narrative = print ? letters.filter(g => !g.node.parentElement.closest('table')) : [];
    const blocks = Map.groupBy(narrative, g => g.node.parentElement.closest('p, li, h1, h2, h3, h4, h5, h6, section, main, body'));
    const glyphs = [...(caption?.glyphs ?? []), ...rows.flat().flatMap(cell => cell.glyphs), ...narrative];
    observed.metrics = glyphs.map((glyph, i) => {
      glyph.id = i + 1;
      setFont(glyph.node.parentElement);
      const box = context.measureText(glyph.value);
      return [box.actualBoundingBoxLeft + box.actualBoundingBoxRight, box.actualBoundingBoxAscent + box.actualBoundingBoxDescent];
    });
    const identify = ({ id, value }) => ({ id, value });
    observed.blocks = [...blocks.values()].map(block => block.map(identify));
    const describe = ({ glyphs, ...cell }) => ({ ...cell, glyphs: glyphs.map(identify) });
    observed.tableCount = tables.length;
    observed.caption = caption && describe(caption);
    observed.rows = rows.map(row => row.map(describe));
    if (mask === undefined) return;

    function hideRun(node, start, end) {
      const tail = node.splitText(end);
      const text = node.splitText(start);
      const span = document.createElement('span');
      span.style.cssText = 'display: contents !important; visibility: hidden !important';
      text.replaceWith(span);
      span.append(text);
      undo.push(() => { node.appendData(text.data + tail.data); span.remove(); tail.remove(); });
    }
    if (mask === 'notes') {
      // Flex and grid can reorder words. Match the printed lines using
      // each glyph's layout, then hide the contributing DOM ranges.
      const range = document.createRange();
      const positioned = letters.map(letter => {
        range.setStart(letter.node, letter.start);
        range.setEnd(letter.node, letter.start + letter.value.length);
        return { letter, rect: range.getBoundingClientRect() };
      });
      positioned.sort(({ rect: a }, { rect: b }) => Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom)
        ? a.left - b.left : a.top - b.top);
      const ordered = positioned.map(item => item.letter);
      for (const match of matches(ordered, new RegExp(notePattern, 'g')).reverse()) {
        for (const [node, run] of Map.groupBy(match, part => part.node)) {
          const last = run.at(-1);
          hideRun(node, run[0].start, last.start + last.value.length);
        }
      }
    }
    const hidden = glyphs.filter(glyph => mask === 'all' || (typeof mask === 'number' && (glyph.id & mask) !== 0));
    // Highlight ranges leave text nodes, shaping and table geometry intact.
    // Splitting text nodes here can shift unrelated ink between captures.
    if (hidden.length) {
      const ranges = [];
      for (const { node, start, value } of hidden.reverse()) {
        if (getComputedStyle(node.parentElement).backgroundClip.split(', ').includes('text')) {
          hideRun(node, start, start + value.length);
          continue;
        }
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + value.length);
        ranges.push(range);
      }
      const style = document.createElement('style');
      style.textContent = '::highlight(report-mask) { color: transparent; -webkit-text-fill-color: transparent; text-shadow: none; }';
      document.head.append(style);
      CSS.highlights.set('report-mask', new Highlight(...ranges));
      undo.push(() => { CSS.highlights.delete('report-mask'); style.remove(); });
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

async function observeReportOutput(page, medium) {
  const sourceUrl = new URL('visits.csv', page.url());
  const elements = page.locator('table :is(caption, th, td)');
  const printing = medium === 'PDF';
  const printNotes = {};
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
            if (target.origin === sourceUrl.origin && target.pathname === sourceUrl.pathname) printNotes.sourceLink = true;
          }
        }
        pages.push(await pagePixels(sheet, pdf.canvasFactory));
      }
      if (inspect) {
        printNotes.text = note.test(text.normalize('NFC').replace(/\s+/g, ''));
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }

  async function capture(mask, inspect = false) {
    const handle = await page.evaluateHandle(prepareReport, { print: printing, mask, notePattern: note.source });
    try {
      const pages = printing ? await print(inspect) : await screenPixels(page);
      return { pages, state: await handle.evaluate(handle => handle.observed) };
    } finally {
      await handle.evaluate(handle => handle.restore());
      await handle.dispose();
    }
  }

  async function inspectView() {
    const { pages: original, state } = await capture(undefined, true);
    assert.equal(state.tableCount, 1, `${medium}: expected one report table`);
    assert.ok(state.caption, `${medium}: missing table caption with visit unit`);
    // Use the same measured text runs as the screen-label check. Require
    // the substitute layout to reproduce the actual output pixel for pixel.
    return withRenderedText(page.locator('body'), async model => {
      const measured = model ? await capture() : { pages: original, state };
      function samePixels(pages, message) {
        assert.equal(pages.length, original.length, message);
        original.forEach(({ pixels }, i) => assert.ok(pixels.equals(pages[i].pixels), message));
      }
      if (model) samePixels(measured.pages, `${medium}: generated text measurement changed output`);
      async function control(mask) {
        const result = await capture(mask);
        assert.ok(!result.state.changedPrintContent, 'generated text changed after print measurement');
        assertSameTable(measured.state, result.state, 'between captures');
        assert.deepEqual(result.state, measured.state, `${medium}: report content changed between captures`);
        assert.equal(result.pages.length, original.length, `${medium}: page count changed`);
        return result.pages;
      }
      if (printing) {
        const masked = await control('notes');
        printNotes.painted = original.some(({ pixels }, i) => !pixels.equals(masked[i].pixels));
      }
      const readable = await locateReadableGlyphs(original, measured.state.metrics, control);
      return { state: measured.state, readable };
    });
  }

  const { state, readable } = await inspectView();
  if (!printing) {
    const cells = [state.caption, ...state.rows.flat()];
    for (const target of cells) {
      if (target.glyphs.every(({ id }) => readable.has(id))) continue;
      await elements.nth(target.index).evaluate(scrollForReader, 'center');
      const view = await inspectView();
      assertSameTable(state, view.state);
      const current = [view.state.caption, ...view.state.rows.flat()];
      const visibleTarget = current.find(cell => cell.index === target.index);
      assert.ok(visibleTarget.glyphs.every(({ id }) => view.readable.has(id)),
        `cannot read "${target.text}" in the viewport after scrolling`);

      for (const [i, cell] of current.entries()) {
        if (!cell.glyphs.every(({ id }) => view.readable.has(id))) continue;
        const dx = cells[i].left - cell.left;
        const dy = cells[i].top - cell.top;
        for (const [j, { id }] of cell.glyphs.entries()) {
          const ink = view.readable.get(id);
          readable.set(cells[i].glyphs[j].id, { pageIndex: 0, left: ink.left + dx, right: ink.right + dx,
            top: ink.top + dy, bottom: ink.bottom + dy });
        }
      }
    }
  }
  const observe = cell => paintedCell(cell, readable, medium);
  const rows = state.rows.map(row => row.map(observe));
  if (!printing) {
    for (const cell of rows[0] ?? []) {
      const header = page.getByRole('columnheader', { name: cell.text, exact: true });
      cell.accessible = await elements.nth(cell.box.index).and(header).count() === 1;
    }
  }
  const blocks = state.blocks.map(block => readingLines(block.filter(g => readable.has(g.id))
    .map(({ id, value }) => ({ ...readable.get(id), value }))));
  return { medium, selection: state.selection, viewport: state.viewport, caption: observe(state.caption),
    rows, blocks, printNotes };
}

module.exports = { observeReportOutput, scrollForReader, withRenderedText };
