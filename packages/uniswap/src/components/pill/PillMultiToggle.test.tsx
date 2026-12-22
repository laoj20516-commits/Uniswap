import { act, fireEvent } from '@testing-library/react-native'
import { PillMultiToggle } from 'uniswap/src/components/pill/PillMultiToggle'
import { ON_PRESS_EVENT_PAYLOAD } from 'uniswap/src/test/fixtures'
import { render } from 'uniswap/src/test/test-utils'

function flushInteractionTimers(): void {
  act(() => {
    jest.advanceTimersByTime(300)
  })
}

describe('PillMultiToggle', () => {
  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true })
  })

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers()
    })
    jest.useRealTimers()
  })

  it('should render option labels from value when display is omitted', () => {
    const { getByText } = render(
      <PillMultiToggle
        defaultOption="first"
        options={[{ value: 'first' }, { value: 'second' }, { value: 'third' }]}
      />,
    )

    flushInteractionTimers()
    expect(getByText('first')).toBeTruthy()
    expect(getByText('second')).toBeTruthy()
    expect(getByText('third')).toBeTruthy()
  })

  it('should render custom display when provided', () => {
    const { getByText } = render(
      <PillMultiToggle
        defaultOption="a"
        options={[
          { value: 'a', display: 'Alpha' },
          { value: 'b', display: 'Beta' },
        ]}
      />,
    )

    flushInteractionTimers()
    expect(getByText('Alpha')).toBeTruthy()
    expect(getByText('Beta')).toBeTruthy()
  })

  it('should call onSelectOption with the selected value when a different tab is pressed', () => {
    const onSelectOption = jest.fn()
    const { getByText } = render(
      <PillMultiToggle
        defaultOption="first"
        options={[{ value: 'first' }, { value: 'second' }]}
        onSelectOption={onSelectOption}
      />,
    )

    flushInteractionTimers()
    onSelectOption.mockClear()

    act(() => {
      fireEvent.press(getByText('second'), ON_PRESS_EVENT_PAYLOAD)
      jest.advanceTimersByTime(300)
    })

    expect(onSelectOption).toHaveBeenCalledTimes(1)
    expect(onSelectOption).toHaveBeenCalledWith('second')
  })
})
