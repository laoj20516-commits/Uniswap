import {
  renderHookWithProviders,
  renderHookWithProvidersAndFlush,
  renderWithProviders,
  renderWithProvidersAndFlush,
} from 'uniswap/src/test/render'

// re-export everything
export * from '@testing-library/react-native'
// Default render/renderHook stay sync; use *AndFlush variants when Apollo / React Query need settling.
export {
  renderWithProviders as render,
  renderHookWithProviders as renderHook,
  renderHookWithProviders,
  renderHookWithProvidersAndFlush,
  renderWithProviders,
  renderWithProvidersAndFlush,
}
