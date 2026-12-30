/**
 * M05 / M08. Public TRON network identity.
 * Chain ids follow the existing SyncNode registry and match TIP-950 Last Call
 * decimal values. TIP-950 is not Final. Identification is not authorization.
 */

export const CHAIN_REGISTRY = Object.freeze({
  Mainnet: Object.freeze({
    name: 'Mainnet',
    chainIdHex: '0x2b6653dc',
    chainIdDecimal: 728126428,
    caip2: 'tron:0x2b6653dc',
    ownerWorkflow: false,
  }),
  Nile: Object.freeze({
    name: 'Nile',
    chainIdHex: '0xcd8690dc',
    chainIdDecimal: 3448148188,
    caip2: 'tron:0xcd8690dc',
    ownerWorkflow: true,
  }),
  Shasta: Object.freeze({
    name: 'Shasta',
    chainIdHex: '0x94a9059e',
    chainIdDecimal: 2494104990,
    caip2: 'tron:0x94a9059e',
    ownerWorkflow: false,
  }),
});

export function identifyChain(value) {
  if (typeof value !== 'string' || !value) {
    return Object.freeze({ status: 'UNKNOWN', network: null });
  }
  const raw = value.trim();
  const found = Object.values(CHAIN_REGISTRY).find((row) =>
    row.name === raw || row.chainIdHex === raw.toLowerCase() || row.caip2 === raw.toLowerCase()
    || String(row.chainIdDecimal) === raw);
  if (!found) return Object.freeze({ status: 'UNSUPPORTED_NETWORK', network: null });
  return Object.freeze({
    status: 'IDENTIFIED',
    network: found.name,
    chainIdHex: found.chainIdHex,
    chainIdDecimal: found.chainIdDecimal,
    caip2: found.caip2,
    ownerWorkflow: found.ownerWorkflow,
    authorization: false,
  });
}
