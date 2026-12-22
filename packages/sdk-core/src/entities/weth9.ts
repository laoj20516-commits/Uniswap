import { Token } from './token'

/**
 * Known WETH9 / wrapped native implementation addresses, used in our implementation of Ether#wrapped.
 * Aligned with production (server chainAddresses WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID).
 * EVM only (0x + 40 hex). For chainId 101 (Solana) and WSOL (base58 So111...), wrapped native
 * is handled by server: server/src/graphql/services/solanaService.ts and chainAddresses (101).
 */
export const WETH9: { [chainId: number]: Token } = {
  // Ethereum mainnet & testnets
  [1]: new Token(1, '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', 18, 'WETH', 'Wrapped Ether'),
  [3]: new Token(3, '0xc778417E063141139Fce010982780140Aa0cD5Ab', 18, 'WETH', 'Wrapped Ether'),
  [4]: new Token(4, '0xc778417E063141139Fce010982780140Aa0cD5Ab', 18, 'WETH', 'Wrapped Ether'),
  [5]: new Token(5, '0xB4FBF271143F4FBf7B91A5ded31805e42b2208d6', 18, 'WETH', 'Wrapped Ether'),
  [42]: new Token(42, '0xd0A1E359811322d97991E03f863a0C30C2cF029C', 18, 'WETH', 'Wrapped Ether'),
  [11155111]: new Token(11155111, '0xfff9976782d46cc05630d1f6ebab18b2324d6b14', 18, 'WETH', 'Wrapped Ether'),

  // Optimism & OP Stack (10, Base, Zora, World Chain, Unichain, etc.)
  [10]: new Token(10, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [69]: new Token(69, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [11155420]: new Token(11155420, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [8453]: new Token(8453, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [84532]: new Token(84532, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [130]: new Token(130, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [196]: new Token(196, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [480]: new Token(480, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [1868]: new Token(1868, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [7777777]: new Token(7777777, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),

  // Arbitrum
  [42161]: new Token(42161, '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', 18, 'WETH', 'Wrapped Ether'),
  [421611]: new Token(421611, '0xB47e6A5f8b33b3F17603C83a0535A9dcD7E32681', 18, 'WETH', 'Wrapped Ether'),
  [421614]: new Token(421614, '0x980B62Da83eFf3D4576C647993b0c1D7faf17c73', 18, 'WETH', 'Wrapped Ether'),

  // Other L1s / L2s
  [56]: new Token(56, '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', 18, 'WBNB', 'Wrapped BNB'),
  [137]: new Token(137, '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', 18, 'WMATIC', 'Wrapped MATIC'),
  [324]: new Token(324, '0x5AEa5775959fBC2557Cc8789bC1bf90A239D9a91', 18, 'WETH', 'Wrapped Ether'),
  [43114]: new Token(43114, '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', 18, 'WAVAX', 'Wrapped AVAX'),
  [42220]: new Token(42220, '0x471EcE3750Da237f93B8E339c536989b8978a438', 18, 'CELO', 'Celo'),
  [81457]: new Token(81457, '0x4300000000000000000000000000000000000004', 18, 'WETH', 'Wrapped Ether'),
  [1301]: new Token(1301, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),

  // Monad mainnet (WMON) — was wrongly mainnet WETH when 143 was treated as Wormhole virtual
  [143]: new Token(143, '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A', 18, 'WMON', 'Wrapped Monad'),
  // Monad testnet (legacy)
  [10143]: new Token(10143, '0x760AfE86e5de5fa0Ee542fc7B7B713e1c5425701', 18, 'WMON', 'Wrapped Monad'),

  // Solana (WSOL — base58 mint; bypass EVM hex validation)
  [101]: new Token(101, 'So11111111111111111111111111111111111111112', 9, 'WSOL', 'Wrapped SOL', true),

  // Linea / Tempo / MegaETH (OP Stack WETH predeploy where applicable)
  [59144]: new Token(59144, '0xe5D7c2a44fFddf6B295A15c148655DaA0B8b5dd8', 18, 'WETH', 'Wrapped Ether'),
  [4217]: new Token(4217, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
  [4326]: new Token(4326, '0x4200000000000000000000000000000000000006', 18, 'WETH', 'Wrapped Ether'),
}
