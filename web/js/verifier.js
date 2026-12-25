// Thin wrapper around engine.wasm: one encryption dictionary, many password checks.

const utf8 = new TextEncoder();
// The few PDFDocEncoding characters outside Latin-1 that turn up in passwords.
const DOC = { 'ı': 0x9a, 'Ł': 0x95, 'Œ': 0x96, 'Š': 0x97, 'Ÿ': 0x98, 'Ž': 0x99, 'ł': 0x9b, 'œ': 0x9c,
  'š': 0x9d, 'ž': 0x9e, '€': 0xa0, '–': 0x85, '—': 0x84, '•': 0x80, '…': 0x83 };

/** Bytes a PDF writer would use for this password in the given revision. */
export function encodePassword(text, R) {
  if (R >= 5) return utf8.encode(text.normalize('NFKC')).subarray(0, 127);
  const out = [];
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (DOC[ch] !== undefined) out.push(DOC[ch]);
    else if (c < 128 || (c > 160 && c < 256)) out.push(c);
    else return utf8.encode(text).subarray(0, 32);            // ş, ğ, İ... are not in PDFDocEncoding
  }
  return Uint8Array.from(out.slice(0, 32));
}

export class Verifier {
  static async create(wasmModule, enc) {
    const instance = await WebAssembly.instantiate(wasmModule, {});
    return new Verifier(instance.exports, enc);
  }
  constructor(x, enc) {
    this.x = x;
    this.R = enc.R;
    const mem = new Uint8Array(x.memory.buffer);
    mem.set(enc.O, x.O.value);
    mem.set(enc.U, x.U.value);
    mem.set(enc.id, x.ID.value);
    this.pw = mem.subarray(x.PW.value, x.PW.value + 127);
    this.count = 0;                                           // checks so far
    this.both = false;                                        // also try as the owner password
    x.init(enc.R, enc.bits, enc.P, enc.id.length, enc.encryptMetadata ? 1 : 0);
  }
  /** Checks the first `len` bytes already written to `this.pw`. */
  checkBytes(len) {
    this.count++;
    return !!(this.x.checkUser(len) || (this.both && this.x.checkOwner(len)));
  }
  check(text) {
    const b = encodePassword(text, this.R);
    this.pw.set(b);
    return this.checkBytes(b.length);
  }
  isUser(text) {
    const b = encodePassword(text, this.R);
    this.pw.set(b);
    return !!this.x.checkUser(b.length);
  }
  isOwner(text) {
    const b = encodePassword(text, this.R);
    this.pw.set(b);
    return !!this.x.checkOwner(b.length);
  }
}
