import { renderHook } from '@testing-library/react-native'
import { useChartDimensions } from 'src/components/PriceExplorer/useChartDimensions'
import { heightBreakpoints } from 'ui/src/theme'
import { useDeviceDimensions } from 'ui/src/hooks/useDeviceDimensions'
import * as NativeDeviceDimensions from 'ui/src/hooks/useDeviceDimensions/useDeviceDimensions.native'

jest.mock('ui/src/hooks/useDeviceDimensions', () => ({
  useDeviceDimensions: jest.fn(),
  useIsExtraLargeScreen: jest.fn(() => false),
}))

const mockUseDeviceDimensions = jest.mocked(useDeviceDimensions)

describe(useChartDimensions, () => {
  afterAll(() => {
    // `jest.mock` is hoisted and shared across files in the same worker — restore the real hook
    // so later suites (e.g. full app render) do not see a stale `jest.fn()` implementation.
    mockUseDeviceDimensions.mockImplementation(NativeDeviceDimensions.useDeviceDimensions)
  })

  it('returns small chart height for small screens', () => {
    mockUseDeviceDimensions.mockReturnValue({
      fullHeight: heightBreakpoints.short - 1,
      fullWidth: 1000,
    })
    const { result } = renderHook(() => useChartDimensions())

    expect(result.current).toEqual({
      chartHeight: 130,
      chartWidth: 1000,
      buttonWidth: expect.any(Number),
      labelWidth: expect.any(Number),
    })
  })

  it('returns large chart height for large screens', () => {
    mockUseDeviceDimensions.mockReturnValue({
      fullHeight: heightBreakpoints.short,
      fullWidth: 1000,
    })
    const { result } = renderHook(() => useChartDimensions())

    expect(result.current).toEqual({
      chartHeight: 215,
      chartWidth: 1000,
      buttonWidth: expect.any(Number),
      labelWidth: expect.any(Number),
    })
  })
})
