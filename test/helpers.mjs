import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createQpdf = require('@neslinesli93/qpdf-wasm');
export const engine = new WebAssembly.Module(readFileSync(new URL('../web/js/engine.wasm', import.meta.url)));

/** Runs the real qpdf on one file. A fresh instance per call, as in the app. */
export async function qpdf(args, input) {
  const log = [];
  const m = await createQpdf({ print: (s) => log.push(s), printErr: (s) => log.push(s) });
  m.FS.writeFile('/in.pdf', input);
  const code = m.callMain(args);
  process.exitCode = undefined;                               // qpdf's glue sets it on failure
  let out = null;
  try { out = m.FS.readFile('/out.pdf'); } catch { /* no output */ }
  return { code, out, log };
}

export async function samplePdf(build) {
  const { PDFDocument } = await import('../web/vendor/pdf-lib.esm.min.js');
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 200]);
  page.drawText('Hello lock doctor', { x: 20, y: 100, size: 18 });
  await build?.(doc, page);
  return doc.save();
}

export const MODES = {
  'R2 RC4-40': ['--allow-weak-crypto', '--encrypt', 'U', 'O', '40', '--'],
  'R3 RC4-128': ['--allow-weak-crypto', '--encrypt', 'U', 'O', '128', '--use-aes=n', '--modify=none', '--print=none', '--extract=n', '--'],
  'R4 AES-128': ['--allow-weak-crypto', '--encrypt', 'U', 'O', '128', '--use-aes=y', '--modify=none', '--'],
  'R4 AES-128 cleartext metadata': ['--allow-weak-crypto', '--encrypt', 'U', 'O', '128', '--use-aes=y', '--cleartext-metadata', '--'],
  'R5 AES-256': ['--allow-weak-crypto', '--encrypt', 'U', 'O', '256', '--force-R5', '--'],
  'R6 AES-256': ['--encrypt', 'U', 'O', '256', '--modify=none', '--'],
};
export async function encrypt(input, mode, user, owner) {
  const args = MODES[mode].map((a) => (a === 'U' ? user : a === 'O' ? owner : a));
  const r = await qpdf(['/in.pdf', ...args, '/out.pdf'], input);
  if (!r.out) throw new Error(`qpdf ${mode}: ${r.log.join('\n')}`);
  return r.out;
}
