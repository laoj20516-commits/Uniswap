import type { EthContractJsonInterface } from './ethContractAbi.js'

/**
 * Legacy ERC20 metadata: name()/symbol() return bytes32 (e.g. MKR).
 * decimals() still uses standard {@link ./erc20.ts}.
 */
const abi: EthContractJsonInterface = [
  {
    constant: true,
    inputs: [],
    name: 'name',
    outputs: [{ name: '', type: 'bytes32' }],
    payable: false,
    stateMutability: 'view',
    type: 'function',
  },
  {
    constant: true,
    inputs: [],
    name: 'symbol',
    outputs: [{ name: '', type: 'bytes32' }],
    payable: false,
    stateMutability: 'view',
    type: 'function',
  },
]

export default abi
