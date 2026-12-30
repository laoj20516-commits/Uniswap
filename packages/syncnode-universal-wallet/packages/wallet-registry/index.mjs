/**
 * M03. Public compatibility directory.
 * A catalog row means "this wallet is documented", never "this wallet is installed".
 */

export const WALLET_REGISTRY = Object.freeze([
  Object.freeze({
    id: 'tronlink',
    name: 'TronLink',
    rdns: 'org.tronlink.www',
    discovery: Object.freeze(['TIP-6963', 'window.tron']),
    transports: Object.freeze(['injected', 'walletconnect']),
    notes: 'Official TronLink docs recommend TIP-6963. rdns is self-attested.',
  }),
  Object.freeze({
    id: 'imtoken',
    name: 'imToken',
    rdns: null,
    discovery: Object.freeze(['walletconnect', 'in-app-browser']),
    transports: Object.freeze(['walletconnect', 'in-app-browser']),
    notes: 'Presence in this directory is not an installed-app check.',
  }),
  Object.freeze({
    id: 'walletconnect',
    name: 'WalletConnect compatible wallet',
    rdns: null,
    discovery: Object.freeze(['walletconnect']),
    transports: Object.freeze(['walletconnect']),
    notes: 'A displayed QR code is not a completed session.',
  }),
]);

export function listCatalog() {
  return WALLET_REGISTRY.map((row) => Object.freeze({
    ...row,
    installed: false,
    installationEvidence: 'NOT_CHECKED',
  }));
}

export function catalogEntry(id) {
  return listCatalog().find((row) => row.id === id) ?? null;
}
