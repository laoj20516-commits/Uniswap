import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { packages } = require('../package-lock.json');
const pins = {
  '@tronweb3/tronwallet-adapter-walletconnect': '3.1.0',
  '@tronweb3/walletconnect-tron': '4.0.3',
  '@reown/appkit': '1.8.20',
  '@walletconnect/sign-client': '2.23.9',
  '@walletconnect/universal-provider': '2.23.9',
  tronweb: '6.5.2',
};
const walletCliPackage = '@tron-walletcli/wallet-cli';
const walletCliPin = '4.16.0';

function installedDependency(name, from) {
  const entry = from.resolve(name);
  let current = path.dirname(entry);
  while (current !== path.dirname(current)) {
    const file = path.join(current, 'package.json');
    if (fs.existsSync(file)) {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (pkg.name === name) return { version: pkg.version, resolve: createRequire(file) };
    }
    current = path.dirname(current);
  }
  throw Error('Cannot find installed manifest for ' + name);
}

export function assertWalletBundleSdk() {
  const check = (name, from, expected = pins[name]) => {
    const dependency = installedDependency(name, from);
    if (dependency.version !== expected) throw Error(name + ' must resolve to ' + expected);
    return dependency.resolve;
  };
  const adapter = check('@tronweb3/tronwallet-adapter-walletconnect', require);
  const tron = check('@tronweb3/walletconnect-tron', adapter);
  const appkit = check('@reown/appkit', tron);
  const provider = check('@walletconnect/universal-provider', tron);
  check('@walletconnect/sign-client', provider);
  check('@walletconnect/sign-client', require);
  const appKitProvider = check('@walletconnect/universal-provider', appkit, '2.23.7');
  check('@walletconnect/sign-client', appKitProvider, '2.23.7');
}

export function walletSdkCatalog() {
  const valid = Object.entries(pins).every(([name, version]) => packages['node_modules/' + name]?.version === version)
    && packages['node_modules/@reown/appkit']?.dependencies?.['@walletconnect/universal-provider'] === '2.23.7';
  const cliVersion = packages['node_modules/' + walletCliPackage]?.version ?? null;
  return {
    ready: valid,
    interface: 'reown-appkit',
    network: 'Nile',
    packages: { ...pins, ...(cliVersion === walletCliPin ? { [walletCliPackage]: cliVersion } : {}) },
    walletCli: { version: cliVersion, matchesPin: cliVersion === walletCliPin },
    appKitUniversalProvider: '2.23.7',
  };
}
