import { assertNileWalletConnectSession, WALLETCONNECT_PROVIDER } from './walletconnect-nile.mjs';
import { isWalletScopeRejection } from './wallet-connection-status.mjs';

let adapter;

export function createWalletConnectionLock(setBusy) {
  let busy = false;
  return async run => {
    if (busy) return;
    busy = true;
    setBusy(true);
    try {
      return await run();
    } finally {
      busy = false;
      setBusy(false);
    }
  };
}

export function describeLaunchFailure(error) {
  if (isWalletScopeRejection(error)) return '钱包拒绝了 Nile 网络或请求权限。可返回钱包连接中心尝试 Mainnet 只读连接。';
  const code = error?.error?.code ?? error?.cause?.code ?? error?.code;
  const message = String(error?.message ?? '');
  if (error?.name === 'WalletWindowClosedError' || message === 'User closed the connection modal') {
    return '已关闭连接窗口，会话尚未确认。';
  }
  if ([4001, 5000].includes(code)) return '钱包拒绝了连接请求。';
  if (code === 8000 || /\b(?:expired|timeout|timed out)\b/i.test(message)) {
    return '等待钱包连接已超时。';
  }
  return '连接未完成。请检查钱包中的连接状态和 Nile 兼容性。';
}

export async function connectNativeWalletConnect({ onStatus = () => {} } = {}) {
  onStatus('正在读取官方钱包界面配置…');
  const response = await fetch('/api/walletconnect/config', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error('无法读取 WalletConnect 配置');
  const { enabled, projectId, sdk, metadata, relayUrl } = await response.json();
  if (!enabled || !projectId) throw Error('WalletConnect 尚未配置');
  if (sdk && (!sdk.ready || sdk.interface !== 'reown-appkit')) throw Error('官方钱包 SDK 版本未通过校验');
  const { WalletConnectAdapter } = await import('./vendor/walletconnect-adapter.bundle.js');
  adapter ??= new WalletConnectAdapter({
    network: 'Nile',
    options: { projectId, metadata, relayUrl },
    enableAnalytics: false,
    allWallets: 'SHOW',
    experimental_preferUniversalLinks: true,
  });
  let backgrounded = false;
  const observeVisibility = () => {
    if (document.hidden) backgrounded = true;
    else if (backgrounded) onStatus('已返回 SyncNode，正在等待钱包会话确认。');
  };
  onStatus('请在 AppKit 中选择钱包。若 iOS 询问是否打开应用，请在系统弹窗中选择。');
  document.addEventListener('visibilitychange', observeVisibility);
  let session;
  try {
    await adapter.connect();
    const status = await adapter.getConnectionStatus();
    if (!adapter.connected || status.address !== adapter.address) throw Error('WalletConnect session unavailable');
    session = await assertNileWalletConnectSession({ address: status.address });
  } catch (error) {
    const message = describeLaunchFailure(error);
    onStatus(message);
    throw Error(message);
  } finally {
    document.removeEventListener('visibilitychange', observeVisibility);
  }
  onStatus('WalletConnect 会话已连接 · Nile。');
  const unchanged = () => {
    if (!adapter.connected || adapter.address !== session.address) throw Error('钱包会话已改变，请重新连接');
  };
  return {
    owner: session.address,
    launchSource: 'appkit',
    providerName: WALLETCONNECT_PROVIDER,
    chainId: session.chainId,
    observeChanges(handler) {
      const accountsChanged = () => {
        if (adapter.address !== session.address) handler();
      };
      adapter.on('accountsChanged', accountsChanged);
      adapter.on('disconnect', handler);
      let listening = true;
      const recheckAfterReturn = async () => {
        if (document.hidden) return;
        const status = await adapter.getConnectionStatus();
        if (listening && status.address !== session.address) handler();
      };
      document.addEventListener('visibilitychange', recheckAfterReturn);
      return () => {
        listening = false;
        document.removeEventListener('visibilitychange', recheckAfterReturn);
        adapter.off('accountsChanged', accountsChanged);
        adapter.off('disconnect', handler);
      };
    },
    async signMessage(message) {
      unchanged();
      const signature = await adapter.signMessage(message);
      unchanged();
      return signature;
    },
    async signTransaction(transaction) {
      unchanged();
      const signed = await adapter.signTransaction(transaction);
      unchanged();
      return signed;
    },
  };
}
