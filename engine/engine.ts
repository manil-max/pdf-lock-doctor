// Password verifier for the PDF standard security handler, revisions 2 to 6.
// Written from the algorithms in ISO 32000-2, section 7.6.4. No allocation: all
// state lives in fixed static buffers, so a check costs crypto and nothing else.

// ---------- exchange buffers (JavaScript writes here) ----------
export const PW: usize = memory.data(160);      // candidate password, up to 127 bytes
export const O: usize = memory.data(48);
export const U: usize = memory.data(48);
export const ID: usize = memory.data(256);      // first element of the /ID array

let rev: i32 = 0;
let keyLen: i32 = 0;
let perms: i32 = 0;
let idLen: i32 = 0;
let encMeta: bool = true;

const PAD: usize = memory.data<u8>([
  0x28,0xBF,0x4E,0x5E,0x4E,0x75,0x8A,0x41,0x64,0x00,0x4E,0x56,0xFF,0xFA,0x01,0x08,
  0x2E,0x2E,0x00,0xB6,0xD0,0x68,0x3E,0x80,0x2F,0x0C,0xA9,0xFE,0x64,0x53,0x69,0x7A]);

const MSG: usize = memory.data(512);            // hash input for revisions 2 to 4
const KEY: usize = memory.data(32);
const XKEY: usize = memory.data(32);
const WORK: usize = memory.data(64);
const UHASH: usize = memory.data(16);           // MD5(PAD + ID), constant per file

// ---------- MD5 ----------
const MD5_K: usize = memory.data<u32>([
  0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,
  0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,
  0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,
  0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,
  0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,
  0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,
  0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,
  0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391]);
const MD5_S: usize = memory.data<u8>([7,12,17,22, 5,9,14,20, 4,11,16,23, 6,10,15,21]);
const MD5_TAIL: usize = memory.data(128);

function md5Block(st: usize, p: usize): void {
  let a = load<u32>(st), b = load<u32>(st, 4), c = load<u32>(st, 8), d = load<u32>(st, 12);
  const a0 = a, b0 = b, c0 = c, d0 = d;
  for (let i: u32 = 0; i < 64; i++) {
    let f: u32, g: u32;
    const r = i >> 4;
    if (r == 0) { f = d ^ (b & (c ^ d)); g = i; }
    else if (r == 1) { f = c ^ (d & (b ^ c)); g = (5 * i + 1) & 15; }
    else if (r == 2) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
    else { f = c ^ (b | ~d); g = (7 * i) & 15; }
    const t = d;
    d = c; c = b;
    b += rotl<u32>(a + f + load<u32>(MD5_K + ((<usize>i) << 2)) + load<u32>(p + ((<usize>g) << 2)),
      <u32>load<u8>(MD5_S + ((<usize>r) << 2) + (<usize>(i & 3))));
    a = t;
  }
  store<u32>(st, a0 + a); store<u32>(st, b0 + b, 4);
  store<u32>(st, c0 + c, 8); store<u32>(st, d0 + d, 12);
}

const MD5_ST: usize = memory.data(16);

// The state is kept apart from `out`, so hashing a buffer onto itself is safe.
function md5(src: usize, len: i32, out: usize): void {
  store<u32>(MD5_ST, 0x67452301); store<u32>(MD5_ST, 0xefcdab89, 4);
  store<u32>(MD5_ST, 0x98badcfe, 8); store<u32>(MD5_ST, 0x10325476, 12);
  let n = len;
  while (n >= 64) { md5Block(MD5_ST, src); src += 64; n -= 64; }
  memory.fill(MD5_TAIL, 0, 128);
  memory.copy(MD5_TAIL, src, n);
  store<u8>(MD5_TAIL + n, 0x80);
  const total = n < 56 ? 64 : 128;
  store<u64>(MD5_TAIL + total - 8, (<u64>len) << 3);
  md5Block(MD5_ST, MD5_TAIL);
  if (total == 128) md5Block(MD5_ST, MD5_TAIL + 64);
  memory.copy(out, MD5_ST, 16);
}

// ---------- RC4 ----------
const SBOX4: usize = memory.data(256);

function rc4(key: usize, klen: i32, data: usize, len: i32): void {
  for (let i = 0; i < 256; i += 4) store<u32>(SBOX4 + i, 0x03020100 + 0x04040404 * (i >> 2));
  let j: u32 = 0;
  let k = 0;
  for (let i = 0; i < 256; i++) {
    const s = <u32>load<u8>(SBOX4 + i);
    j = (j + s + <u32>load<u8>(key + k)) & 255;
    store<u8>(SBOX4 + i, load<u8>(SBOX4 + j));
    store<u8>(SBOX4 + j, s);
    if (++k == klen) k = 0;
  }
  let x: u32 = 0, y: u32 = 0;
  for (let n = 0; n < len; n++) {
    x = (x + 1) & 255;
    const s = <u32>load<u8>(SBOX4 + x);
    y = (y + s) & 255;
    const t = <u32>load<u8>(SBOX4 + y);
    store<u8>(SBOX4 + x, t);
    store<u8>(SBOX4 + y, s);
    store<u8>(data + n, load<u8>(data + n) ^ load<u8>(SBOX4 + ((s + t) & 255)));
  }
}

// ---------- SHA-256 ----------
const K256: usize = memory.data<u32>([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const W32: usize = memory.data(256);
const H32: usize = memory.data(32);
const TAIL: usize = memory.data(256);

function sha256Block(p: usize): void {
  for (let i = 0; i < 64; i += 4) store<u32>(W32 + i, bswap<u32>(load<u32>(p + i)));
  for (let i = 64; i < 256; i += 4) {
    const w15 = load<u32>(W32 + i - 60), w2 = load<u32>(W32 + i - 8);
    store<u32>(W32 + i, load<u32>(W32 + i - 64) + load<u32>(W32 + i - 28)
      + (rotr<u32>(w15, 7) ^ rotr<u32>(w15, 18) ^ (w15 >>> 3))
      + (rotr<u32>(w2, 17) ^ rotr<u32>(w2, 19) ^ (w2 >>> 10)));
  }
  let a = load<u32>(H32), b = load<u32>(H32, 4), c = load<u32>(H32, 8), d = load<u32>(H32, 12);
  let e = load<u32>(H32, 16), f = load<u32>(H32, 20), g = load<u32>(H32, 24), h = load<u32>(H32, 28);
  for (let i = 0; i < 256; i += 4) {
    const t1 = h + (rotr<u32>(e, 6) ^ rotr<u32>(e, 11) ^ rotr<u32>(e, 25))
      + (g ^ (e & (f ^ g))) + load<u32>(K256 + i) + load<u32>(W32 + i);
    const t2 = (rotr<u32>(a, 2) ^ rotr<u32>(a, 13) ^ rotr<u32>(a, 22)) + ((a & b) | (c & (a | b)));
    h = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
  }
  store<u32>(H32, load<u32>(H32) + a); store<u32>(H32, load<u32>(H32, 4) + b, 4);
  store<u32>(H32, load<u32>(H32, 8) + c, 8); store<u32>(H32, load<u32>(H32, 12) + d, 12);
  store<u32>(H32, load<u32>(H32, 16) + e, 16); store<u32>(H32, load<u32>(H32, 20) + f, 20);
  store<u32>(H32, load<u32>(H32, 24) + g, 24); store<u32>(H32, load<u32>(H32, 28) + h, 28);
}

function sha256(src: usize, len: i32, out: usize): void {
  store<u32>(H32, 0x6a09e667); store<u32>(H32, 0xbb67ae85, 4);
  store<u32>(H32, 0x3c6ef372, 8); store<u32>(H32, 0xa54ff53a, 12);
  store<u32>(H32, 0x510e527f, 16); store<u32>(H32, 0x9b05688c, 20);
  store<u32>(H32, 0x1f83d9ab, 24); store<u32>(H32, 0x5be0cd19, 28);
  let n = len;
  while (n >= 64) { sha256Block(src); src += 64; n -= 64; }
  memory.fill(TAIL, 0, 128);
  memory.copy(TAIL, src, n);
  store<u8>(TAIL + n, 0x80);
  const total = n < 56 ? 64 : 128;
  store<u64>(TAIL + total - 8, bswap<u64>((<u64>len) << 3));
  sha256Block(TAIL);
  if (total == 128) sha256Block(TAIL + 64);
  for (let i = 0; i < 32; i += 4) store<u32>(out + i, bswap<u32>(load<u32>(H32 + i)));
}

// ---------- SHA-384 / SHA-512 ----------
const K512: usize = memory.data<u64>([
  0x428a2f98d728ae22,0x7137449123ef65cd,0xb5c0fbcfec4d3b2f,0xe9b5dba58189dbbc,
  0x3956c25bf348b538,0x59f111f1b605d019,0x923f82a4af194f9b,0xab1c5ed5da6d8118,
  0xd807aa98a3030242,0x12835b0145706fbe,0x243185be4ee4b28c,0x550c7dc3d5ffb4e2,
  0x72be5d74f27b896f,0x80deb1fe3b1696b1,0x9bdc06a725c71235,0xc19bf174cf692694,
  0xe49b69c19ef14ad2,0xefbe4786384f25e3,0x0fc19dc68b8cd5b5,0x240ca1cc77ac9c65,
  0x2de92c6f592b0275,0x4a7484aa6ea6e483,0x5cb0a9dcbd41fbd4,0x76f988da831153b5,
  0x983e5152ee66dfab,0xa831c66d2db43210,0xb00327c898fb213f,0xbf597fc7beef0ee4,
  0xc6e00bf33da88fc2,0xd5a79147930aa725,0x06ca6351e003826f,0x142929670a0e6e70,
  0x27b70a8546d22ffc,0x2e1b21385c26c926,0x4d2c6dfc5ac42aed,0x53380d139d95b3df,
  0x650a73548baf63de,0x766a0abb3c77b2a8,0x81c2c92e47edaee6,0x92722c851482353b,
  0xa2bfe8a14cf10364,0xa81a664bbc423001,0xc24b8b70d0f89791,0xc76c51a30654be30,
  0xd192e819d6ef5218,0xd69906245565a910,0xf40e35855771202a,0x106aa07032bbd1b8,
  0x19a4c116b8d2d0c8,0x1e376c085141ab53,0x2748774cdf8eeb99,0x34b0bcb5e19b48a8,
  0x391c0cb3c5c95a63,0x4ed8aa4ae3418acb,0x5b9cca4f7763e373,0x682e6ff3d6b2b8a3,
  0x748f82ee5defb2fc,0x78a5636f43172f60,0x84c87814a1f0ab72,0x8cc702081a6439ec,
  0x90befffa23631e28,0xa4506cebde82bde9,0xbef9a3f7b2c67915,0xc67178f2e372532b,
  0xca273eceea26619c,0xd186b8c721c0c207,0xeada7dd6cde0eb1e,0xf57d4f7fee6ed178,
  0x06f067aa72176fba,0x0a637dc5a2c898a6,0x113f9804bef90dae,0x1b710b35131c471b,
  0x28db77f523047d84,0x32caab7b40c72493,0x3c9ebe0a15c9bebc,0x431d67c49c100d4c,
  0x4cc5d4becb3e42b6,0x597f299cfc657e2a,0x5fcb6fab3ad6faec,0x6c44198c4a475817]);
const IV384: usize = memory.data<u64>([
  0xcbbb9d5dc1059ed8,0x629a292a367cd507,0x9159015a3070dd17,0x152fecd8f70e5939,
  0x67332667ffc00b31,0x8eb44a8768581511,0xdb0c2e0d64f98fa7,0x47b5481dbefa4fa4]);
const IV512: usize = memory.data<u64>([
  0x6a09e667f3bcc908,0xbb67ae8584caa73b,0x3c6ef372fe94f82b,0xa54ff53a5f1d36f1,
  0x510e527fade682d1,0x9b05688c2b3e6c1f,0x1f83d9abfb41bd6b,0x5be0cd19137e2179]);
const W64: usize = memory.data(640);
const H64: usize = memory.data(64);

function sha512Block(p: usize): void {
  for (let i = 0; i < 128; i += 8) store<u64>(W64 + i, bswap<u64>(load<u64>(p + i)));
  for (let i = 128; i < 640; i += 8) {
    const w15 = load<u64>(W64 + i - 120), w2 = load<u64>(W64 + i - 16);
    store<u64>(W64 + i, load<u64>(W64 + i - 128) + load<u64>(W64 + i - 56)
      + (rotr<u64>(w15, 1) ^ rotr<u64>(w15, 8) ^ (w15 >>> 7))
      + (rotr<u64>(w2, 19) ^ rotr<u64>(w2, 61) ^ (w2 >>> 6)));
  }
  let a = load<u64>(H64), b = load<u64>(H64, 8), c = load<u64>(H64, 16), d = load<u64>(H64, 24);
  let e = load<u64>(H64, 32), f = load<u64>(H64, 40), g = load<u64>(H64, 48), h = load<u64>(H64, 56);
  for (let i = 0; i < 640; i += 8) {
    const t1 = h + (rotr<u64>(e, 14) ^ rotr<u64>(e, 18) ^ rotr<u64>(e, 41))
      + (g ^ (e & (f ^ g))) + load<u64>(K512 + i) + load<u64>(W64 + i);
    const t2 = (rotr<u64>(a, 28) ^ rotr<u64>(a, 34) ^ rotr<u64>(a, 39)) + ((a & b) | (c & (a | b)));
    h = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
  }
  store<u64>(H64, load<u64>(H64) + a); store<u64>(H64, load<u64>(H64, 8) + b, 8);
  store<u64>(H64, load<u64>(H64, 16) + c, 16); store<u64>(H64, load<u64>(H64, 24) + d, 24);
  store<u64>(H64, load<u64>(H64, 32) + e, 32); store<u64>(H64, load<u64>(H64, 40) + f, 40);
  store<u64>(H64, load<u64>(H64, 48) + g, 48); store<u64>(H64, load<u64>(H64, 56) + h, 56);
}

function sha512(src: usize, len: i32, out: usize, iv: usize, outLen: i32): void {
  memory.copy(H64, iv, 64);
  let n = len;
  while (n >= 128) { sha512Block(src); src += 128; n -= 128; }
  memory.fill(TAIL, 0, 256);
  memory.copy(TAIL, src, n);
  store<u8>(TAIL + n, 0x80);
  const total = n < 112 ? 128 : 256;
  store<u64>(TAIL + total - 8, bswap<u64>((<u64>len) << 3));
  sha512Block(TAIL);
  if (total == 256) sha512Block(TAIL + 128);
  for (let i = 0; i < outLen; i += 8) store<u64>(out + i, bswap<u64>(load<u64>(H64 + i)));
}

// ---------- AES-128 encryption (tables are built once, in init) ----------
const AES_S: usize = memory.data(256);
const T0: usize = memory.data(1024);
const T1: usize = memory.data(1024);
const T2: usize = memory.data(1024);
const T3: usize = memory.data(1024);
const RK: usize = memory.data(176);

function initAes(): void {
  let p: u32 = 1, q: u32 = 1;
  do {
    p = (p ^ (p << 1) ^ ((p & 0x80) ? 0x11b : 0)) & 255;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
    if (q & 0x80) q ^= 0x09;
    const x = (q ^ (q << 1 | q >>> 7) ^ (q << 2 | q >>> 6) ^ (q << 3 | q >>> 5) ^ (q << 4 | q >>> 4)) & 255;
    store<u8>(AES_S + p, x ^ 0x63);
  } while (p != 1);
  store<u8>(AES_S, 0x63);
  for (let i = 0; i < 256; i++) {
    const s = <u32>load<u8>(AES_S + i);
    const s2 = ((s << 1) ^ ((s & 0x80) ? 0x11b : 0)) & 255;
    const t = s2 | (s << 8) | (s << 16) | ((s2 ^ s) << 24);
    store<u32>(T0 + (i << 2), t);
    store<u32>(T1 + (i << 2), rotl<u32>(t, 8));
    store<u32>(T2 + (i << 2), rotl<u32>(t, 16));
    store<u32>(T3 + (i << 2), rotl<u32>(t, 24));
  }
}

@inline function sb(x: u32): u32 { return <u32>load<u8>(AES_S + (x & 255)); }
@inline function tb(t: usize, x: u32): u32 { return load<u32>(t + ((x & 255) << 2)); }

function aesCbc(key: usize, iv: usize, data: usize, len: i32): void {
  memory.copy(RK, key, 16);
  let rcon: u32 = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = load<u32>(RK + i - 4);
    if ((i & 15) == 0) {
      t = sb(t >>> 8) | (sb(t >>> 16) << 8) | (sb(t >>> 24) << 16) | (sb(t) << 24);
      t ^= rcon;
      rcon = ((rcon << 1) ^ ((rcon & 0x80) ? 0x11b : 0)) & 255;
    }
    store<u32>(RK + i, load<u32>(RK + i - 16) ^ t);
  }
  let a = load<u32>(iv), b = load<u32>(iv, 4), c = load<u32>(iv, 8), d = load<u32>(iv, 12);
  for (let end = data + len; data < end; data += 16) {
    a ^= load<u32>(data) ^ load<u32>(RK);
    b ^= load<u32>(data, 4) ^ load<u32>(RK, 4);
    c ^= load<u32>(data, 8) ^ load<u32>(RK, 8);
    d ^= load<u32>(data, 12) ^ load<u32>(RK, 12);
    let k = RK + 16;
    for (let r = 1; r < 10; r++) {
      const w = tb(T0, a) ^ tb(T1, b >>> 8) ^ tb(T2, c >>> 16) ^ tb(T3, d >>> 24) ^ load<u32>(k);
      const x = tb(T0, b) ^ tb(T1, c >>> 8) ^ tb(T2, d >>> 16) ^ tb(T3, a >>> 24) ^ load<u32>(k, 4);
      const y = tb(T0, c) ^ tb(T1, d >>> 8) ^ tb(T2, a >>> 16) ^ tb(T3, b >>> 24) ^ load<u32>(k, 8);
      d = tb(T0, d) ^ tb(T1, a >>> 8) ^ tb(T2, b >>> 16) ^ tb(T3, c >>> 24) ^ load<u32>(k, 12);
      a = w; b = x; c = y;
      k += 16;
    }
    const w = (sb(a) | sb(b >>> 8) << 8 | sb(c >>> 16) << 16 | sb(d >>> 24) << 24) ^ load<u32>(k);
    const x = (sb(b) | sb(c >>> 8) << 8 | sb(d >>> 16) << 16 | sb(a >>> 24) << 24) ^ load<u32>(k, 4);
    const y = (sb(c) | sb(d >>> 8) << 8 | sb(a >>> 16) << 16 | sb(b >>> 24) << 24) ^ load<u32>(k, 8);
    d = (sb(d) | sb(a >>> 8) << 8 | sb(b >>> 16) << 16 | sb(c >>> 24) << 24) ^ load<u32>(k, 12);
    a = w; b = x; c = y;
    store<u32>(data, a); store<u32>(data, b, 4); store<u32>(data, c, 8); store<u32>(data, d, 12);
  }
}

// ---------- revision 5 and 6 (AES-256 files) ----------
const HIN: usize = memory.data(256);
const K2B: usize = memory.data(64);
const K1: usize = memory.data(16384);           // 64 * (127 + 64 + 48) bytes at most

// Algorithm 2.B. Leaves the hash in K2B.
function hash2B(len: i32, salt: usize, udata: usize, ulen: i32): void {
  memory.copy(HIN, PW, len);
  memory.copy(HIN + len, salt, 8);
  memory.copy(HIN + len + 8, udata, ulen);
  sha256(HIN, len + 8 + ulen, K2B);
  if (rev < 6) return;
  let klen = 32;
  for (let i = 0; ; ) {
    const unit = len + klen + ulen;
    memory.copy(K1, PW, len);
    memory.copy(K1 + len, K2B, klen);
    memory.copy(K1 + len + klen, udata, ulen);
    const total = unit << 6;
    for (let n = unit; n < total; n <<= 1) memory.copy(K1 + n, K1, n);
    aesCbc(K2B, K2B + 16, K1, total);
    // 256 = 1 (mod 3), so the 16-byte integer mod 3 is just the byte sum mod 3.
    let s: u32 = 0;
    for (let n = 0; n < 16; n++) s += load<u8>(K1 + n);
    s %= 3;
    if (s == 0) { sha256(K1, total, K2B); klen = 32; }
    else if (s == 1) { sha512(K1, total, K2B, IV384, 48); klen = 48; }
    else { sha512(K1, total, K2B, IV512, 64); klen = 64; }
    i++;
    if (i >= 64 && <i32>load<u8>(K1 + total - 1) <= i - 32) break;
  }
}

function equal(a: usize, b: usize, n: i32): bool {
  for (let i = 0; i < n; i++) if (load<u8>(a + i) != load<u8>(b + i)) return false;
  return true;
}

// ---------- revisions 2 to 4 ----------
// Checks the 32-byte padded password that sits at the start of MSG.
function checkPadded(): bool {
  memory.copy(MSG + 32, O, 32);
  store<i32>(MSG + 64, perms);
  memory.copy(MSG + 68, ID, idLen);
  let n = 68 + idLen;
  if (rev >= 4 && !encMeta) { store<i32>(MSG + n, -1); n += 4; }
  md5(MSG, n, KEY);
  if (rev == 2) {
    memory.copy(WORK, PAD, 32);
    rc4(KEY, 5, WORK, 32);
    return equal(WORK, U, 32);
  }
  for (let i = 0; i < 50; i++) md5(KEY, keyLen, KEY);
  memory.copy(WORK, UHASH, 16);
  rc4(KEY, keyLen, WORK, 16);
  for (let i = 1; i < 20; i++) {
    for (let k = 0; k < keyLen; k++) store<u8>(XKEY + k, load<u8>(KEY + k) ^ <u8>i);
    rc4(XKEY, keyLen, WORK, 16);
  }
  return equal(WORK, U, 16);
}

// ---------- exports ----------
export function init(r: i32, bits: i32, p: i32, idl: i32, meta: i32): void {
  rev = r;
  keyLen = r == 2 ? 5 : bits >> 3;
  perms = p;
  idLen = idl;
  encMeta = meta != 0;
  initAes();
  memory.copy(MSG, PAD, 32);
  memory.copy(MSG + 32, ID, idLen);
  md5(MSG, 32 + idLen, UHASH);
}

export function checkUser(len: i32): bool {
  if (rev >= 5) {
    hash2B(len, U + 32, 0, 0);
    return equal(K2B, U, 32);
  }
  if (len > 32) len = 32;
  memory.copy(MSG, PW, len);
  memory.copy(MSG + len, PAD, 32 - len);
  return checkPadded();
}

export function checkOwner(len: i32): bool {
  if (rev >= 5) {
    hash2B(len, O + 32, U, 48);
    return equal(K2B, O, 32);
  }
  if (len > 32) len = 32;
  memory.copy(MSG, PW, len);
  memory.copy(MSG + len, PAD, 32 - len);
  md5(MSG, 32, KEY);
  if (rev >= 3) for (let i = 0; i < 50; i++) md5(KEY, 16, KEY);
  // Decrypting O with the owner key yields the padded user password.
  memory.copy(MSG, O, 32);
  if (rev == 2) rc4(KEY, 5, MSG, 32);
  else for (let i = 19; i >= 0; i--) {
    for (let k = 0; k < keyLen; k++) store<u8>(XKEY + k, load<u8>(KEY + k) ^ <u8>i);
    rc4(XKEY, keyLen, MSG, 32);
  }
  return checkPadded();
}
