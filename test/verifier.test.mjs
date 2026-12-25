import test from 'node:test';
import assert from 'node:assert/strict';
import { readEncryption, deniedPermissions, toHash } from '../web/js/pdfinfo.js';
import { Verifier } from '../web/js/verifier.js';
import { engine, samplePdf, encrypt, MODES } from './helpers.mjs';

const plain = await samplePdf();

test('an unencrypted file has no encryption', () => assert.equal(readEncryption(plain), null));

for (const mode of Object.keys(MODES)) {
  test(`${mode}: accepts the right passwords and only those`, async () => {
    for (const [user, owner] of [['ali1998', 'Own3r!'], ['', 'owner only'], ['x'.repeat(31), 'y']]) {
      const enc = readEncryption(await encrypt(plain, mode, user, owner));
      assert.equal(enc.supported, true);
      assert.equal(enc.R, Number(mode[1]));
      const v = await Verifier.create(engine, enc);
      assert.equal(v.isUser(user), true, 'user password');
      assert.equal(v.isOwner(owner), true, 'owner password');
      assert.equal(v.isUser(owner), false);
      assert.equal(v.isOwner(user), false);
      for (const bad of ['ali1999', 'ALI1998', 'nope', ' ']) {
        assert.equal(v.isUser(bad), false);
        assert.equal(v.isOwner(bad), false);
      }
    }
  });
}

test('long and non-ASCII passwords on AES-256', async () => {
  for (const pw of ['şifre-ğüİı', 'a'.repeat(127), '日本語']) {
    const v = await Verifier.create(engine, readEncryption(await encrypt(plain, 'R6 AES-256', pw, 'o')));
    assert.equal(v.isUser(pw), true, pw);
  }
});

test('R6 agrees with qpdf across many passwords', async () => {
  // Exercises every branch of the revision 6 hash (SHA-256/384/512, variable round count).
  await Promise.all(Array.from({ length: 12 }, async (_, i) => {
    const pw = 'p'.repeat(i * 5) + i;
    const v = await Verifier.create(engine, readEncryption(await encrypt(plain, 'R6 AES-256', pw, `own${i}`)));
    assert.equal(v.isUser(pw), true);
    assert.equal(v.isOwner(`own${i}`), true);
  }));
});

test('permissions are read from /P', async () => {
  const enc = readEncryption(await encrypt(plain, 'R3 RC4-128', '', 'o'));
  const denied = deniedPermissions(enc);
  for (const p of ['print', 'modify', 'copy', 'annotate', 'fill', 'assemble']) assert.ok(denied.includes(p), p);
});

test('hash export has the pdf2john field layout', async () => {
  const enc = readEncryption(await encrypt(plain, 'R6 AES-256', 'a', 'b'));
  const f = toHash(enc).split('*');
  assert.equal(f.length, 15);
  assert.equal(f[0], '$pdf$5');
  assert.equal(f[8].length, 96);
});

test('garbage input does not throw', () => {
  for (const s of ['', '%PDF-1.7 /Encrypt', '/Encrypt 5 0 R', '/Encrypt << /Filter /Standard /V 4 /R 4', '/Encrypt <</Filter/Standard/V 9/R 9>>']) {
    const e = readEncryption(new TextEncoder().encode(s));
    assert.ok(e === null || e.supported === false);
  }
});
