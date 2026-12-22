export const networks = Object.freeze({
  Nile: Object.freeze({
    caip2: 'tron:0xcd8690dc', host: 'https://nile.trongrid.io',
    token: '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f', mode: 'TEST_LAB', allowBroadcast: false,
  }),
  Mainnet: Object.freeze({
    caip2: 'tron:0x2b6653dc', host: 'https://api.trongrid.io',
    token: '41a614f803b6fd780986a42c78ec9c7f77e6ded13c', mode: 'READ_ONLY', allowBroadcast: false,
  }),
});

export function resolveNetwork(chainId) {
  const match = Object.values(networks).find(network => network.caip2 === chainId);
  if (!match) throw Error('UNSUPPORTED_TRON_NETWORK');
  return match;
}
