import { t, toggleLanguage, number, duration } from './i18n.js';
import { readEncryption, deniedPermissions, toHash } from './pdfinfo.js';
import { Verifier } from './verifier.js';
import { quickPlan, buildClues, createSource } from './sources.js';
import { Cracker, loadEngine } from './cracker.js';
import { decrypt, dropSignatures, protect } from './qpdf.js';

const $ = (id) => document.getElementById(id);
const cards = [];
const knownPasswords = new Set();                             // this visit only, never stored

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
const ICONS = {
  locked: '<rect x="3" y="9" width="14" height="9" rx="2" fill="currentColor"/><path d="M6 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/>',
  warn: '<path d="M10 2 19 18H1Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 8v4M10 14.5v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ok: '<path d="m3 11 5 5L17 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}
const finding = (kind, title, sub) => h('li', { className: kind }, icon(kind), h('div', {}, h('b', {}, title), h('span', {}, sub)));

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ---------- saved search positions: a hash of the file and plan, never a clue or password ----------
async function searchKey(card, plan, both) {
  const desc = plan.map((s) => (s.type === 'file' ? { ...s, blob: [s.blob.name, s.blob.size, s.blob.lastModified] } : s));
  const data = new TextEncoder().encode(JSON.stringify([Array.from(card.enc.U), Array.from(card.enc.O), both, desc]));
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return `pld-${Array.from(d.slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join('')}`;
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* storage blocked */ } },
};

// ---------- one file ----------
class Card {
  constructor(file) {
    this.file = file;
    this.state = 'reading';                                   // reading | password | ready | unsupported | failed
    this.tab = 'quick';
    this.form = { words: '', numbers: '', mask: '', variants: true, both: false, list: null };
    this.el = h('article', { className: 'card' });
    this.render();
  }
  get waiting() { return this.state === 'password'; }
  get unlockable() { return this.state === 'ready' && this.hasLocks && !(this.info?.signatures && !this.dropSig); }
  get hasLocks() {
    const i = this.info;
    return !!(this.enc || i?.readOnlyFields || i?.lockedAnnotations || i?.signatures);
  }

  async load() {
    try {
      this.bytes = new Uint8Array(await this.file.arrayBuffer());
      const head = new TextDecoder('latin1').decode(this.bytes.subarray(0, 1024));
      if (!head.includes('%PDF-')) return this.fail('notPdf');
      this.enc = readEncryption(this.bytes);
      if (this.enc && !this.enc.supported) { this.state = 'unsupported'; return this.render(); }
      if (!this.enc) return await this.opened(this.bytes);
      this.verifier = await Verifier.create(await loadEngine(), this.enc);
      if (this.verifier.isUser('')) return await this.openWith('');
      for (const p of knownPasswords) if (this.matches(p)) return await this.openWith(p);
      this.state = 'password';
      this.render();
    } catch (e) {
      console.error(e);
      this.fail('broken');
    }
  }
  matches(p) { return this.verifier.isUser(p) || this.verifier.isOwner(p); }
  fail(key) { this.state = 'failed'; this.errorKey = key; this.render(); }

  async openWith(password) {
    this.state = 'reading';
    this.render();
    try {
      const plain = await decrypt(this.bytes, password, this.enc.R);
      if (password) knownPasswords.add(password);
      await this.opened(plain);
    } catch (e) {
      console.error(e);
      this.fail('broken');
    }
  }
  async opened(plain) {
    this.plain = plain;
    try {
      const { inspectDocument } = await import('./inspect.js');
      this.info = await inspectDocument(plain);
    } catch (e) { console.warn('inspection failed', e); this.info = null; }
    try {
      const { preview } = await import('./preview.js');
      const p = await preview(plain);
      this.canvas = p.canvas;
      this.scanned = p.scanned;
    } catch (e) {
      console.warn('preview failed', e);
      if (!this.info) return this.fail('broken');
    }
    this.state = 'ready';
    this.render();
    updateBatch();
    // One password often covers a whole set of files.
    for (const c of cards) if (c.waiting && !c.cracker) for (const p of knownPasswords) if (c.matches(p)) { c.openWith(p); break; }
  }

  async unlock() {
    this.busy = true; this.error = null; this.savedAs = null;
    this.render();
    try {
      let out = this.plain;
      if (this.info?.signatures && this.dropSig) out = await dropSignatures(out);
      if (this.info?.readOnlyFields || this.info?.lockedAnnotations) out = await (await import('./inspect.js')).clearLocks(out);
      this.savedAs = this.file.name.replace(/\.pdf$/i, '') + (t.locale === 'tr' ? '-acik.pdf' : '-unlocked.pdf');
      download(out, this.savedAs);
    } catch (e) { this.error = e.message; }
    this.busy = false;
    this.render();
  }

  // ---------- password search ----------
  plan() {
    const f = this.form;
    if (this.tab === 'quick') return quickPlan();
    if (this.tab === 'mask') {
      const plan = [{ type: 'mask', mask: f.mask.trim() }];
      try { createSource(plan[0]); } catch (e) { throw new Error(e.message === 'toobig' ? t.tooBig : t.badMask); }
      return plan;
    }
    if (this.tab === 'file') {
      if (!f.list) throw new Error(t.needFile);
      return [{ type: 'file', blob: f.list, variants: f.variants }];
    }
    const split = (s) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
    const words = split(f.words), numbers = split(f.numbers);
    if (!words.length && !numbers.length) throw new Error(t.needClue);
    return [{ type: 'list', words: buildClues({ words, numbers }) }];
  }
  async search() {
    this.message = null;
    let plan;
    try { plan = this.plan(); } catch (e) { this.message = { error: e.message }; this.render(); return; }
    const both = this.form.both;
    const key = await searchKey(this, plan, both);
    const saved = store.get(key);
    this.progress = { fraction: 0, tried: 0, rate: 0 };
    let lastSave = 0;
    const cracker = this.cracker = new Cracker({
      enc: this.enc, plan, both, resume: saved,
      onProgress: (p) => {
        this.progress = p;
        this.paintProgress();
        if (performance.now() - lastSave > 2000) { lastSave = performance.now(); store.set(key, p.position); }
      },
    });
    this.render();
    let hit = null, error = null;
    try { hit = await cracker.run(); } catch (e) { error = e.message; }
    this.cracker = null;
    if (hit !== null) {
      store.del(key);
      this.found = hit;
      await this.openWith(hit);
    } else {
      if (cracker.stopped) { store.set(key, cracker.position); this.message = { text: t.stopped }; }
      else if (error) this.message = { error };
      else { store.del(key); this.message = { text: t.exhausted }; }
      this.render();
    }
  }
  paintProgress() {
    const { fraction, tried, rate } = this.progress;
    if (!this.bar?.isConnected) return;
    this.bar.value = fraction;
    const done = fraction - (this.cracker?.base ?? 0);        // progress made in this run
    const left = done > 0 ? (performance.now() - this.cracker.started) / 1000 * (1 - fraction) / done : 0;
    this.stats.replaceChildren(h('span', {}, `${(fraction * 100).toLocaleString(t.locale, { maximumFractionDigits: 1 })}%`),
      h('span', {}, t.tried(number(tried))), h('span', {}, t.rate(number(rate))), left ? h('span', {}, t.left(duration(left))) : '');
  }

  // ---------- drawing ----------
  close() {
    this.cracker?.stop();
    cards.splice(cards.indexOf(this), 1);
    this.el.remove();
    updateBatch();
  }
  render() {
    const size = this.file.size > 1048576 ? `${(this.file.size / 1048576).toLocaleString(t.locale, { maximumFractionDigits: 1 })} MB` : `${number(Math.max(1, this.file.size / 1024))} KB`;
    this.el.replaceChildren(
      h('div', { className: 'thumb' }, this.canvas ?? icon(this.waiting || this.state === 'unsupported' ? 'locked' : this.state === 'failed' ? 'warn' : 'ok')),
      h('div', {},
        h('div', { className: 'head' },
          h('div', {}, h('h2', {}, this.file.name), h('p', { className: 'meta' }, this.info ? `${t.pages(this.info.pages)}, ${size}` : size)),
          h('button', { className: 'quiet', type: 'button', onclick: () => this.close() }, t.remove)),
        this.body()));
  }
  body() {
    switch (this.state) {
      case 'reading': return h('p', { className: 'hint' }, t.reading);
      case 'failed': return h('ul', { className: 'findings' }, finding('warn', t[this.errorKey], ''));
      case 'unsupported': return h('ul', { className: 'findings' }, finding('locked', t.drm, t.drmSub(this.enc.filter)));
      case 'password': return this.passwordBody();
      default: return this.readyBody();
    }
  }
  passwordBody() {
    const input = h('input', { type: 'password', autocomplete: 'off', 'aria-label': t.password, placeholder: t.password });
    const err = h('p', { className: 'error', role: 'alert' });
    const go = (e) => {
      e.preventDefault();
      if (this.matches(input.value)) { this.cracker?.stop(); this.openWith(input.value); } else err.textContent = t.wrong;
    };
    return h('div', {},
      h('ul', { className: 'findings' }, finding('locked', t.needPassword, t.needPasswordSub(this.enc.method))),
      h('form', { className: 'row', onsubmit: go }, input, h('button', { type: 'submit' }, t.open),
        !this.recovering && h('button', { type: 'button', className: 'link', onclick: () => { this.recovering = true; this.render(); } }, t.forgot)),
      err,
      this.recovering && this.recoverPanel());
  }
  recoverPanel() {
    if (this.cracker) {
      this.bar = h('progress', { max: 1, value: 0 });
      this.stats = h('div', { className: 'stats' });
      queueMicrotask(() => this.paintProgress());
      return h('div', { className: 'recover' }, this.bar, this.stats, this.enc.R === 6 && h('p', { className: 'hint' }, t.slow),
        h('div', { className: 'row' }, h('button', { type: 'button', className: 'quiet', onclick: () => this.cracker?.stop() }, t.stop)));
    }
    const f = this.form;
    const field = (label, hint, control) => h('label', { className: 'field' }, h('span', {}, label), control, hint && h('small', {}, hint));
    const text = (key, extra = {}) => h('input', { type: 'text', value: f[key], autocomplete: 'off', spellcheck: false, oninput: (e) => { f[key] = e.target.value; }, ...extra });
    const check = (key, label) => h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: f[key], onchange: (e) => { f[key] = e.target.checked; } }), label);
    const panes = {
      quick: () => [h('p', { className: 'hint' }, t.quickHelp)],
      clues: () => [field(t.words, t.wordsHint, text('words')), field(t.numbers, t.numbersHint, text('numbers'))],
      mask: () => [field(t.mask, t.maskHint, text('mask', { className: 'mono', placeholder: 'Ali?d{4}' }))],
      file: () => [field(f.list ? `${t.file}: ${f.list.name}` : t.file, null, h('input', { type: 'file', accept: '.txt,.lst,.dic,text/plain', onchange: (e) => { f.list = e.target.files[0] ?? null; } })), check('variants', t.variants)],
    };
    const hash = toHash(this.enc);
    return h('form', { className: 'recover', onsubmit: (e) => { e.preventDefault(); this.search(); } },
      h('div', { className: 'tabs', role: 'tablist' }, Object.entries(t.tabs).map(([k, label]) => h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(this.tab === k), onclick: () => { this.tab = k; this.message = null; this.render(); } }, label))),
      panes[this.tab](),
      check('both', t.both),
      this.enc.R === 6 && h('p', { className: 'hint' }, t.slow),
      h('div', { className: 'row' }, h('button', { type: 'submit' }, t.start)),
      this.message && h('p', { className: this.message.error ? 'error' : 'hint', role: 'status' }, this.message.error ?? this.message.text),
      h('details', {}, h('summary', {}, t.hash), h('p', { className: 'hint' }, t.hashHint),
        h('textarea', { readOnly: true, rows: 3, className: 'mono', value: hash }), this.copyButton(hash)));
  }
  copyButton(text) {
    return h('button', { type: 'button', className: 'quiet', onclick: async (e) => {
      const b = e.currentTarget;
      await navigator.clipboard.writeText(text);
      b.textContent = t.copied;
    } }, t.copy);
  }
  readyBody() {
    const i = this.info, list = [];
    if (this.enc) {
      const denied = deniedPermissions(this.enc).map((k) => t.perms[k]);
      list.push(denied.length ? finding('locked', t.restricted, t.restrictedSub(new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(denied)))
        : finding('locked', t.encryptedOnly, t.encryptedOnlySub(this.enc.method)));
    }
    if (i?.readOnlyFields) list.push(finding('locked', t.readOnly(i.readOnlyFields), t.readOnlySub));
    if (i?.lockedAnnotations) list.push(finding('locked', t.annots(i.lockedAnnotations), t.annotsSub));
    if (i?.signatures) list.push(finding('warn', t.signed, t.signedSub));
    if (i?.xfa) list.push(finding('warn', t.xfa, t.xfaSub));
    if (this.scanned) list.push(finding('warn', t.scanned, t.scannedSub));
    if (!i) list.push(finding('warn', t.partial, t.partialSub));
    if (!list.length) list.push(finding('ok', t.clean, t.cleanSub));
    const pw = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': t.password, placeholder: t.password, required: true });
    return h('div', {},
      this.found && h('div', { className: 'found' }, h('div', {}, t.found), h('div', { className: 'row' }, h('code', {}, this.found), this.copyButton(this.found))),
      h('ul', { className: 'findings' }, list),
      i?.signatures ? h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: !!this.dropSig, onchange: (e) => { this.dropSig = e.target.checked; this.render(); updateBatch(); } }), t.signedOk) : null,
      this.hasLocks && h('div', { className: 'row' }, h('button', { type: 'button', disabled: this.busy || !this.unlockable, onclick: () => this.unlock() }, this.busy ? t.working : t.unlock),
        this.savedAs && h('span', { className: 'good', role: 'status' }, t.saved(this.savedAs))),
      this.error && h('p', { className: 'error', role: 'alert' }, this.error),
      h('details', {}, h('summary', {}, t.protect), h('p', { className: 'hint' }, t.protectHint),
        h('form', { className: 'row', onsubmit: async (e) => {
          e.preventDefault();
          const b = e.submitter;
          b.disabled = true;
          try { download(await protect(this.plain, pw.value), this.file.name.replace(/\.pdf$/i, '') + (t.locale === 'tr' ? '-sifreli.pdf' : '-protected.pdf')); }
          catch (err) { this.error = err.message; this.render(); }
          b.disabled = false;
        } }, pw, h('button', { type: 'submit', className: 'quiet' }, t.protectBtn))));
  }
}

function updateBatch() {
  const ready = cards.filter((c) => c.unlockable);
  $('batch').hidden = ready.length < 2;
  $('batch').replaceChildren(h('button', { type: 'button', onclick: async () => { for (const c of ready) await c.unlock(); } }, t.unlockAll(ready.length)));
}
function add(files) {
  for (const f of files) {
    const c = new Card(f);
    cards.push(c);
    $('cards').append(c.el);
    c.load();
  }
}
function translate() {
  document.documentElement.lang = t.locale;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t];
  $('lang').textContent = t.lang;
  for (const c of cards) c.render();
  updateBatch();
}

$('lang').addEventListener('click', () => { toggleLanguage(); translate(); });
$('file').addEventListener('change', (e) => { add(e.target.files); e.target.value = ''; });
const drop = $('drop');
addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add(e.dataTransfer.files); });
translate();
