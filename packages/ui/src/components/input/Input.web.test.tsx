/**
 * jsdom + react-native-web — `packages/ui/jest.config.web.cjs`.
 * Locks the production web contract: DOM change/input must reach onChangeText.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { useState } from 'react'
import { Input } from 'ui/src/components/input/Input'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

function ControlledInput({ onChangeText }: { onChangeText: (value: string) => void }): JSX.Element {
  const [value, setValue] = useState('')
  return (
    <Input
      testID="unitag-input"
      value={value}
      onChangeText={(next) => {
        setValue(next)
        onChangeText(next)
      }}
    />
  )
}

describe('Input (web) — DOM events drive onChangeText', () => {
  it('should update onChangeText when the native input change event fires', () => {
    const onChangeText = jest.fn()
    renderWithTamagui(<ControlledInput onChangeText={onChangeText} />)

    const input = screen.getByTestId('unitag-input')
    fireEvent.change(input, { target: { value: 'pwmgmtprobe' } })

    expect(onChangeText).toHaveBeenCalledWith('pwmgmtprobe')
    expect((input as HTMLInputElement).value).toBe('pwmgmtprobe')
  })

  it('should update onChangeText when the native input event fires (key-by-key typing)', () => {
    const onChangeText = jest.fn()
    renderWithTamagui(<ControlledInput onChangeText={onChangeText} />)

    const input = screen.getByTestId('unitag-input')
    fireEvent.input(input, { target: { value: 'pwmgmtprobe' } })

    expect(onChangeText).toHaveBeenCalledWith('pwmgmtprobe')
    expect((input as HTMLInputElement).value).toBe('pwmgmtprobe')
  })
})
