const en = {
  title: 'Why is this PDF locked?',
  lead: 'Drop a file to see what is blocking editing, copying or printing, and clear it. If you forgot the password, give it a few clues and let it search.',
  drop: 'Drop PDFs here, or click to choose',
  dropHint: 'Files stay on this device. Nothing is uploaded.',
  legal: 'For your own files, or files you have permission to unlock.',
  privacy: 'The page’s security policy blocks it from sending data to any other server.',
  reading: 'Reading the file…', remove: 'Close', pages: (n) => `${n} ${n === 1 ? 'page' : 'pages'}`,
  notPdf: 'This does not look like a PDF.',
  broken: 'The file could not be opened. It may be damaged.',
  needPassword: 'Needs a password to open',
  needPasswordSub: (m) => `The contents are encrypted with ${m}, so they cannot be read without the password.`,
  drm: 'Protected by a rights-management system',
  drmSub: (f) => `This file uses "${f}", not a normal PDF password. This tool does not handle those files.`,
  restricted: 'Restrictions set by the author',
  restrictedSub: (list) => `Not allowed: ${list}. The file opens without a password, so these can be cleared right away.`,
  encryptedOnly: 'Encrypted', encryptedOnlySub: (m) => `Encrypted with ${m}. The copy you download will not be.`,
  perms: { print: 'printing', modify: 'editing', copy: 'copying text', annotate: 'commenting', fill: 'filling in forms', assemble: 'rearranging pages', printHigh: 'high-quality printing' },
  readOnly: (n) => `${n} read-only form ${n === 1 ? 'field' : 'fields'}`, readOnlySub: 'These will become fillable.',
  annots: (n) => `${n} locked ${n === 1 ? 'comment' : 'comments'}`, annotsSub: 'These will become movable and deletable.',
  signed: 'Digitally signed',
  signedSub: 'Any change to a signed file breaks its signature.',
  signedOk: 'Remove the signature. I understand the copy will no longer be a signed document.',
  xfa: 'Adobe XFA form', xfaSub: 'Some of its locks live in Adobe’s own form format, which this tool does not change.',
  scanned: 'Scanned pages', scannedSub: 'The pages are pictures, so there is no text to edit. Run it through an OCR program first.',
  clean: 'No locks found', cleanSub: 'Nothing in the file stops you from editing it. If you still cannot, use a PDF editor rather than a viewer.',
  partial: 'Form and signature check failed', partialSub: 'The password lock can still be removed.',
  unlock: 'Unlock and download', unlockAll: (n) => `Unlock and download all ${n}`,
  working: 'Working…', saved: (n) => `Saved as ${n}`,
  password: 'Password', open: 'Open', wrong: 'That is not the password.', forgot: 'I forgot it',
  tabs: { quick: 'Common passwords', clues: 'Clues', mask: 'Pattern', file: 'Word list' },
  quickHelp: 'Tries well-known passwords, every number up to 6 digits and every date since 1940.',
  words: 'Words you might have used', wordsHint: 'Names, places, teams, pets. Separate with commas.',
  numbers: 'Numbers and dates', numbersHint: 'Birthdays, years, plate codes. For example 15.03.1998, 34',
  mask: 'Pattern', maskHint: '?d digit, ?l lowercase, ?u uppercase, ?s symbol, ?a any, [abc] one of these, {2,4} repeat. Ali?d{4} tries Ali0000 to Ali9999.',
  file: 'Word list (.txt, one password per line)', variants: 'Also try variations such as Word1 and WORD123',
  both: 'Also check the owner password (about half the speed)',
  start: 'Start searching', stop: 'Stop',
  badMask: 'That pattern is not valid.', tooBig: 'That pattern has too many combinations to finish.', needClue: 'Enter at least one word or number.', needFile: 'Choose a word list.',
  tried: (n) => `${n} tried`, rate: (n) => `${n} per second`, left: (t) => `up to ${t} left`,
  exhausted: 'Not found. Try more clues or a wider pattern.', stopped: 'Stopped. Start the same search on this file again and it continues from here, even after closing the page.',
  slow: 'This file uses the strongest PDF encryption, so the search is slow. Precise clues matter most.',
  found: 'Password found', copy: 'Copy', copied: 'Copied',
  hash: 'Use a graphics card instead', hashHint: 'Copy this line into hashcat or John the Ripper. It contains no part of the document.',
  protect: 'Add a password instead', protectBtn: 'Protect and download', protectHint: 'Encrypts a copy with AES-256. There is no way back in if you lose the password.',
  time: { s: 's', m: 'min', h: 'h', d: 'days', y: 'years', long: 'more than 1,000 years' },
  lang: 'Türkçe', locale: 'en',
};
const tr = {
  title: 'Bu PDF neden kilitli?',
  lead: 'Dosyayı bırak; düzenlemeyi, kopyalamayı ya da yazdırmayı neyin engellediğini gör ve kaldır. Şifreyi unuttuysan birkaç ipucu ver, senin için arasın.',
  drop: 'PDF’leri buraya bırak ya da tıklayıp seç',
  dropHint: 'Dosyalar bu cihazda kalır. Hiçbir yere yüklenmez.',
  legal: 'Kendi dosyaların ya da kilidini açmaya izinli olduğun dosyalar için.',
  privacy: 'Sayfanın güvenlik politikası, başka bir sunucuya veri göndermesini engeller.',
  reading: 'Dosya okunuyor…', remove: 'Kapat', pages: (n) => `${n} sayfa`,
  notPdf: 'Bu bir PDF gibi görünmüyor.',
  broken: 'Dosya açılamadı. Bozuk olabilir.',
  needPassword: 'Açmak için şifre gerekiyor',
  needPasswordSub: (m) => `İçerik ${m} ile şifrelenmiş, şifre olmadan okunamaz.`,
  drm: 'Hak yönetimi (DRM) sistemiyle korunuyor',
  drmSub: (f) => `Bu dosya normal PDF şifresi değil, "${f}" kullanıyor. Bu araç o dosyalarla ilgilenmez.`,
  restricted: 'Hazırlayanın koyduğu kısıtlar',
  restrictedSub: (list) => `İzin verilmeyen: ${list}. Dosya şifresiz açıldığı için bunlar hemen kaldırılabilir.`,
  encryptedOnly: 'Şifrelenmiş', encryptedOnlySub: (m) => `${m} ile şifrelenmiş. İndireceğin kopya şifresiz olacak.`,
  perms: { print: 'yazdırma', modify: 'düzenleme', copy: 'metin kopyalama', annotate: 'yorum ekleme', fill: 'form doldurma', assemble: 'sayfa düzenleme', printHigh: 'yüksek kaliteli yazdırma' },
  readOnly: (n) => `${n} salt okunur form alanı`, readOnlySub: 'Doldurulabilir hâle gelecek.',
  annots: (n) => `${n} kilitli yorum`, annotsSub: 'Taşınabilir ve silinebilir hâle gelecek.',
  signed: 'Dijital imzalı',
  signedSub: 'İmzalı dosyada yapılan her değişiklik imzayı bozar.',
  signedOk: 'İmzayı kaldır. Kopyanın artık imzalı belge sayılmayacağını biliyorum.',
  xfa: 'Adobe XFA formu', xfaSub: 'Kilitlerin bir kısmı Adobe’nin kendi form biçiminde duruyor; bu araç onları değiştirmez.',
  scanned: 'Taranmış sayfalar', scannedSub: 'Sayfalar resim olduğu için düzenlenecek metin yok. Önce bir OCR programından geçir.',
  clean: 'Kilit bulunamadı', cleanSub: 'Dosyada düzenlemeyi engelleyen bir şey yok. Yine de düzenleyemiyorsan görüntüleyici yerine bir PDF düzenleyici kullan.',
  partial: 'Form ve imza kontrolü yapılamadı', partialSub: 'Şifre kilidi yine de kaldırılabilir.',
  unlock: 'Kilidi aç ve indir', unlockAll: (n) => `${n} dosyanın hepsini aç ve indir`,
  working: 'Çalışıyor…', saved: (n) => `${n} adıyla kaydedildi`,
  password: 'Şifre', open: 'Aç', wrong: 'Şifre bu değil.', forgot: 'Şifreyi unuttum',
  tabs: { quick: 'Yaygın şifreler', clues: 'İpuçları', mask: 'Kalıp', file: 'Kelime listesi' },
  quickHelp: 'Bilinen şifreleri, 6 haneye kadar bütün sayıları ve 1940’tan beri bütün tarihleri dener.',
  words: 'Kullanmış olabileceğin kelimeler', wordsHint: 'İsim, yer, takım, evcil hayvan. Virgülle ayır.',
  numbers: 'Sayılar ve tarihler', numbersHint: 'Doğum günü, yıl, plaka. Örneğin 15.03.1998, 34',
  mask: 'Kalıp', maskHint: '?d rakam, ?l küçük harf, ?u büyük harf, ?s simge, ?a hepsi, [abc] bunlardan biri, {2,4} tekrar. Ali?d{4}, Ali0000 ile Ali9999 arasını dener.',
  file: 'Kelime listesi (.txt, her satırda bir şifre)', variants: 'Kelime1, KELİME123 gibi türevleri de dene',
  both: 'Sahip şifresini de dene (hız yarıya iner)',
  start: 'Aramayı başlat', stop: 'Durdur',
  badMask: 'Bu kalıp geçerli değil.', tooBig: 'Bu kalıptaki olasılık sayısı bitirilemeyecek kadar çok.', needClue: 'En az bir kelime ya da sayı yaz.', needFile: 'Bir kelime listesi seç.',
  tried: (n) => `${n} denendi`, rate: (n) => `saniyede ${n}`, left: (t) => `en fazla ${t} kaldı`,
  exhausted: 'Bulunamadı. Daha çok ipucu ya da daha geniş bir kalıp dene.', stopped: 'Durduruldu. Aynı dosyada aynı aramayı yeniden başlatırsan buradan devam eder, sayfayı kapatmış olsan bile.',
  slow: 'Bu dosyada en güçlü PDF şifrelemesi var, arama yavaş ilerler. En çok net ipuçları işe yarar.',
  found: 'Şifre bulundu', copy: 'Kopyala', copied: 'Kopyalandı',
  hash: 'Ekran kartıyla dene', hashHint: 'Bu satırı hashcat ya da John the Ripper’a ver. Belgenin içeriğinden bir şey taşımaz.',
  protect: 'Tersine, şifre koy', protectBtn: 'Şifrele ve indir', protectHint: 'Kopyayı AES-256 ile şifreler. Şifreyi kaybedersen geri dönüş yok.',
  time: { s: 'sn', m: 'dk', h: 'saat', d: 'gün', y: 'yıl', long: '1.000 yıldan fazla' },
  lang: 'English', locale: 'tr',
};
const all = { en, tr };
let current = null;
try { current = localStorage.getItem('pld-lang'); } catch { /* storage blocked */ }
if (!all[current]) current = navigator.language?.startsWith('tr') ? 'tr' : 'en';
export let t = all[current];
export function toggleLanguage() {
  current = current === 'tr' ? 'en' : 'tr';
  t = all[current];
  try { localStorage.setItem('pld-lang', current); } catch { /* storage blocked */ }
}
export const number = (n) => Math.round(n).toLocaleString(t.locale);
export function duration(s) {
  const u = t.time;
  if (s < 60) return `${Math.max(1, Math.round(s))} ${u.s}`;
  if (s < 3600) return `${Math.round(s / 60)} ${u.m}`;
  if (s < 86400) return `${(s / 3600).toLocaleString(t.locale, { maximumFractionDigits: 1 })} ${u.h}`;
  if (s < 86400 * 365) return `${number(s / 86400)} ${u.d}`;
  return s < 86400 * 365000 ? `${number(s / 86400 / 365)} ${u.y}` : u.long;
}
