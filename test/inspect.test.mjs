import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectDocument, clearLocks } from '../web/js/inspect.js';
import { readEncryption } from '../web/js/pdfinfo.js';
import { passwordArgs } from '../web/js/qpdf.js';
import { PDFName, PDFNumber, PDFString } from '../web/vendor/pdf-lib.esm.min.js';
import { samplePdf, encrypt, qpdf } from './helpers.mjs';

const lockedForm = () => samplePdf((doc, page) => {
  const form = doc.getForm();
  const a = form.createTextField('person.name');
  a.setText('Ada'); a.addToPage(page, { x: 20, y: 20, width: 100, height: 20 }); a.enableReadOnly();
  const b = form.createCheckBox('ok');
  b.addToPage(page, { x: 150, y: 20, width: 20, height: 20 });
  const note = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 20, 20], F: 4 | 64 | 128, Contents: PDFString.of('hi') }));
  page.node.addAnnot(note);
});

test('finds and clears read-only fields and locked annotations', async () => {
  const bytes = await lockedForm();
  const before = await inspectDocument(bytes);
  assert.deepEqual([before.readOnlyFields, before.totalFields, before.lockedAnnotations], [1, 2, 1]);
  const after = await inspectDocument(await clearLocks(bytes));
  assert.deepEqual([after.readOnlyFields, after.totalFields, after.lockedAnnotations], [0, 2, 0]);
});

test('full path: owner-locked form opens without a password and ends up free', async () => {
  const locked = await encrypt(await lockedForm(), 'R6 AES-256', '', 'secret');
  assert.ok(readEncryption(locked));
  const { out } = await qpdf(['--password=', '--decrypt', '/in.pdf', '/out.pdf'], locked);
  assert.equal(readEncryption(out), null);
  const free = await clearLocks(out);
  assert.equal((await inspectDocument(free)).readOnlyFields, 0);
  assert.equal((await qpdf(['--check', '/in.pdf'], free)).code, 0);
});

const signed = () => samplePdf((doc, page) => {
  const sig = doc.context.register(doc.context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', ByteRange: [0, 1, 2, 3], Contents: PDFString.of('x') }));
  const field = doc.context.register(doc.context.obj({ FT: 'Sig', T: PDFString.of('Signature1'), V: sig, Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 50, 20], F: 132 }));
  page.node.addAnnot(field);
  doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [field], SigFlags: PDFNumber.of(3) }));
  doc.catalog.set(PDFName.of('Perms'), doc.context.obj({ DocMDP: sig }));
});

test('signatures are reported, and only an explicit step removes them', async () => {
  const bytes = await signed();
  assert.equal((await inspectDocument(bytes)).signatures, 1);
  assert.equal((await inspectDocument(await clearLocks(bytes))).signatures, 1);
  const { out, code, log } = await qpdf(['--remove-restrictions', '/in.pdf', '/out.pdf'], bytes);
  assert.equal(code, 0, log.join('\n'));
  assert.equal((await inspectDocument(out)).signatures, 0);
});

test('a non-ASCII password decrypts a pre-5 file the way the verifier accepts it', async () => {
  // The verifier matches 'gülü' in PDFDocEncoding; qpdf must be given the same bytes.
  const locked = await encrypt(await samplePdf(), 'R4 AES-128', 'gülü', 'o');
  const { R } = readEncryption(locked);
  const bad = await qpdf([`--password=gülü`, '--decrypt', '/in.pdf', '/out.pdf'], locked);
  assert.equal(bad.code, 2, 'the raw UTF-8 password is rejected by qpdf');
  const good = await qpdf([...passwordArgs('gülü', R), '--decrypt', '/in.pdf', '/out.pdf'], locked);
  assert.equal(good.code, 0);
  assert.equal(readEncryption(good.out), null);
  assert.equal(passwordArgs('', R)[0], '--password=');
});

test('protect arguments produce an AES-256 file that needs the password', async () => {
  const { out, log } = await qpdf(['--encrypt', '--user-password=gizli', '--owner-password=gizli', '--bits=256', '--', '/in.pdf', '/out.pdf'], await samplePdf());
  assert.ok(out, log.join('\n'));
  assert.equal(readEncryption(out).R, 6);
  assert.equal((await qpdf(['--decrypt', '/in.pdf', '/out.pdf'], out)).code, 2);
});
