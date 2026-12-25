// Writes a set of locked sample PDFs to web/samples for manual testing (git-ignored).
import { mkdirSync, writeFileSync } from 'node:fs';
import { PDFString, PDFName, PDFNumber } from '../web/vendor/pdf-lib.esm.min.js';
import { samplePdf, encrypt } from '../test/helpers.mjs';
const dir = new URL('../web/samples/', import.meta.url);
mkdirSync(dir, { recursive: true });
const save = (name, bytes) => writeFileSync(new URL(name, dir), bytes);
const plain = await samplePdf();
const form = await samplePdf((doc, page) => {
  const f = doc.getForm().createTextField('name');
  f.setText('Ada'); f.addToPage(page, { x: 20, y: 20, width: 100, height: 20 }); f.enableReadOnly();
});
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const { PDFDocument } = await import('../web/vendor/pdf-lib.esm.min.js');
const scan = await PDFDocument.create();
scan.addPage([300, 200]).drawImage(await scan.embedPng(png), { x: 0, y: 0, width: 300, height: 200 });
const signed = await samplePdf((doc, page) => {
  const sig = doc.context.register(doc.context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', ByteRange: [0, 1, 2, 3], Contents: PDFString.of('x') }));
  const field = doc.context.register(doc.context.obj({ FT: 'Sig', T: PDFString.of('Signature1'), V: sig, Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 50, 20], F: 132 }));
  page.node.addAnnot(field);
  doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [field], SigFlags: PDFNumber.of(3) }));
});
save('plain.pdf', plain);
save('restricted-form.pdf', await encrypt(form, 'R3 RC4-128', '', 'owner'));
save('restricted-aes256.pdf', await encrypt(plain, 'R6 AES-256', '', 'owner'));
save('password-ayse1998.pdf', await encrypt(plain, 'R4 AES-128', 'Ayse1998', 'zz9'));
save('password-date-aes256.pdf', await encrypt(plain, 'R6 AES-256', '15031998', 'zz9'));
save('password-rc4-739204.pdf', await encrypt(plain, 'R3 RC4-128', '739204', 'zz9'));
save('scanned.pdf', await scan.save());
save('signed.pdf', signed);
writeFileSync(new URL('words.txt', dir), ['alpha', 'beta', 'ayse', 'gamma'].join('\n'));
