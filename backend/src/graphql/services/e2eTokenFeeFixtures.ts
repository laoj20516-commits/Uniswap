/**
 * Known Playwright / local-dev FOT tokens when unified/local fee JSON lacks a row.
 * Keeps TDP "Fee detected" + quote FoT disclosure aligned with quoteService.fotFees (4% NEURAL).
 */

import type { FeeData } from '../../types/dataSource.types.js'
import { GraphQLTypename } from '../../types/graphql.js'

const NEURAL_FOT_MAINNET = '0x32b053f2cba79f80ada5078cb6b305da92bde6e1'

const E2E_FOT_FEE_FIXTURES: ReadonlyArray<{
  chainId: number
  address: string
  feeData: FeeData
}> = [
  {
    chainId: 1,
    address: NEURAL_FOT_MAINNET,
    feeData: {
      buyFeeBps: '400',
      sellFeeBps: '400',
      feeTakenOnTransfer: true,
      externalTransferFailed: false,
      sellReverted: false,
      __typename: GraphQLTypename.FeeData,
    },
  },
]

export function getE2eTokenFeeFixture(chainId: number, tokenAddress: string): FeeData | null {
  if (process.env.PLAYWRIGHT_E2E !== '1') {
    return null
  }
  const lower = tokenAddress.trim().toLowerCase()
  const row = E2E_FOT_FEE_FIXTURES.find(
    (entry) => entry.chainId === chainId && entry.address.toLowerCase() === lower,
  )
  return row?.feeData ?? null
}
