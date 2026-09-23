import { describe, expect, it } from '@jest/globals'
import {
  createPermitDataFromEncodedV2Order,
  generateEncodedOrderV2,
  generateNonceNumber,
} from './quoteService.orderUtils.js'
import type { UnsignedV2DutchOrderInfoJSON } from './quoteService.types.js'

describe('createPermitDataFromEncodedV2Order', () => {
  it('should return PermitWitnessTransferFrom typed data matching encoded V2 order', () => {
    const orderInfo: UnsignedV2DutchOrderInfoJSON = {
      chainId: 1,
      permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
      reactor: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      nonce: generateNonceNumber(),
      deadline: Math.floor(Date.now() / 1000) + 1800,
      additionalValidationContract: '0x0000000000000000000000000000000000000000',
      additionalValidationData: '0x',
      input: {
        token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        startAmount: '300000000',
        endAmount: '300000000',
      },
      outputs: [
        {
          token: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
          startAmount: '293713990004280166766',
          endAmount: '278841288566555514516',
          recipient: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        },
      ],
      cosigner: '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
    }
    const encodedOrder = generateEncodedOrderV2(orderInfo)
    const permitData = createPermitDataFromEncodedV2Order(encodedOrder, 1) as {
      domain: { name?: string; verifyingContract?: string }
      types: Record<string, unknown>
      values: { nonce?: unknown; spender?: string }
    }

    expect(permitData.domain.name).toBe('Permit2')
    expect(permitData.domain.verifyingContract?.toLowerCase()).toBe(
      orderInfo.permit2Address.toLowerCase(),
    )
    expect(permitData.types.PermitWitnessTransferFrom).toBeDefined()
    expect(permitData.types.V2DutchOrder).toBeDefined()
    expect(permitData.values.spender?.toLowerCase()).toBe(orderInfo.reactor.toLowerCase())
    expect(permitData.values.nonce).toBeDefined()
  })
})
