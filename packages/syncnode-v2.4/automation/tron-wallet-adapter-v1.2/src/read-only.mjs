export const networks = Object.freeze({
  Mainnet: Object.freeze({chain: '0x2b6653dc', rpc: 'https://api.trongrid.io'}),
  Nile: Object.freeze({chain: '0xcd8690dc', rpc: 'https://nile.trongrid.io'}),
});

export function assessConnection({connected, address, walletNetwork, selectedNetwork}, isAddress) {
  if (!connected) return 'disconnected';
  if (typeof address !== 'string' || !isAddress(address)) return 'invalid-account';
  const intended = Object.hasOwn(networks, selectedNetwork) && networks[selectedNetwork];
  const chain = walletNetwork?.chainId?.toLowerCase?.();
  if (!intended || !chain) return 'network-unconfirmed';
  return chain === intended.chain ? 'verified' : 'network-mismatch';
}

function formatSun(value) {
  if (value === undefined) value = 0;
  if (!(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) &&
      !(typeof value === 'string' && /^\d{1,30}$/.test(value))) throw Error('余额精度无法确认');
  const amount = BigInt(value);
  const decimal = (amount % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return (amount / 1_000_000n).toString() + (decimal ? '.' + decimal : '');
}

export async function readPublicAccount({rpc, profile, address, toHex}) {
  const genesis = await rpc.getBlockByNumber(0);
  const id = genesis?.blockID;
  if (typeof id !== 'string' || !/^[\da-f]{64}$/i.test(id) || '0x' + id.slice(-8).toLowerCase() !== profile.chain) {
    throw Error('RPC 网络校验失败');
  }
  const account = await rpc.getAccount(address);
  if (account && Object.keys(account).length === 0) return {active: false, trx: '0', sun: '0'};
  if (typeof account?.address !== 'string' || toHex(account.address).toLowerCase() !== toHex(address).toLowerCase()) {
    throw Error('RPC 返回的账户与已连接钱包不一致');
  }
  const trx = formatSun(account.balance);
  return {active: true, trx, sun: BigInt(account.balance ?? 0).toString()};
}

export function connectionMessage(error) {
  const code = Number(error?.code ?? error?.cause?.code ?? error?.error?.code);
  if ([5100, 5101, 5102, 5103, 5104].includes(code)) return '钱包不支持所请求的网络或会话权限。';
  if ([4001, 5000].includes(code) || error?.message === 'The user rejected connection.') return '持有人拒绝了连接请求。';
  if (error?.name === 'WalletNotFoundError') return '未检测到所选钱包。请使用支持该钱包的浏览器环境。';
  if (error?.name === 'WalletWindowClosedError') return '钱包连接界面已关闭。';
  return '钱包连接未完成。请检查钱包状态后重试。';
}
