import { encodePassword } from './verifier.js';

function run(args, input) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./qpdf-worker.js', import.meta.url));
    const done = (fn, v) => { w.terminate(); fn(v); };
    w.onmessage = ({ data }) => (data.error ? done(reject, new Error(data.error)) : done(resolve, data.out));
    w.onerror = (e) => done(reject, new Error(e.message || 'qpdf worker failed'));
    w.postMessage({ args, input });
  });
}
// qpdf's command line takes the password as UTF-8, but for revisions below 5 the
// password is matched in PDFDocEncoding; emscripten's argv never carries those bytes,
// so a non-ASCII password (ç, ö, ü...) is rejected even when it is correct. Passing the
// exact bytes the verifier matched, as hex, keeps qpdf and the verifier in agreement.
const hexBytes = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
export function passwordArgs(password, R) {
  return password ? ['--password-mode=hex-bytes', `--password=${hexBytes(encodePassword(password, R))}`] : ['--password='];
}
export const decrypt = (bytes, password, R) =>
  run([...passwordArgs(password, R), '--decrypt', '/in.pdf', '/out.pdf'], bytes);
/** Turns a signed file into an ordinary one; the signature stops being valid. */
export const dropSignatures = (bytes) => run(['--remove-restrictions', '/in.pdf', '/out.pdf'], bytes);
export const protect = (bytes, password) =>
  run(['--encrypt', `--user-password=${password}`, `--owner-password=${password}`, '--bits=256', '--', '/in.pdf', '/out.pdf'], bytes);
