/**
 * Real-wallet isolation gate. Every lab artifact carries LAB_ORIGIN; a real authorization
 * consumer must call assertRealFlowInput and will reject anything produced here.
 */
export const LAB_ORIGIN = 'SYNCNODE_OFFLINE_LAB_V152';
export const LAB_NETWORK = 'lab-offline';
const REAL_NETWORKS = new Set(['nile', 'shasta', 'mainnet', 'tron', 'tron-mainnet']);

export class IsolationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function isLabArtifact(x) {
  return Boolean(x) && typeof x === 'object' && x.origin === LAB_ORIGIN && x.mock === true;
}

/** Lab services only operate on the offline lab network with mock accounts. */
export function assertLabScope({ network, account } = {}) {
  if (network !== LAB_NETWORK) throw new IsolationError('LAB_NETWORK_REQUIRED');
  if (REAL_NETWORKS.has(String(network).toLowerCase())) throw new IsolationError('REAL_NETWORK_FORBIDDEN');
  if (!account || account.mock !== true || account.origin !== LAB_ORIGIN) {
    throw new IsolationError('MOCK_ACCOUNT_REQUIRED');
  }
}

/**
 * Entry check for any real authorization flow. A lab approval, lab account or lab network
 * can never satisfy a real holder approval.
 */
export function assertRealFlowInput({ approval, account, network } = {}) {
  if (isLabArtifact(approval)) throw new IsolationError('MOCK_APPROVAL_REJECTED_BY_REAL_FLOW');
  if (isLabArtifact(account)) throw new IsolationError('MOCK_ACCOUNT_REJECTED_BY_REAL_FLOW');
  if (network === LAB_NETWORK) throw new IsolationError('LAB_NETWORK_REJECTED_BY_REAL_FLOW');
  return true;
}
