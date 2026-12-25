function run(args, input) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./qpdf-worker.js', import.meta.url));
    const done = (fn, v) => { w.terminate(); fn(v); };
    w.onmessage = ({ data }) => (data.error ? done(reject, new Error(data.error)) : done(resolve, data.out));
    w.onerror = (e) => done(reject, new Error(e.message || 'qpdf worker failed'));
    w.postMessage({ args, input });
  });
}
export const decrypt = (bytes, password) =>
  run([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'], bytes);
/** Turns a signed file into an ordinary one; the signature stops being valid. */
export const dropSignatures = (bytes) => run(['--remove-restrictions', '/in.pdf', '/out.pdf'], bytes);
export const protect = (bytes, password) =>
  run(['--encrypt', `--user-password=${password}`, `--owner-password=${password}`, '--bits=256', '--', '/in.pdf', '/out.pdf'], bytes);
