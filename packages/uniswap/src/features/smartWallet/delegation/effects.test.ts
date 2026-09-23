import { PayloadAction } from '@reduxjs/toolkit'
import {
  getHandleOnSetActiveChainId,
  getHandleOnUpdateDelegateImplementationState,
} from 'uniswap/src/features/smartWallet/delegation/effects'
import { DelegateImplementationState } from 'uniswap/src/features/smartWallet/delegation/types'

describe('effects', () => {
  describe('getHandleOnUpdateDelegateImplementationState', () => {
    const mockOnDelegationDetected = jest.fn()
    const mockOnNewDelegateState = jest.fn()

    const defaultOriginalState = {
      delegation: {
        delegations: {
          '1': '0xexistingAddress1',
          '2': '0xexistingAddress2',
        },
        activeChainId: 1,
      } satisfies DelegateImplementationState,
    }

    let getOriginalState: jest.Mock
    let getState: jest.Mock

    beforeEach(() => {
      jest.clearAllMocks()
      getOriginalState = jest.fn().mockReturnValue(defaultOriginalState)
      getState = jest.fn()
    })

    test.each([
      // Scenario 1: Adding a new delegate implementation
      {
        description: 'adding a new delegate implementation',
        currentState: {
          delegation: {
            delegations: {
              '1': '0xexistingAddress1',
              '2': '0xexistingAddress2',
              '3': '0xnewAddress',
            },
            activeChainId: 1,
          } satisfies DelegateImplementationState,
        },
        action: { chainId: '3', delegateImplementationAddress: '0xnewAddress' },
        expectedIsActiveChain: false,
      },
      // Scenario 2: Updating an existing delegate implementation
      {
        description: 'updating an existing delegate implementation',
        currentState: {
          delegation: {
            delegations: {
              '1': '0xupdatedAddress',
              '2': '0xexistingAddress2',
            },
            activeChainId: 1,
          } satisfies DelegateImplementationState,
        },
        action: { chainId: '1', delegateImplementationAddress: '0xupdatedAddress' },
        expectedIsActiveChain: true,
      },
    ])(
      'should trigger callbacks when $description',
      ({ currentState, action, expectedIsActiveChain }) => {
        // Setup
        getState.mockReturnValue(currentState)

        const handler = getHandleOnUpdateDelegateImplementationState({
          getOriginalState,
          getState,
          onDelegationDetected: mockOnDelegationDetected,
          onNewDelegateState: mockOnNewDelegateState,
        })

        // Execute
        handler({
          action: {
            payload: action,
          } as PayloadAction<{ chainId: string; delegateImplementationAddress: string }>,
        })

        // Verify
        expect(mockOnNewDelegateState).toHaveBeenCalledWith({
          delegations: currentState.delegation.delegations,
        })

        expect(mockOnDelegationDetected).toHaveBeenCalledWith({
          chainId: parseInt(action.chainId, 10),
          delegateImplementationAddress: action.delegateImplementationAddress,
          isActiveChain: expectedIsActiveChain,
        })
      },
    )

    test.each([
      // Scenario 3: No change to existing delegate implementation
      {
        description: 'no change to existing delegate implementation',
        currentState: {
          delegation: {
            delegations: {
              '1': '0xexistingAddress1',
              '2': '0xexistingAddress2',
            },
            activeChainId: 1,
          } satisfies DelegateImplementationState,
        },
        action: { chainId: '1', delegateImplementationAddress: '0xexistingAddress1' },
      },
    ])('should not trigger callbacks when $description', ({ currentState, action }) => {
      // Setup
      getState.mockReturnValue(currentState)

      const handler = getHandleOnUpdateDelegateImplementationState({
        getOriginalState,
        getState,
        onDelegationDetected: mockOnDelegationDetected,
        onNewDelegateState: mockOnNewDelegateState,
      })

      // Execute
      handler({
        action: {
          payload: action,
        } as PayloadAction<{ chainId: string; delegateImplementationAddress: string }>,
      })

      // Verify
      expect(mockOnNewDelegateState).not.toHaveBeenCalled()
      expect(mockOnDelegationDetected).not.toHaveBeenCalled()
    })
  })

  describe('getHandleOnSetActiveChainId', () => {
    const mockOnDelegationDetected = jest.fn()

    const defaultState = {
      delegation: {
        delegations: {
          '1': '0xdelegatedAddress1',
          '2': '0xdelegatedAddress2',
        },
        activeChainId: 1,
      } satisfies DelegateImplementationState,
    }

    let getState: jest.Mock

    beforeEach(() => {
      jest.clearAllMocks()
      getState = jest.fn().mockReturnValue(defaultState)
    })

    test.each([
      // Scenario 1: Chain with delegate implementation
      {
        description: 'chain with delegate implementation',
        chainId: 1,
        expectedArgs: {
          chainId: 1,
          delegateImplementationAddress: '0xdelegatedAddress1',
          isActiveChain: true,
        },
      },
      // Scenario 2: Another chain with delegate implementation
      {
        description: 'another chain with delegate implementation',
        chainId: 2,
        expectedArgs: {
          chainId: 2,
          delegateImplementationAddress: '0xdelegatedAddress2',
          isActiveChain: true,
        },
      },
    ])('should trigger callback for $description', ({ chainId, expectedArgs }) => {
      // Setup
      const handler = getHandleOnSetActiveChainId({
        getState,
        onDelegationDetected: mockOnDelegationDetected,
      })

      // Execute
      handler({ action: { payload: { chainId } } as PayloadAction<{ chainId?: number }> })

      // Verify
      expect(mockOnDelegationDetected).toHaveBeenCalledWith(expectedArgs)
    })

    test.each([
      // Scenario 3: Chain without delegate implementation
      {
        description: 'chain without delegate implementation',
        chainId: 3,
      },
      // Scenario 4: Undefined chainId
      {
        description: 'undefined chainId',
        chainId: undefined,
      },
    ])('should not trigger callback for $description', ({ chainId }) => {
      // Setup
      const handler = getHandleOnSetActiveChainId({
        getState,
        onDelegationDetected: mockOnDelegationDetected,
      })

      // Execute
      handler({ action: { payload: { chainId } } as PayloadAction<{ chainId?: number }> })

      // Verify
      expect(mockOnDelegationDetected).not.toHaveBeenCalled()
    })
  })
})
