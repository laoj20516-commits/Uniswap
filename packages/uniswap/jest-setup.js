import { Log } from '@statsig/client-core'
import 'utilities/jest-package-mocks.cjs'
import 'uniswap/jest-package-mocks'
import 'ui/jest-package-mocks.cjs'

import 'uniswap/src/i18n' // Uses real translations for tests

// Align with packages/wallet/jest-setup.js: hooks call useGateValue / useLayer / useStatsigClient without
// a full StatsigProvider in many unit tests; SDK would otherwise spam Log.warn (mirrors production noop client).
jest.spyOn(Log, 'warn').mockImplementation(() => {})

// Chain after config/jest-presets: suppress RN core deprecation warnOnce noise when tests requireActual('react-native').
const previousConsoleWarn = console.warn
console.warn = (...args) => {
  const first = args[0]
  if (typeof first === 'string' && first.includes('has been extracted from react-native core')) {
    return
  }
  previousConsoleWarn(...args)
}


jest.mock('uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext', () => {
  return {
    useTransactionSettingsContext: () => ({
      customDeadline: 20,
      customSlippage: 0.5,
    })
  }
})

// Use native modal
jest.mock('uniswap/src/components/modals/Modal', () => {
  return jest.requireActual('uniswap/src/components/modals/Modal.native.tsx')
})

// Mock the browser's performance API
global.performance = require('perf_hooks').performance

jest.mock('utilities/src/telemetry/trace/utils/calculateElapsedTimeWithPerformanceMarkMs', () => {
  return jest.requireActual('utilities/src/telemetry/trace/utils/calculateElapsedTimeWithPerformanceMarkMs.web.ts')
})

jest.mock(
  '@laotl5342/swap-router-contracts/artifacts/contracts/lens/QuoterV2.sol/QuoterV2.json',
  () => ({ abi: [], contractName: 'QuoterV2' }),
  { virtual: true },
)
jest.mock(
  '@laotl5342/v3-periphery/artifacts/contracts/lens/Quoter.sol/Quoter.json',
  () => ({ abi: [], contractName: 'Quoter' }),
  { virtual: true },
)


