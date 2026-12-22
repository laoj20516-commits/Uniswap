const networks = {Mainnet: 'tron:0x2b6653dc', Nile: 'tron:0xcd8690dc'};

export function walletConnectionEvidence(network, state, now = Date.now()) {
  const approval = state?.sessionApproval;
  const connected = Object.hasOwn(networks, network) && state?.status === 'connected' &&
    typeof state.address === 'string' && Boolean(state.address) &&
    approval?.chain === networks[network] && approval.address === state.address &&
    Number.isFinite(approval.expiresAt) && approval.expiresAt > now;
  return {
    launch: 'UNOBSERVED',
    chain: connected ? 'CHAIN_COMPATIBLE' : state?.failureReason === 'UNSUPPORTED_SCOPE' ? 'SCOPE_REJECTED' : 'UNVERIFIED',
    approval: connected ? 'SESSION_APPROVED' : 'UNVERIFIED',
    session: connected ? 'SESSION_CONNECTED' : 'UNVERIFIED',
  };
}

export function isWalletScopeRejection(error) {
  return [error, error?.cause, error?.error].some(item =>
    [5100, 5101, 5102, 5103, 5104].includes(Number(item?.code)) ||
    /some of the required chains are not supported|unsupported chains?/i.test(String(item?.message ?? '')));
}
