// src/deploy-addresses.ts
var ADDRESSES = {
  // mainnet.json
  1: {
    "1.2": "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD",
    "2.0": "0x66a9893cc07d91d95644aedd05d03f95e1dba8af"
  },
  // arbitrum.json
  42161: {
    "1.2": "0x5E325eDA8064b456f4781070C0738d849c824258",
    "2.0": "0xa51afafe0263b40edaef0df8781ea9aa03e381a3"
  },
  // base.json
  8453: {
    "1.2": "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD",
    "2.0": "0x6ff5693b99212da76ad316178a184ab56d299b43"
  },
  // optimism.json
  10: {
    "1.2": "0xCb1355ff08Ab38bBCE60111F1bb2B784bE25D7e8",
    "2.0": "0x851116d9223fabed8e56c0e6b8ad0c31d98b3507"
  },
  // polygon.json
  137: {
    "1.2": "0xec7BE89e9d109e7e3Fec59c222CF297125FEFda2",
    "2.0": "0x1095692a6237d83c6a72f3f5efedb9a670c49223"
  }
};
function getUniversalRouterAddress(chainId, version) {
  const byChain = ADDRESSES[chainId];
  if (!byChain) return null;
  return byChain[version] ?? null;
}
export {
  getUniversalRouterAddress
};
