/**
 * Minimal EIP-712 typed data that satisfies {@link isUniswapXSwapRequest}.
 *
 * Reference context (different shapes — do not paste blindly):
 * - `apps/web/cypress/fixtures/uniswapx/quote*.json` — REST **Unsigned Dutch** quote + `permitData` (often
 *   `ExclusiveDutchOrder` / API field names), not the extension Zod schema.
 * - `apps/web/public/connect-rest-fixtures/*` — GraphQL/connect mocks, unrelated to wallet EIP-712.
 *
 * Here we align with `Permit2Types` (`V2DutchOrder` witness, `spender` = Dutch V2 reactor from SDK map).
 */
import { OrderType, REACTOR_ADDRESS_MAPPING } from '@uniswap/uniswapx-sdk'
import { ETH_ADDRESS } from 'src/app/features/dappRequests/requestContent/EthSend/Swap/constants'
import type { UniswapXSwapRequest } from 'src/app/features/dappRequests/types/Permit2Types'
import { isUniswapXSwapRequest } from 'src/app/features/dappRequests/types/Permit2Types'

const PERMIT2_ADDRESS = '0x000000000022d473030f116ddee9f6b43ac78ba3'

/** Same USDC / DAI mainnet addresses as in `apps/web/cypress/fixtures/uniswapx/quote1.json` orderInfo. */
export const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
/** Checksum must match `@uniswap/sdk-core` validation (see `quote1.json` outputs). */
export const DAI_MAINNET = '0x6B175474E89094C44Da98b954EedeAC495271d0F'

const eip712Types: UniswapXSwapRequest['types'] = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  TokenPermissions: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
  ],
  PermitWitnessTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
    { name: 'witness', type: 'V2DutchOrder' },
  ],
  V2DutchOrder: [
    { name: 'baseInputEndAmount', type: 'uint256' },
    { name: 'baseInputStartAmount', type: 'uint256' },
    { name: 'baseInputToken', type: 'address' },
    { name: 'baseOutputs', type: 'DutchOutput[]' },
    { name: 'cosigner', type: 'address' },
    { name: 'info', type: 'bytes' },
  ],
  DutchOutput: [
    { name: 'token', type: 'address' },
    { name: 'startAmount', type: 'uint256' },
    { name: 'endAmount', type: 'uint256' },
    { name: 'recipient', type: 'address' },
  ],
  OrderInfo: [{ name: 'orderInfo', type: 'string' }],
}

/**
 * Valid {@link UniswapXSwapRequest} for tests (passes `isUniswapXSwapRequest` + extension UI parsing).
 *
 * @param chainId — defaults to mainnet `1` (must have `REACTOR_ADDRESS_MAPPING[chainId].Dutch_V2`).
 */
export function createMinimalValidUniswapXSwapRequest(chainId = 1): UniswapXSwapRequest {
  const reactor = REACTOR_ADDRESS_MAPPING[chainId]?.[OrderType.Dutch_V2]
  if (!reactor) {
    throw new Error(`No Dutch_V2 reactor in REACTOR_ADDRESS_MAPPING for chainId=${chainId}`)
  }

  const data: unknown = {
    types: eip712Types,
    domain: {
      name: 'Permit2' as const,
      chainId,
      verifyingContract: PERMIT2_ADDRESS,
    },
    primaryType: 'PermitWitnessTransferFrom',
    message: {
      deadline: '9999999999',
      nonce: '1',
      permitted: {
        token: USDC_MAINNET,
        amount: '300000000',
      },
      spender: reactor,
      witness: {
        baseInputEndAmount: '300000000',
        baseInputStartAmount: '300000000',
        baseInputToken: USDC_MAINNET,
        baseOutputs: [
          {
            token: DAI_MAINNET,
            startAmount: '289951120815684452958',
            endAmount: '267060007981523637666',
            recipient: '0x67d615D6bccAA1562B1cca9786384b4840597ecD',
          },
        ],
        cosigner: '0x0000000000000000000000000000000000000000',
        info: {},
      },
    },
  }

  if (!isUniswapXSwapRequest(data)) {
    throw new Error('createMinimalValidUniswapXSwapRequest: failed isUniswapXSwapRequest (update fixture)')
  }
  return data
}

/**
 * Same as {@link createMinimalValidUniswapXSwapRequest}, but `witness.baseOutputs[0].token` is {@link ETH_ADDRESS}
 * so the UI resolves output via `DEFAULT_NATIVE_ADDRESS` (native ETH).
 */
export function createMinimalValidUniswapXSwapRequestOutputEth(chainId = 1): UniswapXSwapRequest {
  const reactor = REACTOR_ADDRESS_MAPPING[chainId]?.[OrderType.Dutch_V2]
  if (!reactor) {
    throw new Error(`No Dutch_V2 reactor in REACTOR_ADDRESS_MAPPING for chainId=${chainId}`)
  }

  const data: unknown = {
    types: eip712Types,
    domain: {
      name: 'Permit2' as const,
      chainId,
      verifyingContract: PERMIT2_ADDRESS,
    },
    primaryType: 'PermitWitnessTransferFrom',
    message: {
      deadline: '9999999999',
      nonce: '1',
      permitted: {
        token: USDC_MAINNET,
        amount: '300000000',
      },
      spender: reactor,
      witness: {
        baseInputEndAmount: '300000000',
        baseInputStartAmount: '300000000',
        baseInputToken: USDC_MAINNET,
        baseOutputs: [
          {
            token: ETH_ADDRESS,
            startAmount: '1500000000000000000',
            endAmount: '1400000000000000000',
            recipient: '0x67d615D6bccAA1562B1cca9786384b4840597ecD',
          },
        ],
        cosigner: '0x0000000000000000000000000000000000000000',
        info: {},
      },
    },
  }

  if (!isUniswapXSwapRequest(data)) {
    throw new Error('createMinimalValidUniswapXSwapRequestOutputEth: failed isUniswapXSwapRequest (update fixture)')
  }
  return data
}
