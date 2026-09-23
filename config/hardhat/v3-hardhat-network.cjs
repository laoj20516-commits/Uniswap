/**
 * Legacy path: `config/hardhat/v3-hardhat-network.cjs`.
 * Prefer: `import { v3HardhatNetwork } from '@uniswap/v3-hardhat-network'`
 *
 * Preserves historical `require(...cjs)` shape: network fields at top level + EIP7825_TX_GAS_CAP.
 */
const { v3HardhatNetwork, EIP7825_TX_GAS_CAP } = require('../../packages/v3-hardhat-network')

module.exports = {
  ...v3HardhatNetwork,
  EIP7825_TX_GAS_CAP,
  v3HardhatNetwork,
}
