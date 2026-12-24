import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// The page's node_modules predates the engine merge; @tronlink/core's pinned dependency graph lives in the
// upstream pnpm install, so engine imports resolve there. tronweb stays shared with the page.
export const upstreamRoot = path.resolve(here, '../../../sync-node-tron/upstream/tronlink/tronlink-extension-core');
const upstreamModules = path.join(upstreamRoot, 'node_modules') + path.sep;
const bleVendorRoot = path.join(here, 'vendor', 'ledger-ble');
const bleVendorModules = path.join(bleVendorRoot, 'node_modules') + path.sep;
const ledgerTransport = path.join(here, 'src', 'ledger-transport.mjs');
const engineDirs = ['base_wallet', 'evm_wallet', 'tron_wallet', 'utils', 'userStatistics']
  .map(dir => path.join(here, 'src', dir) + path.sep);
const sharedWithPage = new Set(['tronweb']);
const builtins = {
  stream: ['stream-browserify', upstreamRoot],
  crypto: ['crypto-browserify', upstreamRoot],
  assert: ['assert/', upstreamRoot],
  util: ['util/', upstreamRoot],
  buffer: ['buffer/', upstreamRoot],
  events: ['events/', here],
  http: ['stream-http', upstreamRoot],
  https: ['https-browserify', upstreamRoot],
  zlib: ['browserify-zlib', upstreamRoot],
};

const fromEngine = importer => engineDirs.some(dir => importer.startsWith(dir));
const fromUpstream = importer => importer.startsWith(upstreamModules) || importer.startsWith(bleVendorModules) ||
  importer.includes(path.sep + '.pnpm' + path.sep);

export const engineDependencies = {
  name: 'tronlink-core-dependencies',
  setup(build) {
    build.onResolve({filter: /^[^./]/}, args => {
      if (args.pluginData?.redirected || !args.importer) return undefined;
      const redirect = (target, resolveDir) => build.resolve(target, {kind: args.kind, resolveDir, pluginData: {redirected: true}});
      const name = args.path.replace(/^node:/, '');
      if (Object.hasOwn(builtins, name) && (fromEngine(args.importer) || fromUpstream(args.importer))) {
        const [target, resolveDir] = builtins[name];
        return redirect(target, resolveDir);
      }
      if (args.importer === ledgerTransport) {
        return redirect(args.path, args.path === '@ledgerhq/hw-transport-web-ble' ? bleVendorRoot : upstreamRoot);
      }
      if (!fromEngine(args.importer) || sharedWithPage.has(args.path) || args.path.startsWith('node:')) return undefined;
      if (args.path === '@ledgerhq/hw-transport-webhid') return {path: ledgerTransport};
      return redirect(args.path, upstreamRoot);
    });
  },
};
