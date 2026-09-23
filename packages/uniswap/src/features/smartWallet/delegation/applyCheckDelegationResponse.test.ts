import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'
import type { WalletCheckDelegationResponseBody } from 'uniswap/src/data/tradingApi/__generated__'
import { buildDelegationUpdatesFromCheckApi } from 'uniswap/src/features/smartWallet/delegation/applyCheckDelegationResponse'

describe('buildDelegationUpdatesFromCheckApi', () => {
  const calibur = OFFICIAL_CALIBUR_DELEGATION_ADDRESS

  it('should map delegated chains to delegate implementation updates', () => {
    const response: WalletCheckDelegationResponseBody = {
      requestId: 'req-1',
      delegationDetails: {
        '0xabc0000000000000000000000000000000000001': {
          '1': {
            isWalletDelegatedToUniswap: true,
            currentDelegationAddress: calibur,
            latestDelegationAddress: calibur,
          },
          '8453': {
            isWalletDelegatedToUniswap: false,
            currentDelegationAddress: null,
            latestDelegationAddress: calibur,
          },
        },
      },
    }

    const updates = buildDelegationUpdatesFromCheckApi(
      response,
      '0xAbC0000000000000000000000000000000000001',
    )

    expect(updates).toEqual([
      {
        chainId: '1',
        delegateImplementationAddress: calibur,
      },
      { chainId: '8453', clear: true },
    ])
  })

  it('should clear chain when not delegated to Uniswap even if currentDelegationAddress is set', () => {
    const response: WalletCheckDelegationResponseBody = {
      requestId: 'req-2',
      delegationDetails: {
        '0xabc0000000000000000000000000000000000001': {
          '1': {
            isWalletDelegatedToUniswap: false,
            currentDelegationAddress: calibur,
            latestDelegationAddress: calibur,
          },
        },
      },
    }

    const updates = buildDelegationUpdatesFromCheckApi(
      response,
      '0xAbC0000000000000000000000000000000000001',
    )

    expect(updates).toEqual([{ chainId: '1', clear: true }])
  })

  it('should produce no updates when chain is omitted from the API response', () => {
    const response: WalletCheckDelegationResponseBody = {
      requestId: 'req-3',
      delegationDetails: {
        '0xabc0000000000000000000000000000000000001': {},
      },
    }

    const updates = buildDelegationUpdatesFromCheckApi(
      response,
      '0xAbC0000000000000000000000000000000000001',
    )

    expect(updates).toEqual([])
  })

  it('should not clear when isWalletDelegatedToUniswap is true but implementation is missing', () => {
    const response: WalletCheckDelegationResponseBody = {
      requestId: 'req-4',
      delegationDetails: {
        '0xabc0000000000000000000000000000000000001': {
          '1': {
            isWalletDelegatedToUniswap: true,
            currentDelegationAddress: null,
            latestDelegationAddress: calibur,
          },
        },
      },
    }

    const updates = buildDelegationUpdatesFromCheckApi(
      response,
      '0xAbC0000000000000000000000000000000000001',
    )

    expect(updates).toEqual([])
  })
})
