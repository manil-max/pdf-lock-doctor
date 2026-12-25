# PDF Lock Doctor

**[Open the tool](https://manil-max.github.io/pdf-lock-doctor/)** · [Türkçe](README.tr.md)

Drop a PDF in your browser to find out *why* it is locked, then unlock it. Files are never uploaded.

![A restricted form with its locks listed](docs/screenshot.jpg)

| What it finds | What it does |
|---|---|
| Printing, editing or copying is not allowed | Clears it at once; no password needed |
| Read-only form fields, locked comments | Makes them editable |
| Needs a password to open | Opens it with the password, or searches for one you forgot |
| Digital signature | Removes it only if you tick a box, since the copy is no longer a signed document |
| Scanned pages, XFA forms, DRM | Explains the problem; does not change them |

It also handles several files at once, and can encrypt a PDF with AES-256.

## Searching for a forgotten password

- **Common passwords**: well-known passwords, numbers up to 6 digits, every date since 1940
- **Clues**: names and dates you remember, combined the way people do (`Ayse1998`, `ali.34`), including Turkish letters
- **Pattern**: masks such as `Ali?d{4}` or `[A-F0-9]{6}`
- **Word list**: a text file of any size, read piece by piece

The search uses every CPU core but one. If you stop it, the same search continues where it left off. Only a position and a hash are stored, never the clues or the password.

Speed of one thread on the author's PC (`node scripts/bench.mjs`):

| Encryption | Passwords per second |
|---|---|
| RC4 40-bit (R2) | 710,000 |
| RC4 / AES 128-bit (R3, R4) | 35,000 |
| AES-256, Acrobat 9 (R5) | 2,100,000 |
| AES-256, current (R6) | 360 |

A long random password will not be found, here or anywhere else. For serious searches use a graphics card: the tool exports a hash line for [hashcat](https://github.com/hashcat/hashcat) and [John the Ripper](https://github.com/openwall/john).

## How it works

The password check is written from scratch in AssemblyScript from the ISO 32000-2 algorithms ([engine/engine.ts](engine/engine.ts)): MD5, RC4, SHA-256/384/512 and AES in a 6.5 KB WebAssembly file. It reads the encryption dictionary once and never re-parses the document. The tests check it against files encrypted by qpdf in every supported revision.

A content security policy stops the page from sending data to other servers.

## Run it yourself

```
git clone https://github.com/manil-max/pdf-lock-doctor
cd pdf-lock-doctor
node scripts/serve.mjs
```

Then open http://localhost:8080. To change the engine or run the tests:

```
npm install
npm run build
npm test
```

## Credits

Built on [qpdf](https://github.com/qpdf/qpdf) (through [qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm), which includes [libjpeg-turbo](https://github.com/libjpeg-turbo/libjpeg-turbo) and [zlib](https://github.com/madler/zlib)), [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) and [pdf.js](https://github.com/mozilla/pdf.js); their licenses are in [web/vendor/licenses](web/vendor/licenses). This software is based in part on the work of the Independent JPEG Group.

Ideas, but no code, came from [pdfrip](https://github.com/mufeedvh/pdfrip) (masks, dates, resuming), [PDFDeSecure](https://github.com/abatsakidis/PDFDeSecure) (one-step restriction removal), [pdfunlock](https://github.com/fadeltd/pdfunlock) (reusing a password across files) and [PDF Unlocker Pro](https://github.com/yo-sayantan/PDF_Unlocker_Pro) (building on what you remember).

## Use

For your own files, or files you have permission to unlock. [MIT](LICENSE) license.
