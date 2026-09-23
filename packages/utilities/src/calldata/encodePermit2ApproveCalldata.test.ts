import {
  EIP2612_PERMIT_METHOD_HASH,
  encodePermit2ApproveCalldata,
  ERC20_APPROVE_METHOD_HASH,
  getCalldataMethodHash,
  isApprovalStyleCalldata,
  PERMIT2_APPROVE_METHOD_HASH,
} from 'utilities/src/calldata/encodePermit2ApproveCalldata'
import methodHashToFunctionSignature from 'utilities/src/calldata/methodHashToFunctionSignature'

/** Max uint160 (Permit2 `amount` upper bound in tests). */
const MAX_UINT160 = 2n ** 160n - 1n

describe('encodePermit2ApproveCalldata', () => {
  it('should use selector aligned with methodHashToFunctionSignature', () => {
    expect(methodHashToFunctionSignature(PERMIT2_APPROVE_METHOD_HASH)).toBe(
      'permit2Approve(address,address,uint160,uint48)',
    )
    expect(methodHashToFunctionSignature(ERC20_APPROVE_METHOD_HASH)).toBe(
      'approve(address,uint256)',
    )
    expect(methodHashToFunctionSignature(EIP2612_PERMIT_METHOD_HASH)).toBe(
      'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)',
    )
    const data = encodePermit2ApproveCalldata(
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af',
      MAX_UINT160,
      2_000_000_000,
    )
    expect(data.startsWith(`0x${PERMIT2_APPROVE_METHOD_HASH}`)).toBe(true)
    expect(data.length % 2).toBe(0)
  })

  it('should classify ERC20 / EIP-2612 / Permit2 approve as approval-style calldata', () => {
    expect(getCalldataMethodHash(`0x${ERC20_APPROVE_METHOD_HASH}${'0'.repeat(64)}`)).toBe(
      ERC20_APPROVE_METHOD_HASH,
    )
    expect(isApprovalStyleCalldata(`0x${ERC20_APPROVE_METHOD_HASH}${'00'.repeat(64)}`)).toBe(true)
    expect(isApprovalStyleCalldata(`0x${EIP2612_PERMIT_METHOD_HASH}${'00'.repeat(64)}`)).toBe(true)
    expect(
      isApprovalStyleCalldata(
        encodePermit2ApproveCalldata(
          '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af',
          MAX_UINT160,
          1,
        ),
      ),
    ).toBe(true)
    expect(isApprovalStyleCalldata('0x3593564c' + '00'.repeat(32))).toBe(false)
    expect(isApprovalStyleCalldata('0x')).toBe(false)
  })
})
