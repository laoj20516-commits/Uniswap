/**
 * Test stub for constants/abis.ts.
 * Avoids compiling import attributes (with { type: 'json' }) under ts-jest.
 */
export const ERC20_ABI = [] as readonly unknown[]
export const ERC20_BASIC_ABI = [
  'function name() external view returns (string)',
  'function symbol() external view returns (string)',
  'function decimals() external view returns (uint8)',
] as const
export const ERC20_TRANSFER_ABI = [
  'function decimals() external view returns (uint8)',
  'function transfer(address to, uint256 amount) external returns (bool)',
] as const
export const ERC20_APPROVAL_ABI = [
  'function decimals() external view returns (uint8)',
  'function symbol() external view returns (string)',
  'function name() external view returns (string)',
  'function allowance(address owner, address spender) external view returns (uint256)',
  'function approve(address spender, uint256 amount) external returns (bool)',
] as const
export const ERC20_INFO_ABI = [
  'function name() external view returns (string)',
  'function symbol() external view returns (string)',
  'function decimals() external view returns (uint8)',
  'function totalSupply() external view returns (uint256)',
] as const
export const UNISWAP_V3_POOL_STATE_ABI = [] as readonly unknown[]
export const UNISWAP_V2_PAIR_RESERVES_ABI = [] as readonly unknown[]
export const DELEGATION_REGISTRY_ABI = [
  'function delegation(address delegator, bytes32 id) external view returns (address delegate)',
] as const
