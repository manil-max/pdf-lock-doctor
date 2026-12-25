// Runs one qpdf command, then the page throws this worker (and its memory) away.
/* global importScripts, Module */
importScripts('../vendor/qpdf.js');
self.onmessage = async ({ data: { args, input } }) => {
  const log = [];
  try {
    const m = await Module({
      locateFile: () => new URL('../vendor/qpdf.wasm', self.location.href).href,
      print: (s) => log.push(s), printErr: (s) => log.push(s),
    });
    m.FS.writeFile('/in.pdf', input);
    const code = m.callMain(args);
    let out = null;
    try { out = m.FS.readFile('/out.pdf'); } catch { /* qpdf failed before writing */ }
    // 0 is success and 3 is success with warnings.
    if ((code === 0 || code === 3) && out) self.postMessage({ out }, [out.buffer]);
    else self.postMessage({ error: log.join('\n') || `qpdf exited with ${code}` });
  } catch (e) {
    self.postMessage({ error: `${e?.message ?? e}\n${log.join('\n')}` });
  }
};
