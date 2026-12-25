// Copies the third-party browser builds from node_modules into web/vendor.
import { copyFileSync, mkdirSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const files = {
  '@neslinesli93/qpdf-wasm/dist/qpdf.js': 'qpdf.js',
  '@neslinesli93/qpdf-wasm/dist/qpdf.wasm': 'qpdf.wasm',
  '@cantoo/pdf-lib/dist/pdf-lib.esm.min.js': 'pdf-lib.esm.min.js',
  'pdfjs-dist/legacy/build/pdf.min.mjs': 'pdf.min.mjs',
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs': 'pdf.worker.min.mjs',
  '@neslinesli93/qpdf-wasm/LICENSE': 'licenses/qpdf-wasm.txt',
  '@cantoo/pdf-lib/LICENSE.md': 'licenses/pdf-lib.txt',
  'pdfjs-dist/LICENSE': 'licenses/pdfjs.txt',
};
mkdirSync(new URL('web/vendor/licenses/', root), { recursive: true });
for (const [from, to] of Object.entries(files)) {
  copyFileSync(new URL(`node_modules/${from}`, root), new URL(`web/vendor/${to}`, root));
}
