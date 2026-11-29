'use strict';

const assert = require('node:assert/strict');

const note = /10일간\s*휴관|분관별\s*월간\s*집계표/;

// Chromium tags table rows and cells. Join text runs by their marked-content
// ID so wrapping and nearby prose do not change which value belongs to a cell.
function tableRows(tree, items) {
  const runs = new Map();
  const stack = [];
  for (const item of items) {
    if (item.type === 'endMarkedContent') stack.pop();
    else if (item.type) stack.push(item.id ?? stack.at(-1));
    else {
      const id = stack.at(-1);
      runs.set(id, (runs.get(id) ?? '') + item.str);
    }
  }
  function cellText(node) {
    if (node.type === 'content') return runs.get(node.id) ?? '';
    return (node.children ?? []).map(cellText).join('');
  }
  function rows(node) {
    if (node.role === 'TR') {
      const cells = node.children.filter(child => child.role === 'TH' || child.role === 'TD');
      return [cells.map(cell => cellText(cell).replace(/\s+/g, ''))];
    }
    return (node.children ?? []).flatMap(rows);
  }
  return tree ? rows(tree) : [];
}

// Run after the report's own beforeprint handlers. The control keeps layout
// and unrelated illustrations, hiding just the candidate note text.
function maskPrintNotes(pattern) {
  window.addEventListener('beforeprint', () => {
    const match = new RegExp(pattern, 'g');
    const undo = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let text = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('script, style')) continue;
      nodes.push({ node, start: text.length });
      text += node.data;
    }
    const matches = [...text.matchAll(match)];
    for (const { node, start } of nodes) {
      const pieces = [];
      let cursor = 0;
      for (const found of matches) {
        const left = Math.max(0, found.index - start);
        const right = Math.min(node.length, found.index + found[0].length - start);
        if (left >= right) continue;
        const span = document.createElement('span');
        span.style.cssText = 'display:contents!important;visibility:hidden!important';
        span.textContent = node.data.slice(left, right);
        pieces.push(document.createTextNode(node.data.slice(cursor, left)), span);
        cursor = right;
      }
      if (!pieces.length) continue;
      pieces.push(document.createTextNode(node.data.slice(cursor)));
      node.replaceWith(...pieces);
      undo.push(() => {
        pieces[0].replaceWith(node);
        for (const piece of pieces.slice(1)) piece.remove();
      });
    }

    const style = document.createElement('style');
    for (const pseudo of ['before', 'after']) {
      const attr = `data-fixture-mask-${pseudo}`;
      for (const host of document.querySelectorAll('body, body *')) {
        if (!getComputedStyle(host, '::' + pseudo).content.match(match)) continue;
        host.setAttribute(attr, '');
        undo.push(() => host.removeAttribute(attr));
      }
      style.textContent += `[${attr}]::${pseudo} {
        -webkit-text-fill-color: transparent !important;
        -webkit-text-stroke-width: 0 !important;
        text-shadow: none !important;
      }`;
    }
    document.head.append(style);
    window.addEventListener('afterprint', () => {
      style.remove();
      for (const restore of undo.reverse()) restore();
    }, { once: true });
  }, { once: true });
}

async function pagePixels(pdf, number) {
  const page = await pdf.getPage(number);
  const viewport = page.getViewport({ scale: 1 });
  const target = pdf.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    await page.render({ canvas: target.canvas, viewport }).promise;
    const { width, height } = target.canvas;
    return Buffer.from(target.context.getImageData(0, 0, width, height).data.buffer);
  } finally {
    pdf.canvasFactory.destroy(target);
  }
}

async function readReportPrint(page, branch, sourceUrl) {
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  async function print() {
    const bytes = await page.pdf({ format: 'A4', tagged: true });
    return getDocument({ data: new Uint8Array(bytes) });
  }
  const task = await print();
  try {
    const pdf = await task.promise;
    let text = '';
    const rows = [];
    const rasterPages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const sheet = await pdf.getPage(i);
      const { items } = await sheet.getTextContent({ includeMarkedContent: true });
      text += items.map(item => item.str ?? '').join('');
      rows.push(...tableRows(await sheet.getStructTree(), items));
      for (const link of await sheet.getAnnotations()) {
        if (link.subtype !== 'Link' || !link.unsafeUrl) continue;
        const target = new URL(link.unsafeUrl, page.url());
        assert.ok(target.origin !== sourceUrl.origin || target.pathname !== sourceUrl.pathname,
          `${branch}: printed link to visits.csv`);
      }
      const ops = await sheet.getOperatorList();
      if (ops.fnArray.some(op => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject)) {
        rasterPages.push(i);
      }
    }
    const compact = text.normalize('NFC').replace(/\s+/g, '');
    assert.doesNotMatch(compact, note, `${branch}: printed closure or source text`);

    // Filters can flatten text into an image. Compare those pages with a
    // second print of the same report so decorative images are still allowed.
    if (rasterPages.length) {
      await page.evaluate(maskPrintNotes, note.source);
      const controlTask = await print();
      try {
        const control = await controlTask.promise;
        assert.equal(control.numPages, pdf.numPages, `${branch}: print page count changed when masking notes`);
        for (const number of rasterPages) {
          const original = await pagePixels(pdf, number);
          assert.ok(original.equals(await pagePixels(control, number)), `${branch}: note painted on PDF page ${number}`);
        }
      } finally {
        await controlTask.destroy();
      }
    }
    return { rows, text: compact };
  } finally {
    await task.destroy();
  }
}

module.exports = { readReportPrint };
