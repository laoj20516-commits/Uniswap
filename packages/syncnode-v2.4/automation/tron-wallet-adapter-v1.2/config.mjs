// Same public WalletConnect Cloud project as .env.defaults and scripts/start-stack-windows.ps1.
export const DEFAULT_WC_PROJECT_ID = '398a2bac5ff40183817ea231d03b79ca';

const sources = ['SYNCNODE_TRON_WC_PROJECT_ID', 'SYNCNODE_WALLETCONNECT_PROJECT_ID', 'WALLETCONNECT_PROJECT_ID'];

// An explicitly empty variable disables WalletConnect instead of falling through to the default.
export function resolveProjectId(env) {
  const key = sources.find(name => env[name] !== undefined);
  const value = key === undefined ? DEFAULT_WC_PROJECT_ID : env[key].trim();
  if (value === '') return {projectId: null, source: key};
  if (!/^[a-f0-9]{32}$/i.test(value)) throw Error('Invalid WalletConnect Project ID in ' + (key ?? 'default'));
  return {projectId: value, source: key ?? 'default'};
}
