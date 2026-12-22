/**
 * esbuild --inject shim for WalletConnect browser bundle.
 * Identifiers named `process` / `Buffer` / `global` replace free Node globals.
 */
import { Buffer as NodeBuffer } from 'buffer';

export const Buffer = NodeBuffer;
export const global = globalThis;
export const process = {
  browser: true,
  env: { NODE_ENV: 'production' },
  version: '',
  versions: { node: '' },
  platform: 'browser',
  nextTick: (fn, ...args) => queueMicrotask(() => fn(...args)),
};
