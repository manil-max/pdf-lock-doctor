// Reads the encryption dictionary of a PDF without decrypting anything.
// Only the trailer and the /Encrypt object are parsed, and both are stored in the clear.

const isSpace = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = (c) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93
  || c === 123 || c === 125 || c === 47 || c === 37;
const ascii = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));

class Ref { constructor(num, gen) { this.num = num; this.gen = gen; } }
class Name { constructor(value) { this.value = value; } }

class Parser {
  constructor(bytes, pos) { this.b = bytes; this.p = pos; }
  skip() {
    for (;;) {
      const c = this.b[this.p];
      if (isSpace(c)) this.p++;
      else if (c === 37) while (this.p < this.b.length && this.b[this.p] !== 10 && this.b[this.p] !== 13) this.p++;
      else return;
    }
  }
  word() {
    let s = '';
    while (this.p < this.b.length && !isSpace(this.b[this.p]) && !isDelim(this.b[this.p])) {
      s += String.fromCharCode(this.b[this.p++]);
      if (s.length > 200) throw new Error('token too long');
    }
    return s;
  }
  value(depth = 0) {
    if (depth > 20) throw new Error('nested too deep');
    this.skip();
    const c = this.b[this.p];
    if (c === undefined) throw new Error('unexpected end');
    if (c === 47) { this.p++; return new Name(this.word()); }
    if (c === 40) return this.literal();
    if (c === 60) return this.b[this.p + 1] === 60 ? this.dict(depth) : this.hex();
    if (c === 91) {
      this.p++;
      const out = [];
      for (;;) {
        this.skip();
        if (this.b[this.p] === 93) { this.p++; return out; }
        out.push(this.value(depth + 1));
        if (out.length > 5000) throw new Error('array too long');
      }
    }
    const w = this.word();
    if (w === 'true') return true;
    if (w === 'false') return false;
    if (w === 'null') return null;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) throw new Error(`unexpected token ${w}`);
    if (/^\d+$/.test(w)) {
      const save = this.p;
      this.skip();
      const g = this.word();
      if (/^\d+$/.test(g)) {
        this.skip();
        if (this.word() === 'R') return new Ref(Number(w), Number(g));
      }
      this.p = save;
    }
    return Number(w);
  }
  dict(depth) {
    this.p += 2;
    const out = new Map();
    for (;;) {
      this.skip();
      if (this.b[this.p] === 62 && this.b[this.p + 1] === 62) { this.p += 2; return out; }
      if (this.b[this.p] !== 47) throw new Error('bad dictionary');
      this.p++;
      const key = this.word();
      out.set(key, this.value(depth + 1));
    }
  }
  hex() {
    this.p++;
    let s = '';
    for (;;) {
      const c = this.b[this.p++];
      if (c === 62) break;
      if (isSpace(c)) continue;
      const ch = String.fromCharCode(c);
      if (!/[0-9a-f]/i.test(ch) || s.length > 4096) throw new Error('bad hex string');
      s += ch;
    }
    if (s.length % 2) s += '0';
    return Uint8Array.from({ length: s.length / 2 }, (_, i) => parseInt(s.slice(i * 2, i * 2 + 2), 16));
  }
  literal() {
    this.p++;
    const out = [];
    let depth = 1;
    for (;;) {
      let c = this.b[this.p++];
      if (c === undefined || out.length > 4096) throw new Error('bad string');
      if (c === 92) {
        c = this.b[this.p++];
        const esc = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[c];
        if (esc !== undefined) out.push(esc);
        else if (c >= 48 && c <= 55) {
          let n = c - 48;
          for (let i = 0; i < 2 && this.b[this.p] >= 48 && this.b[this.p] <= 55; i++) n = n * 8 + this.b[this.p++] - 48;
          out.push(n & 255);
        } else if (c === 13) { if (this.b[this.p] === 10) this.p++; }
        else if (c !== 10) out.push(c);
        continue;
      }
      if (c === 40) depth++;
      else if (c === 41 && --depth === 0) return Uint8Array.from(out);
      else if (c === 13) { if (this.b[this.p] === 10) this.p++; c = 10; }
      out.push(c);
    }
  }
}

function* findBackwards(bytes, needle) {
  const n = ascii(needle);
  for (let p = bytes.lastIndexOf(n[0]); p >= 0; p = p > 0 ? bytes.lastIndexOf(n[0], p - 1) : -1) {
    let i = 1;
    while (i < n.length && bytes[p + i] === n[i]) i++;
    if (i === n.length) yield p;
  }
}

function findObject(bytes, ref) {
  for (const p of findBackwards(bytes, `${ref.num} ${ref.gen} obj`)) {
    const before = bytes[p - 1];
    if (p > 0 && before >= 48 && before <= 57) continue;      // "12 0 obj" inside "112 0 obj"
    try {
      const v = new Parser(bytes, p + `${ref.num} ${ref.gen} obj`.length).value();
      if (v instanceof Map) return v;
    } catch { /* a lookalike in stream data; keep looking */ }
  }
  return null;
}

/** @returns {null | object} null when the file is not encrypted. */
export function readEncryption(bytes) {
  let dict = null;
  for (const p of findBackwards(bytes, '/Encrypt')) {
    const next = bytes[p + 8];
    if (!isSpace(next) && !isDelim(next)) continue;           // e.g. /EncryptMetadata
    try {
      const v = new Parser(bytes, p + 8).value();
      const d = v instanceof Ref ? findObject(bytes, v) : v;
      if (d instanceof Map && d.get('Filter') instanceof Name) { dict = d; break; }
    } catch { /* not a trailer */ }
  }
  if (!dict) return null;

  const filter = dict.get('Filter').value;
  if (filter !== 'Standard') return { supported: false, filter };

  let id = new Uint8Array(0);
  for (const p of findBackwards(bytes, '/ID')) {
    if (!isSpace(bytes[p + 3]) && bytes[p + 3] !== 91) continue;
    try {
      const v = new Parser(bytes, p + 3).value();
      if (Array.isArray(v) && v.length === 2 && v.every((x) => x instanceof Uint8Array)) { id = v[0]; break; }
    } catch { /* not a trailer */ }
  }

  const V = dict.get('V') ?? 0;
  const R = dict.get('R') ?? 0;
  const size = R >= 5 ? 48 : 32;
  const str = (k) => {
    const v = dict.get(k);
    return v instanceof Uint8Array ? v : new Uint8Array(0);
  };
  const O = str('O').slice(0, size), U = str('U').slice(0, size);
  let bits = V >= 5 ? 256 : V === 4 ? 128 : V === 1 ? 40 : Number(dict.get('Length') ?? 40);
  if (bits < 40) bits *= 8;                                   // some writers store bytes
  let method = V >= 5 ? 'AES-256' : V === 4 ? 'AES-128' : `RC4-${bits}`;
  const cf = dict.get('CF'), stmf = dict.get('StmF');
  if (V === 4 && cf instanceof Map && stmf instanceof Name) {
    const f = cf.get(stmf.value);
    if (f instanceof Map && f.get('CFM')?.value === 'V2') method = 'RC4-128';
  }
  const supported = R >= 2 && R <= 6 && O.length === size && U.length === size && id.length <= 128
    && bits >= 40 && bits <= 256 && bits % 8 === 0 && (R >= 5 || bits <= 128);
  return {
    supported, filter, V, R, bits, method, O, U, id,
    P: Number(dict.get('P') ?? -1) | 0,
    encryptMetadata: dict.get('EncryptMetadata') !== false,
    OE: str('OE').slice(0, 32), UE: str('UE').slice(0, 32),
  };
}

/** The permissions that the owner has switched off, as stable keys for the UI. */
export function deniedPermissions({ P, R }) {
  const bits = { print: 4, modify: 8, copy: 16, annotate: 32 };
  if (R >= 3) Object.assign(bits, { fill: 256, assemble: 1024, printHigh: 2048 });
  return Object.keys(bits).filter((k) => !(P & bits[k]));
}

/** Hash line for John the Ripper and hashcat, in pdf2john's format. */
export function toHash(e) {
  const hex = (u) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('');
  const parts = [e.V, e.R, e.bits, e.P, e.encryptMetadata ? 1 : 0, e.id.length, hex(e.id),
    e.U.length, hex(e.U), e.O.length, hex(e.O)];
  if (e.R >= 5) parts.push(e.OE.length, hex(e.OE), e.UE.length, hex(e.UE));
  return `$pdf$${parts.join('*')}`;
}
