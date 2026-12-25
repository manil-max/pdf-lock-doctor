import test from 'node:test';
import assert from 'node:assert/strict';
import { Blob } from 'node:buffer';
import { createSource, parseMask, buildClues, wordVariants, quickPlan } from '../web/js/sources.js';
import { Verifier } from '../web/js/verifier.js';
import { readEncryption } from '../web/js/pdfinfo.js';
import { engine, samplePdf, encrypt } from './helpers.mjs';

/** Stands in for the verifier and records every candidate it is shown. */
class Spy {
  constructor(R = 6) { this.R = R; this.pw = new Uint8Array(127); this.seen = []; }
  checkBytes(n) { this.seen.push(new TextDecoder().decode(this.pw.subarray(0, n))); return false; }
  check(s) { this.seen.push(s); return false; }
}
async function all(spec, step) {
  const src = createSource(spec), spy = new Spy();
  for (let i = 0; i < src.size; i += step) assert.equal(await src.scan(i, Math.min(i + step, src.size), spy), null);
  return { seen: spy.seen, size: src.size };
}

test('mask covers its space exactly once, whatever the chunk size', async () => {
  for (const step of [1, 7, 50, 1e6]) {
    const { seen, size } = await all({ type: 'mask', mask: 'A?d{1,2}[xy]' }, step);
    assert.equal(size, 220);
    assert.equal(seen.length, 220);
    assert.equal(new Set(seen).size, 220);
    assert.ok(seen.includes('A0x') && seen.includes('A99y'));
  }
});
test('mask with multi-byte characters', async () => {
  const { seen } = await all({ type: 'mask', mask: '[şğ]?d' }, 3);
  assert.equal(new Set(seen).size, 20);
  assert.ok(seen.includes('ğ7'));
});
test('mask syntax', () => {
  assert.equal(parseMask('??')[0][0][0], '?');
  assert.equal(parseMask('[a-f0-9]')[0][0].length, 16);
  for (const bad of ['', '?x', '[abc', 'a{', 'a{3,1}', '?']) assert.throws(() => parseMask(bad), undefined, bad);
  assert.throws(() => createSource({ type: 'mask', mask: '?a{20}' }), /toobig/);
});
test('dates include leap days and every format', async () => {
  const { seen, size } = await all({ type: 'date', from: 2000, to: 2001, formats: ['DDMMYYYY', 'YYYY-MM-DD', 'DDMMYY'] }, 100);
  assert.equal(size, 731 * 3);
  assert.equal(new Set(seen).size, size);
  for (const d of ['29022000', '2001-12-31', '010100']) assert.ok(seen.includes(d), d);
});
test('file list yields each line once across arbitrary chunk borders', async () => {
  const lines = ['one', 'two', '', 'üç', 'four', 'x'.repeat(60), 'last'];
  for (const eol of ['\n', '\r\n']) for (const step of [1, 2, 5, 13, 1000]) {
    const { seen } = await all({ type: 'file', blob: new Blob([lines.join(eol)]) }, step);
    assert.deepEqual(seen, lines.filter(Boolean), `step ${step}`);
  }
});
test('clues combine words, dates and casing', () => {
  const c = new Set(buildClues({ words: ['ayşe', 'Yılmaz'], numbers: ['15.03.1998', '34'] }));
  for (const x of ['ayşe1998', 'Ayse1998', 'AYSE.98', 'ayseyilmaz', 'AyşeYılmaz1998', '15031998', 'ayse1503', 'Yilmaz34!']) assert.ok(c.has(x), x);
  assert.ok(wordVariants('ali').includes('Ali123'));
});
test('quick plan finds typical passwords in a real encrypted PDF', async () => {
  const plain = await samplePdf();
  for (const pw of ['Parola123', '4821', '15031998']) {
    const v = await Verifier.create(engine, readEncryption(await encrypt(plain, 'R5 AES-256', pw, 'zz')));
    let hit = null;
    for (const spec of quickPlan()) {
      const s = createSource(spec);
      hit = await s.scan(0, s.size, v);
      if (hit !== null) break;
    }
    assert.equal(hit, pw);
  }
});
