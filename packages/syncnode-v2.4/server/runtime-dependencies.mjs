import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);

export function loadRuntimeDependencyVersions() {
  const fromWalletConnect = createRequire(require.resolve('@walletconnect/jsonrpc-ws-connection'));
  const fromSelfsigned = createRequire(require.resolve('selfsigned'));
  fromWalletConnect('ws');
  fromSelfsigned('node-forge');
  return {
    ws: fromWalletConnect('ws/package.json').version,
    nodeForge: fromSelfsigned('node-forge/package.json').version,
  };
}
