// Candidate generators. A source is described by a plain object (so it can be posted to
// workers) and split into units: any range of units can be scanned on its own, in any order.
import { encodePassword } from './verifier.js';

export const SETS = {
  l: 'abcdefghijklmnopqrstuvwxyz',
  u: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  d: '0123456789',
  s: ' !"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~',
};
SETS.a = SETS.l + SETS.u + SETS.d + SETS.s;

/** "Ali?d{2,4}" -> [["A"],["l"],["i"],[0-9],[0-9]], ... one entry per length. */
export function parseMask(mask) {
  const tokens = [];
  const chars = [...mask];
  for (let i = 0; i < chars.length; i++) {
    let set;
    if (chars[i] === '?') {
      const k = chars[++i];
      if (k === '?') set = ['?'];
      else if (SETS[k]) set = [...SETS[k]];
      else throw new Error('mask');
    } else if (chars[i] === '[') {
      const end = chars.indexOf(']', i + 2);
      if (end < 0) throw new Error('mask');
      set = [];
      for (let k = i + 1; k < end; k++) {
        if (chars[k + 1] === '-' && k + 2 < end) {
          const a = chars[k].codePointAt(0), b = chars[k + 2].codePointAt(0);
          if (b < a || b - a > 255) throw new Error('mask');
          for (let c = a; c <= b; c++) set.push(String.fromCodePoint(c));
          k += 2;
        } else set.push(chars[k]);
      }
      set = [...new Set(set)];
      i = end;
    } else set = [chars[i]];
    let min = 1, max = 1;
    if (chars[i + 1] === '{') {
      const end = chars.indexOf('}', i);
      const m = end < 0 ? null : /^(\d{1,2})(?:,(\d{1,2}))?$/.exec(chars.slice(i + 2, end).join(''));
      if (!m) throw new Error('mask');
      min = Number(m[1]); max = Number(m[2] ?? m[1]);
      if (max < min) throw new Error('mask');
      i = end;
    }
    tokens.push({ set, min, max });
  }
  let out = [[]];
  for (const { set, min, max } of tokens) {
    const next = [];
    for (const head of out) for (let n = min; n <= max; n++) next.push([...head, ...Array(n).fill(set)]);
    out = next;
    if (out.length > 1000) throw new Error('mask');
  }
  out = out.filter((p) => p.length);
  if (!out.length) throw new Error('mask');
  return out.sort((a, b) => a.length - b.length);
}

class MaskSource {
  constructor({ mask }) {
    this.parts = parseMask(mask).map((sets) => ({ sets, size: sets.reduce((n, s) => n * s.length, 1) }));
    this.size = this.parts.reduce((n, p) => n + p.size, 0);
    if (this.size > Number.MAX_SAFE_INTEGER) throw new Error('toobig');
  }
  async scan(start, end, v) {
    let base = 0;
    for (const { sets, size } of this.parts) {
      const from = Math.max(start, base) - base, to = Math.min(end, base + size) - base;
      base += size;
      if (from >= to) continue;
      const hit = this.scanPart(sets, from, to, v);
      if (hit !== null) return hit;
    }
    return null;
  }
  scanPart(sets, from, to, v) {
    const n = sets.length;
    const digit = new Array(n);
    for (let i = n - 1, r = from; i >= 0; i--) {
      digit[i] = r % sets[i].length;
      r = Math.floor(r / sets[i].length);
    }
    const text = () => sets.map((s, i) => s[digit[i]]).join('');
    const enc = sets.map((s) => s.map((ch) => encodePassword(ch, v.R)));
    // Fast path: one byte per character, so only changed positions are rewritten.
    const flat = n <= (v.R >= 5 ? 127 : 32) && enc.every((s) => s.every((b) => b.length === 1));
    const bytes = flat ? enc.map((s) => Uint8Array.from(s, (b) => b[0])) : null;
    if (flat) for (let i = 0; i < n; i++) v.pw[i] = bytes[i][digit[i]];
    for (let c = from; c < to; c++) {
      if (flat ? v.checkBytes(n) : v.check(text())) return text();
      let i = n - 1;
      for (; i >= 0; i--) {
        if (++digit[i] < sets[i].length) break;
        digit[i] = 0;
        if (flat) v.pw[i] = bytes[i][0];
      }
      if (flat && i >= 0) v.pw[i] = bytes[i][digit[i]];
    }
    return null;
  }
}

export const DATE_FORMATS = ['DDMMYYYY', 'YYYYMMDD', 'DDMMYY', 'YYMMDD', 'MMDDYYYY',
  'DD.MM.YYYY', 'DD/MM/YYYY', 'DD-MM-YYYY', 'YYYY-MM-DD'];
const DAY = 86400000;

class DateSource {
  constructor({ from, to, formats }) {
    this.first = Date.UTC(from, 0, 1);
    this.days = Math.round((Date.UTC(to + 1, 0, 1) - this.first) / DAY);
    this.formats = formats;
    this.size = Math.max(0, this.days) * formats.length;
  }
  async scan(start, end, v) {
    for (let i = start; i < end; i++) {
      const d = new Date(this.first + Math.floor(i / this.formats.length) * DAY);
      const y = String(d.getUTCFullYear()), p2 = (n) => String(n).padStart(2, '0');
      const text = this.formats[i % this.formats.length].replace('YYYY', y).replace('YY', y.slice(2))
        .replace('MM', p2(d.getUTCMonth() + 1)).replace('DD', p2(d.getUTCDate()));
      if (v.check(text)) return text;
    }
    return null;
  }
}

class ListSource {
  constructor({ words }) { this.words = words; this.size = words.length; }
  async scan(start, end, v) {
    for (let i = start; i < end; i++) if (v.check(this.words[i])) return this.words[i];
    return null;
  }
}

/** Word list on disk. Units are bytes, so a multi-gigabyte list never sits in memory. */
class FileSource {
  constructor({ blob, variants }) { this.blob = blob; this.size = blob.size; this.variants = variants; }
  async scan(start, end, v) {
    // A range owns every line that starts inside it.
    const from = Math.max(0, start - 1);
    const bytes = new Uint8Array(await this.blob.slice(from, Math.min(this.size, end + 4096)).arrayBuffer());
    let p = 0;
    if (start > 0) { p = bytes.indexOf(10) + 1; if (!p) return null; }
    const dec = new TextDecoder();
    while (p < bytes.length && from + p < end) {
      let e = bytes.indexOf(10, p);
      if (e < 0) e = bytes.length;
      let stop = e;
      if (bytes[stop - 1] === 13) stop--;
      if (stop > p && stop - p <= 127) {
        const word = dec.decode(bytes.subarray(p, stop));
        for (const w of this.variants ? wordVariants(word) : [word]) if (v.check(w)) return w;
      }
      p = e + 1;
    }
    return null;
  }
}

const cap = (w) => w.charAt(0).toLocaleUpperCase('tr') + w.slice(1);
export const foldTurkish = (w) => w.replace(/[çğıöşüÇĞİÖŞÜâîû]/g,
  (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U', â: 'a', î: 'i', û: 'u' })[c]);

function casings(word) {
  const out = new Set([word]);
  for (const w of [word, foldTurkish(word)]) {
    const lower = /[ıİğĞşŞ]/.test(w) ? w.toLocaleLowerCase('tr') : w.toLowerCase();
    const upper = /[ıİğĞşŞ]/.test(w) ? w.toLocaleUpperCase('tr') : w.toUpperCase();
    out.add(w).add(lower).add(upper);
    out.add(/[ıİğĞşŞ]/.test(w) ? cap(lower) : lower.charAt(0).toUpperCase() + lower.slice(1));
  }
  return [...out];
}

export function wordVariants(word) {
  const out = new Set();
  for (const w of casings(word)) for (const tail of ['', '1', '12', '123', '1234', '!', '.', '123!']) out.add(w + tail);
  return [...out];
}

/** Combines remembered words and numbers the way people do: Ali1998, ali.1998, 1998ali, AliVeli... */
export function buildClues({ words, numbers, limit = 2000000 }) {
  const out = new Set();
  const add = (s) => { if (s && out.size < limit) out.add(s); };
  const nums = new Set(['1', '12', '123', '1234', '12345', '123456']);
  for (const n of numbers) {
    add(n);
    nums.add(n);
    const digits = n.replace(/\D/g, '');
    if (!digits) continue;
    nums.add(digits);
    add(digits);
    if (digits.length === 8) {                                // a date: use its pieces as well
      const yearFirst = /^(19|20)/.test(digits) && !/^(19|20)/.test(digits.slice(4));
      const [y, m, d] = yearFirst ? [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)]
        : [digits.slice(4), digits.slice(2, 4), digits.slice(0, 2)];
      for (const x of [y, y.slice(2), d + m, d + m + y, d + m + y.slice(2), y + m + d]) { nums.add(x); add(x); }
    } else if (digits.length > 4) nums.add(digits.slice(-4));
    if (digits.length === 4) nums.add(digits.slice(2));
  }
  const cased = words.map(casings);
  const seps = ['', '.', '_', '-', '@', ' '];
  const ends = ['', '!', '.', '*', '?'];
  for (const c of cased) for (const w of c) for (const e of ends) add(w + e);
  for (const c of cased) for (const w of c) for (const n of nums) {
    for (const s of seps) { for (const e of ends) add(w + s + n + e); add(n + s + w); }
  }
  for (let i = 0; i < cased.length; i++) for (let j = 0; j < cased.length; j++) {
    if (i === j) continue;
    for (const a of cased[i]) for (const b of cased[j]) for (const s of seps) {
      add(a + s + b);
      for (const n of nums) add(a + s + b + n);
    }
  }
  return [...out];
}

const COMMON = `password 123456 12345678 123456789 1234567890 12345 1234 123123 111111 000000 qwerty qwerty123
abc123 password1 password123 Password1 Password123 iloveyou admin admin123 letmein welcome welcome1 monkey dragon
master sunshine princess football baseball shadow superman batman secret test test123 test1234 guest user root
qwertyuiop asdfgh asdfghjkl zxcvbnm 1q2w3e 1q2w3e4r 1qaz2wsx qazwsx 654321 666666 777777 888888 999999 121212
112233 123321 987654321 passw0rd P@ssw0rd changeme default pdf document file open unlock confidential private
sifre şifre parola sifre123 sifre1234 parola123 parola1234 Sifre123 Parola123 galatasaray fenerbahce fenerbahçe
besiktas beşiktaş trabzonspor gs1905 fb1907 bjk1903 ts1967 1905 1907 1903 1967 1923 istanbul ankara izmir turkiye
türkiye ataturk atatürk askim aşkım canim canım seniseviyorum okul ders sinav sınav odev ödev itu itu1773 asdasd
asd123 qwe123 123qwe qweasd 123456a a123456 159753 147258 147258369 159357 102030 010203 11223344 123654 456789`;

/** What people actually put on a PDF, cheapest first. */
export function quickPlan() {
  const words = new Set();
  for (const w of COMMON.split(/\s+/)) for (const x of wordVariants(w)) words.add(x);
  const year = new Date().getFullYear();
  return [
    { type: 'list', words: [...words] },
    { type: 'mask', mask: '?d{1,4}' },
    { type: 'date', from: 1940, to: year + 1, formats: DATE_FORMATS },
    { type: 'mask', mask: '?d{5,6}' },
  ];
}

const TYPES = { mask: MaskSource, date: DateSource, list: ListSource, file: FileSource };
export const createSource = (spec) => new TYPES[spec.type](spec);
