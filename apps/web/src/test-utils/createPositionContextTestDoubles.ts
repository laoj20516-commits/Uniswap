/**
 * Typed doubles for create-position React contexts.
 *
 * @module test-utils/createPositionContextTestDoubles
 */
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { DepositContextType } from 'components/Liquidity/types'
import type {
  useCreatePositionContext,
  useCreateTxContext,
  usePriceRangeContext,
} from 'pages/Pool/Positions/create/CreatePositionContext'
import { DEFAULT_DEPOSIT_STATE } from 'pages/Pool/Positions/create/CreatePositionContext'
import {
  DEFAULT_POSITION_STATE,
  type CreatePositionContextType,
  type CreatePositionInfo,
  type PriceRangeContextType,
  PositionFlowStep,
} from 'pages/Pool/Positions/create/types'

export type MockCreatePositionContext = ReturnType<typeof useCreatePositionContext>
export type MockPriceRangeContext = ReturnType<typeof usePriceRangeContext>
export type MockDepositContext = DepositContextType
export type MockCreateTxContext = ReturnType<typeof useCreateTxContext>

export function createMockCreatePositionContext(
  overrides: Partial<CreatePositionContextType> = {},
): MockCreatePositionContext {
  return {
    reset: jest.fn(),
    step: PositionFlowStep.SELECT_TOKENS_AND_FEE_TIER,
    setStep: jest.fn(),
    positionState: DEFAULT_POSITION_STATE,
    setPositionState: jest.fn(),
    feeTierSearchModalOpen: false,
    setFeeTierSearchModalOpen: jest.fn(),
    derivedPositionInfo: {
      protocolVersion: ProtocolVersion.V4,
      currencies: [undefined, undefined],
      isPoolOutOfSync: false,
      refetchPoolData: jest.fn(),
      defaultInitialPrice: undefined,
      isDefaultInitialPriceLoading: false,
    },
    dynamicFeeTierSpeedbumpData: {
      open: false,
      wishFeeData: DEFAULT_POSITION_STATE.fee,
    },
    setDynamicFeeTierSpeedbumpData: jest.fn(),
    currentTransactionStep: undefined,
    setCurrentTransactionStep: jest.fn(),
    hookSearchModalOpen: false,
    setHookSearchModalOpen: jest.fn(),
    selectedHookEntry: undefined,
    setSelectedHookEntry: jest.fn(),
    ...overrides,
  }
}

export function createMockCreatePositionContextWithDerivedInfo(
  derivedPositionInfo: CreatePositionInfo,
  overrides: Partial<CreatePositionContextType> = {},
): MockCreatePositionContext {
  return createMockCreatePositionContext({
    derivedPositionInfo,
    ...overrides,
  })
}

export function createMockPriceRangeContext(
  overrides: Partial<PriceRangeContextType> = {},
): MockPriceRangeContext {
  return {
    reset: jest.fn(),
    priceRangeState: {
      priceInverted: false,
      fullRange: true,
      minPrice: '',
      maxPrice: '',
      initialPrice: '',
    },
    setPriceRangeState: jest.fn(),
    derivedPriceRangeInfo: {
      protocolVersion: ProtocolVersion.V4,
      isSorted: false,
      ticksAtLimit: [false, false],
      invertPrice: false,
      tickSpaceLimits: [0, 0],
      deposit0Disabled: false,
      deposit1Disabled: false,
      ticks: [0, 0],
      invalidPrice: false,
      invalidRange: false,
      outOfRange: false,
      prices: [undefined, undefined],
      pricesAtLimit: [undefined, undefined],
      pricesAtTicks: [undefined, undefined],
    },
    ...overrides,
  }
}

export function createMockDepositContext(
  overrides: Partial<DepositContextType> = {},
): MockDepositContext {
  return {
    reset: jest.fn(),
    depositState: DEFAULT_DEPOSIT_STATE,
    setDepositState: jest.fn(),
    derivedDepositInfo: {},
    ...overrides,
  }
}

export function createMockCreateTxContext(
  overrides: Partial<MockCreateTxContext> = {},
): MockCreateTxContext {
  return {
    error: false,
    ...overrides,
  }
}
