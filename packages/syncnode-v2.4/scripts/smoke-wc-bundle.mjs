/**
 * Smoke-load the WC browser bundle under Node with only browser-like globals
 * (no Node process/Buffer on globalThis) to catch missing shims.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import fs from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'web/v25/vendor/walletconnect-adapter.bundle.js');
const code = fs.readFileSync(file, 'utf8');

// Strip Node globals from the sandbox so free process/Buffer must come from the bundle shim.
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  queueMicrotask,
  crypto,
  TextEncoder,
  TextDecoder,
  URL,
  URLSearchParams,
  atob,
  btoa,
  fetch,
  WebSocket,
  Event,
  EventTarget,
  AbortController,
  localStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  },
  sessionStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  },
  navigator: { userAgent: 'SyncNodeSmoke/1.0' },
  location: { href: 'https://syncnode.tail99c1b6.ts.net:8443/workflow/', origin: 'https://syncnode.tail99c1b6.ts.net:8443' },
  document: { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null },
  window: null,
  self: null,
  globalThis: null,
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;

const context = vm.createContext(sandbox);
const moduleUrl = pathToFileURL(file).href;

// Node's vm.SourceTextModule can evaluate ESM if available.
const { SourceTextModule, SyntheticModule } = await import('node:vm');
const linker = async (specifier, referencingModule) => {
  throw new Error('unexpected import: ' + specifier);
};
const mod = new SourceTextModule(code, {
  context,
  identifier: moduleUrl,
  initializeImportMeta(meta) {
    meta.url = moduleUrl;
  },
});
await mod.link(linker);
await mod.evaluate();
const ns = mod.namespace;
if (typeof ns.WalletConnectAdapter !== 'function') {
  console.error('FAIL: WalletConnectAdapter missing', Object.keys(ns));
  process.exit(1);
}
console.log('OK WalletConnectAdapter', typeof ns.WalletConnectAdapter);
