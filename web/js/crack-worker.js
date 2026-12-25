import { Verifier } from './verifier.js';
import { createSource } from './sources.js';
let verifier, source;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      verifier = await Verifier.create(data.engine, data.enc);
      verifier.both = data.both;
    } else if (data.type === 'stage') {
      source = createSource(data.spec);
    } else {
      const t = performance.now(), before = verifier.count;
      const hit = await source.scan(data.start, data.end, verifier);
      self.postMessage({ hit, start: data.start, ms: performance.now() - t, tried: verifier.count - before });
    }
  } catch (e) {
    self.postMessage({ error: String(e?.message ?? e) });
  }
};
