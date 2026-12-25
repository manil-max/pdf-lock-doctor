// Single-thread speed of the engine for each encryption revision.
import { readFileSync } from 'node:fs';
import { Verifier } from '../web/js/verifier.js';
const engine = new WebAssembly.Module(readFileSync(new URL('../web/js/engine.wasm', import.meta.url)));
for (const [R, bits] of [[2, 40], [3, 128], [4, 128], [5, 256], [6, 256]]) {
  const n = R >= 5 ? 48 : 32;
  const v = await Verifier.create(engine, { R, bits, P: -4, id: new Uint8Array(16), O: new Uint8Array(n), U: new Uint8Array(n).fill(1), encryptMetadata: true });
  let c = 0;
  const t = performance.now();
  while (performance.now() - t < 1500) for (let i = 0; i < 200; i++, c++) { v.pw[0] = c; v.pw[1] = c >> 8; v.checkBytes(8); }
  console.log(`R${R} ${bits}-bit: ${Math.round(c / (performance.now() - t) * 1000).toLocaleString('en')} passwords/s per thread`);
}
