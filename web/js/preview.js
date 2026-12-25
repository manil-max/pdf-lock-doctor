// First-page thumbnail and scan detection, using pdf.js.
import * as pdfjs from '../vendor/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;

const SAMPLE = 6;

/** @returns {{canvas: HTMLCanvasElement, scanned: boolean}} */
export async function preview(bytes) {
  // pdf.js transfers the buffer to its worker, so it gets its own copy.
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, enableXfa: false });
  const doc = await task.promise;
  try {
    const first = await doc.getPage(1);
    const base = first.getViewport({ scale: 1 });
    const viewport = first.getViewport({ scale: 320 / Math.max(base.width, base.height * 0.72) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await first.render({ canvas, viewport }).promise;

    const images = [pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject];
    let pages = 0, imageOnly = 0;
    for (let i = 1; i <= Math.min(SAMPLE, doc.numPages); i++) {
      const page = await doc.getPage(i);
      const text = (await page.getTextContent()).items.reduce((n, t) => n + (t.str?.trim().length ?? 0), 0);
      pages++;
      if (text < 8 && (await page.getOperatorList()).fnArray.some((f) => images.includes(f))) imageOnly++;
    }
    return { canvas, scanned: imageOnly > pages / 2 };
  } finally {
    await task.destroy();
  }
}
