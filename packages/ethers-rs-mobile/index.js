import init, { generate_wallet, sign_message } from './pkg/ethers.js';
import wasm from './pkg/ethers_bg.wasm';
import WalletConnectClient from '@walletconnect/sign-client';

let initialized = false;
let wcClient = null;
let wcSession = null;

export async function initWasm() {
  if (!initialized) {
    await init(wasm);
    initialized = true;
  }
}

export async function createWallet() {
  await initWasm();
  return JSON.parse(generate_wallet());
}

export async function sign(msg, privateKey) {
  await initWasm();
  return sign_message(privateKey, msg);
}

// WalletConnect v2 多链、事件监听、交易签名
export async function connectWallet({ projectId, relayProvider, metadata, chains = ['eip155:1'], methods = ['eth_sign', 'personal_sign', 'eth_signTypedData', 'eth_sendTransaction'], events = ['accountsChanged', 'chainChanged', 'connect', 'disconnect'], onEvent } = {}) {
  if (!projectId) throw new Error('WalletConnect projectId 必填');
  wcClient = await WalletConnectClient.init({
    relayProvider: relayProvider || 'wss://relay.walletconnect.com',
    projectId,
    metadata: metadata || {
      name: 'ethers-rs-mobile',
      description: 'WASM SDK',
      url: 'https://your-app-url',
      icons: []
    }
  });
  wcSession = await wcClient.connect({
    requiredNamespaces: {
      eip155: {
        methods,
        chains,
        events
      }
    }
  });
  // 事件监听
  if (onEvent) {
    events.forEach(evt => wcClient.on(evt, onEvent));
  }
  return wcSession;
}

export async function disconnectWallet() {
  if (wcClient && wcSession) {
    await wcClient.disconnect({ topic: wcSession.topic, reason: { code: 6000, message: 'User disconnected' } });
    wcSession = null;
  }
}

export async function signWithWalletConnect(msg, method = 'personal_sign', chainId = 'eip155:1') {
  if (!wcClient || !wcSession) throw new Error('WalletConnect not connected');
  const address = wcSession.namespaces.eip155.accounts[0].split(':')[2];
  const params = method === 'eth_sign' ? [address, msg] : [msg, address];
  const result = await wcClient.request({
    topic: wcSession.topic,
    chainId,
    request: {
      method,
      params
    }
  });
  return result;
}

export async function sendTransactionWithWalletConnect(tx, chainId = 'eip155:1') {
  if (!wcClient || !wcSession) throw new Error('WalletConnect not connected');
  const address = wcSession.namespaces.eip155.accounts[0].split(':')[2];
  const result = await wcClient.request({
    topic: wcSession.topic,
    chainId,
    request: {
      method: 'eth_sendTransaction',
      params: [{ from: address, ...tx }]
    }
  });
  return result;
}

// Re-export ethers v5–style utils so one package gives WASM + WalletConnect + utils
export * from '@laotl5342/ethers-lib-utils'
