// Spreads a plan (a list of candidate sources) over one worker per CPU core.
import { createSource } from './sources.js';

let engine;
export const loadEngine = () => (engine ??= fetch(new URL('./engine.wasm', import.meta.url))
  .then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)));

export const defaultThreads = () => Math.max(1, (navigator.hardwareConcurrency || 4) - 1);
const CHUNK_MS = 250;

export class Cracker {
  /** @param resume {{stage: number, done: number}} where an earlier run stopped */
  constructor({ enc, plan, both = false, threads = defaultThreads(), resume = null, onProgress = () => {} }) {
    Object.assign(this, { enc, plan, both, threads, onProgress });
    this.sizes = plan.map((s) => createSource(s).size);
    this.total = this.sizes.reduce((a, b) => a + b, 0);
    this.position = resume ?? { stage: 0, done: 0 };
    this.base = (this.sizes.slice(0, this.position.stage).reduce((a, b) => a + b, 0) + this.position.done) / this.total;
    this.tried = 0;
    this.workers = [];
  }
  stop() {
    this.stopped = true;
    for (const w of this.workers) w.terminate();
    this.finishStage?.(null);
  }
  /** @returns the password, or null when the plan is exhausted or stopped. */
  async run() {
    const module = await loadEngine();
    if (this.stopped) return null;
    this.started = performance.now();
    this.workers = Array.from({ length: this.threads }, () => {
      const w = new Worker(new URL('./crack-worker.js', import.meta.url), { type: 'module' });
      w.postMessage({ type: 'init', engine: module, enc: this.enc, both: this.both });
      return w;
    });
    try {
      for (let i = this.position.stage; i < this.plan.length; i++) {
        const hit = await this.runStage(i, i === this.position.stage ? this.position.done : 0);
        if (hit !== null || this.stopped) return hit;
      }
      return null;
    } finally {
      for (const w of this.workers) w.terminate();
    }
  }
  runStage(index, from) {
    const spec = this.plan[index], size = this.sizes[index];
    const before = this.sizes.slice(0, index).reduce((a, b) => a + b, 0);
    this.position = { stage: index, done: from };
    let next = from;
    // Every worker's current start. The smallest one marks what is surely finished.
    const active = new Map();
    return new Promise((resolve, reject) => {
      this.finishStage = resolve;
      const feed = (w) => {
        if (next >= size) {
          active.delete(w);
          if (active.size === 0) resolve(null);
          return;
        }
        const start = next;
        next = Math.min(size, start + w.chunk);
        w.end = next;
        active.set(w, start);
        w.postMessage({ type: 'scan', start, end: next });
      };
      for (const w of this.workers) {
        w.chunk = spec.type === 'file' ? 2048 : this.enc.R === 6 ? 16 : 1000;
        w.onerror = (e) => reject(new Error(e.message || 'worker failed'));
        w.onmessage = ({ data }) => {
          if (data.error) { reject(new Error(data.error)); return; }
          this.tried += data.tried;
          if (data.hit !== null) { resolve(data.hit); return; }
          const units = w.end - data.start;
          w.chunk = Math.max(1, Math.round(Math.min(w.chunk * 8, units * CHUNK_MS / Math.max(data.ms, 0.5))));
          active.set(w, Infinity);
          feed(w);
          this.position = { stage: index, done: Math.min(next, ...active.values()) };
          const seconds = (performance.now() - this.started) / 1000;
          this.onProgress({ fraction: (before + this.position.done) / this.total, tried: this.tried,
            rate: this.tried / seconds, spec, position: this.position });
        };
        w.postMessage({ type: 'stage', spec });
      }
      for (const w of this.workers) feed(w);
    });
  }
}
