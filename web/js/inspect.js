// Looks inside an already decrypted PDF for the other things that make it "locked":
// read-only form fields, locked annotations, digital signatures and XFA forms.
import {
  PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef,
} from '../vendor/pdf-lib.esm.min.js';

const N = (s) => PDFName.of(s);
const FIELD_READONLY = 1;
const ANNOT_LOCKS = 64 | 128 | 512;                           // ReadOnly, Locked, LockedContents

const load = (bytes) => PDFDocument.load(bytes, { updateMetadata: false });

function* fields(doc) {
  const form = doc.catalog.lookup(N('AcroForm'));
  if (!(form instanceof PDFDict)) return;
  const seen = new Set();
  const stack = [[form.get(N('Fields')), null]];
  while (stack.length) {
    const [item, inherited] = stack.pop();
    if (item instanceof PDFRef) {
      if (seen.has(item.toString())) continue;                // damaged files can contain loops
      seen.add(item.toString());
    }
    const obj = item instanceof PDFRef ? doc.context.lookup(item) : item;
    if (obj instanceof PDFArray) {
      for (let i = 0; i < obj.size(); i++) stack.push([obj.get(i), inherited]);
    } else if (obj instanceof PDFDict) {
      const type = obj.lookup(N('FT')) ?? inherited;
      yield { dict: obj, type: type instanceof PDFName ? type.asString() : '' };
      const kids = obj.get(N('Kids'));
      if (kids) stack.push([kids, type]);
    }
  }
}

function* annotations(doc) {
  for (const page of doc.getPages()) {
    const list = page.node.lookup(N('Annots'));
    if (!(list instanceof PDFArray)) continue;
    for (let i = 0; i < list.size(); i++) {
      const a = list.lookup(i);
      if (a instanceof PDFDict) yield a;
    }
  }
}

const flags = (dict, key) => {
  const v = dict.lookup(N(key));
  return v instanceof PDFNumber ? v.asNumber() : 0;
};

export async function inspectDocument(bytes) {
  const doc = await load(bytes);
  let readOnlyFields = 0, totalFields = 0, signatures = 0, lockedAnnotations = 0;
  for (const { dict, type } of fields(doc)) {
    if (type === '/Sig') { if (dict.lookup(N('V'))) signatures++; continue; }
    if (type && dict.has(N('T'))) totalFields++;               // groups have no type
    if (flags(dict, 'Ff') & FIELD_READONLY) readOnlyFields++;
  }
  for (const a of annotations(doc)) {
    const sub = a.lookup(N('Subtype'));
    if (sub instanceof PDFName && sub.asString() === '/Widget') continue;
    if (flags(a, 'F') & ANNOT_LOCKS) lockedAnnotations++;
  }
  const form = doc.catalog.lookup(N('AcroForm'));
  return {
    pages: doc.getPageCount(), totalFields, readOnlyFields, signatures, lockedAnnotations,
    xfa: form instanceof PDFDict && form.has(N('XFA')),
  };
}

/** Clears read-only and locked flags. The page content is left untouched. */
export async function clearLocks(bytes) {
  const doc = await load(bytes);
  for (const { dict, type } of fields(doc)) {
    const ff = flags(dict, 'Ff');
    if (type !== '/Sig' && ff & FIELD_READONLY) dict.set(N('Ff'), PDFNumber.of(ff & ~FIELD_READONLY));
  }
  for (const a of annotations(doc)) {
    const f = flags(a, 'F');
    if (f & ANNOT_LOCKS) a.set(N('F'), PDFNumber.of(f & ~ANNOT_LOCKS));
  }
  return doc.save({ updateFieldAppearances: false });
}
