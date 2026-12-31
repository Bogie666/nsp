import { Buffer as NodeBuffer } from 'buffer';
const B = NodeBuffer;
if (!globalThis.Buffer) globalThis.Buffer = B;
if (!globalThis.process) {
  globalThis.process = {
    env: { NODE_ENV: 'production' },
    browser: true,
    versions: {},
    version: '',
    nextTick: (fn, ...args) => setTimeout(() => fn(...args), 0),
  };
}
export { B as Buffer };
