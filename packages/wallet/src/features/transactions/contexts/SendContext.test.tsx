import { configureStore, type EnhancedStore, type PreloadedState } from '@reduxjs/toolkit'
import React, { useEffect, useRef } from 'react'
import { Text } from 'react-native'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  initialTransactionSettingsState,
  TransactionSettingKey,
} from 'uniswap/src/features/transactions/components/settings/slice'
import type { TransactionState } from 'uniswap/src/features/transactions/types/transactionState'
import { SAMPLE_SEED_ADDRESS_1 } from 'uniswap/src/test/fixtures/gql/assets/constants'
import {
  assertSendContextAvailable,
  getDefaultSendState,
  SendContext,
  SendContextProvider,
  useSendContext,
} from 'wallet/src/features/transactions/contexts/SendContext'
import { initialWalletState } from 'wallet/src/features/wallet/slice'
import { walletRootReducer, type WalletStateReducersOnly } from 'wallet/src/state/walletReducer'
import { render, waitFor } from 'wallet/src/test/test-utils'

const TEST_RECIPIENT = '0x7109709ECfa91a80626fF3989D68f67F5b1DD12D' as Address

function basePreloadedState(): PreloadedState<WalletStateReducersOnly> {
  const address = SAMPLE_SEED_ADDRESS_1 as Address
  return {
    wallet: {
      ...initialWalletState,
      accounts: {
        [address]: {
          type: AccountType.Readonly,
          address,
          timeImportedMs: 0,
          pushNotificationsEnabled: false,
        },
      },
      activeAccountAddress: address,
    },
    delegation: { delegations: {}, activeChainId: undefined },
    transactionSettings: {
      [TransactionSettingKey.Swap]: { ...initialTransactionSettingsState },
      [TransactionSettingKey.LP]: { ...initialTransactionSettingsState },
    },
  }
}

function createTestStore(
  overrides?: PreloadedState<WalletStateReducersOnly>,
): EnhancedStore<WalletStateReducersOnly> {
  return configureStore({
    reducer: walletRootReducer,
    preloadedState: {
      ...basePreloadedState(),
      ...overrides,
    } as PreloadedState<WalletStateReducersOnly>,
    middleware: (getDefaultMiddleware) => getDefaultMiddleware(),
  })
}

/** SendContextProvider only; `render` from test-utils already wraps Statsig + Apollo + SharedWallet + nav. */
function SendTestHarness({
  prefilledTransactionState,
  children,
}: {
  prefilledTransactionState?: TransactionState
  children: React.ReactNode
}): JSX.Element {
  return (
    <SendContextProvider prefilledTransactionState={prefilledTransactionState}>
      {children}
    </SendContextProvider>
  )
}

function InputChainProbe(): JSX.Element {
  const { input } = useSendContext()
  return <Text testID="input-chain">{String(input?.chainId ?? '')}</Text>
}

function InputAddressProbe(): JSX.Element {
  const { input } = useSendContext()
  return <Text testID="input-address">{(input?.address ?? '').toLowerCase()}</Text>
}

function RecipientProbe(): JSX.Element {
  const { recipient } = useSendContext()
  return <Text testID="recipient">{recipient ?? ''}</Text>
}

function IsMaxProbe(): JSX.Element {
  const { isMax } = useSendContext()
  return <Text testID="is-max">{isMax ? 'yes' : 'no'}</Text>
}

function SelectUsdcDriver(): null {
  const { onSelectCurrency } = useSendContext()
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) {
      return
    }
    fired.current = true
    onSelectCurrency({ currency: USDC_MAINNET })
  }, [onSelectCurrency])
  return null
}

function UpdateRecipientDriver({ recipient }: { recipient: string }): null {
  const { updateSendForm } = useSendContext()
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) {
      return
    }
    fired.current = true
    updateSendForm({ recipient })
  }, [recipient, updateSendForm])
  return null
}

function SetExplicitMaxAmountDriver(): null {
  const { updateSendForm } = useSendContext()
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) {
      return
    }
    fired.current = true
    updateSendForm({ exactAmountToken: '1', isMax: true })
  }, [updateSendForm])
  return null
}

describe('getDefaultSendState', () => {
  it('uses native asset on the given chain and enables recipient selector', () => {
    const s = getDefaultSendState(UniverseChainId.Mainnet)
    expect(s.input?.chainId).toBe(UniverseChainId.Mainnet)
    expect(s.input?.address?.toLowerCase()).toBe(
      getNativeAddress(UniverseChainId.Mainnet).toLowerCase(),
    )
    expect(s.output).toBeNull()
    expect(s.showRecipientSelector).toBe(true)
    expect(s.exactAmountToken).toBe('')
  })
})

describe('SendContextProvider', () => {
  it('exposes default native send input for enabled default chain', async () => {
    const store = createTestStore()
    const { getByTestId } = render(
      <SendTestHarness>
        <InputChainProbe />
        <InputAddressProbe />
      </SendTestHarness>,
      { store },
    )

    await waitFor(() => {
      expect(getByTestId('input-chain').props.children).toBe(String(UniverseChainId.Mainnet))
    })
    expect(getByTestId('input-address').props.children).toBe(
      getNativeAddress(UniverseChainId.Mainnet).toLowerCase(),
    )
  })

  it('initializes from prefilledTransactionState', async () => {
    const store = createTestStore()
    const prefilled: TransactionState = {
      ...getDefaultSendState(UniverseChainId.Mainnet),
      recipient: TEST_RECIPIENT,
    }
    const { getByTestId } = render(
      <SendTestHarness prefilledTransactionState={prefilled}>
        <RecipientProbe />
      </SendTestHarness>,
      { store },
    )

    await waitFor(() => {
      expect(getByTestId('recipient').props.children).toBe(TEST_RECIPIENT)
    })
  })

  it('updateSendForm merges recipient', async () => {
    const store = createTestStore()
    const { getByTestId } = render(
      <SendTestHarness>
        <RecipientProbe />
        <UpdateRecipientDriver recipient={TEST_RECIPIENT} />
      </SendTestHarness>,
      { store },
    )

    await waitFor(() => {
      expect(getByTestId('recipient').props.children).toBe(TEST_RECIPIENT)
    })
  })

  it('updateSendForm sets isMax when amount is set with explicit max', async () => {
    const store = createTestStore()
    const { getByTestId } = render(
      <SendTestHarness>
        <IsMaxProbe />
        <SetExplicitMaxAmountDriver />
      </SendTestHarness>,
      { store },
    )

    await waitFor(() => {
      expect(getByTestId('is-max').props.children).toBe('yes')
    })
  })

  it('onSelectCurrency switches input to the selected currency', async () => {
    const store = createTestStore()
    const { getByTestId } = render(
      <SendTestHarness>
        <InputAddressProbe />
        <SelectUsdcDriver />
      </SendTestHarness>,
      { store },
    )

    await waitFor(() => {
      expect(getByTestId('input-address').props.children).toBe(USDC_MAINNET.address.toLowerCase())
    })
  })

  it('surfaces skipFocusOnCurrencyField and filteredChainIdsOverride from the send form', async () => {
    const store = createTestStore()

    function PatchFormDriver(): null {
      const { updateSendForm } = useSendContext()
      const fired = useRef(false)
      useEffect(() => {
        if (fired.current) {
          return
        }
        fired.current = true
        updateSendForm({
          skipFocusOnCurrencyField: true,
          filteredChainIdsOverride: { input: UniverseChainId.Base },
        })
      }, [updateSendForm])
      return null
    }

    function ExtraFieldsProbe(): JSX.Element {
      const { skipFocusOnCurrencyField, filteredChainIdsOverride } = useSendContext()
      return (
        <Text testID="extras">{`${String(skipFocusOnCurrencyField ?? false)}|${String(
          filteredChainIdsOverride?.input ?? '',
        )}`}</Text>
      )
    }

    const { getByTestId } = render(
      <SendTestHarness>
        <ExtraFieldsProbe />
        <PatchFormDriver />
      </SendTestHarness>,
      { store },
    )

    await waitFor(() => {
      expect(getByTestId('extras').props.children).toBe(`true|${String(UniverseChainId.Base)}`)
    })
  })
})

describe('assertSendContextAvailable', () => {
  it('throws with the same contract as useSendContext when value is undefined', () => {
    expect(() => assertSendContextAvailable(undefined)).toThrow(
      '`useSendContext` must be used inside of `SendContextProvider`',
    )
  })
})

describe('SendContext', () => {
  it('defaults to undefined outside SendContextProvider (React default)', () => {
    let captured: unknown = 'unset'
    render(
      <SendContext.Consumer>
        {(value) => {
          captured = value
          return <Text testID="ctx-probe">x</Text>
        }}
      </SendContext.Consumer>,
      { store: createTestStore() },
    )
    expect(captured).toBeUndefined()
  })
})
