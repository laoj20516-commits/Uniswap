import { renderHookWithProviders, renderWithProviders } from 'wallet/src/test/render'

export { faker, MAX_FIXTURE_TIMESTAMP } from '../../../uniswap/src/test/shared'

// re-export everything
export * from '@testing-library/react-native'
// override render method
export { renderWithProviders as render, renderHookWithProviders as renderHook }
