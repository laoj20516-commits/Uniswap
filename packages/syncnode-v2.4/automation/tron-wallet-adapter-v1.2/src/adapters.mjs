import {TronLinkAdapter} from '@tronweb3/tronwallet-adapter-tronlink';
import {OkxWalletAdapter} from '@tronweb3/tronwallet-adapter-okxwallet';
import {BitKeepAdapter} from '@tronweb3/tronwallet-adapter-bitkeep';
import {TokenPocketAdapter} from '@tronweb3/tronwallet-adapter-tokenpocket';
import {BybitWalletAdapter} from '@tronweb3/tronwallet-adapter-bybit';
import {GateWalletAdapter} from '@tronweb3/tronwallet-adapter-gatewallet';
import {ImTokenAdapter} from '@tronweb3/tronwallet-adapter-imtoken';
import {LedgerAdapter} from '@tronweb3/tronwallet-adapter-ledger';
import {WalletConnectAdapter} from '@tronweb3/tronwallet-adapter-walletconnect';

export const directory = Object.freeze([
  ['TronLink', '浏览器扩展 / 钱包内浏览器'],
  ['OKX Wallet', '浏览器注入'],
  ['Bitget Wallet', '浏览器注入'],
  ['TokenPocket', '浏览器注入'],
  ['Bybit Wallet', '浏览器注入'],
  ['GateWallet', '浏览器注入'],
  ['imToken', '钱包内浏览器'],
  ['WalletConnect', '跨设备配对'],
  ['Ledger', '桌面 WebHID'],
]);

export function createAdapters(network, projectId) {
  const available = [new TronLinkAdapter(), new OkxWalletAdapter(), new BitKeepAdapter(),
    new TokenPocketAdapter(), new BybitWalletAdapter(), new GateWalletAdapter(), new ImTokenAdapter()];
  if (globalThis.navigator?.hid) available.push(new LedgerAdapter());
  if (/^[a-f0-9]{32}$/i.test(projectId || '')) {
    available.push(new WalletConnectAdapter({network, enableAnalytics: false,
      options: {projectId, metadata: {name: 'SyncNode TRON', description: 'TRON account connection',
        url: location.origin, icons: []}}}));
  }
  return available;
}
