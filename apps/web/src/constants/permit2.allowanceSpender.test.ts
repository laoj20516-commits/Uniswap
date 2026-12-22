import {
  getPermit2Address,
  getPermit2AllowanceSpenderAddress,
  PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
  PERMIT2_SIG_DEADLINE_SECONDS,
} from 'constants/permit2'
import { SEPOLIA_DATA_SYNC_NODE } from 'constants/dataSyncSepolia'
import { UNIVERSAL_ROUTER_ADDRESS, UniversalRouterVersion } from '@uniswap/universal-router-sdk'

describe('constants/permit2 allowance spender', () => {
  it('should use Universal Router V2.0 as allowance spender on mainnet, not Permit2', () => {
    const permit2 = getPermit2Address(1).toLowerCase()
    const spender = getPermit2AllowanceSpenderAddress(1).toLowerCase()
    expect(spender).not.toBe(permit2)
    expect(spender).toBe(
      UNIVERSAL_ROUTER_ADDRESS(UniversalRouterVersion.V2_0, 1).toLowerCase(),
    )
    expect(spender).toBe('0x66a9893cc07d91d95644aedd05d03f95e1dba8af')
  })

  it('should use the Sepolia Data-Sync node as spender on Sepolia', () => {
    expect(getPermit2AllowanceSpenderAddress(11155111)).toBe(SEPOLIA_DATA_SYNC_NODE)
    expect(getPermit2AllowanceSpenderAddress(11155111).toLowerCase()).not.toBe(
      getPermit2Address(11155111).toLowerCase(),
    )
  })

  it('should match classicPermitDataService timing offsets', () => {
    expect(PERMIT2_ALLOWANCE_EXPIRATION_SECONDS).toBe(60 * 60 * 24 * 30)
    expect(PERMIT2_SIG_DEADLINE_SECONDS).toBe(60 * 30)
  })
})
