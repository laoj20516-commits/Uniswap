export {Buffer} from 'buffer';

const global = globalThis;

// Browser-shaped: no versions.node, so libraries that sniff for Node keep their browser branches.
const process = {
  env: {NODE_ENV: 'production'},
  browser: true,
  version: '',
  versions: {},
  platform: 'browser',
  argv: [],
  cwd: () => '/',
  nextTick: (callback, ...args) => queueMicrotask(() => callback(...args)),
};

export {global, process};
