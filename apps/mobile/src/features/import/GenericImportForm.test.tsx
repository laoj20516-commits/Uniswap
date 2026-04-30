import React from 'react'
import { GenericImportForm } from 'src/features/import/GenericImportForm'
import { render, screen } from '@testing-library/react-native'
import { noOpFunction } from 'utilities/src/test/utils'

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(() => ({ short: false })),
}))

jest.mock('ui/src', () => ({
  Flex: ({ children }: { children?: React.ReactNode }) => {
    const { View } = require('react-native')
    return <View>{children}</View>
  },
  Text: ({ children }: { children?: React.ReactNode }) => {
    const { Text } = require('react-native')
    return <Text>{children}</Text>
  },
}))

jest.mock('src/features/import/InputWithSuffix', () => ({
  __esModule: true,
  default: ({ value, onChangeText }: { value?: string; onChangeText?: (text: string) => void }) => (
    (() => {
      const { TextInput } = require('react-native')
      return <TextInput value={value} onChangeText={onChangeText} />
    })()
  ),
}))

jest.mock('uniswap/src/features/telemetry/Trace', () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}))

jest.mock('uniswap/src/components/buttons/PasteButton', () => ({
  __esModule: true,
  default: () => null,
}))

describe(GenericImportForm, () => {
  it('renders a placeholder when there is no value', () => {
    const tree = render(
      <GenericImportForm errorMessage={undefined} placeholderLabel="seed phrase" value={undefined} onChange={noOpFunction} />,
    )

    expect(screen.getByText('seed phrase')).toBeTruthy()
    expect(tree.toJSON()).toBeTruthy()
  })

  it('renders a value', () => {
    render(
      <GenericImportForm errorMessage={undefined} placeholderLabel="seed phrase" value="hello" onChange={noOpFunction} />,
    )

    expect(screen.queryByText('seed phrase')).toBeNull()
    expect(screen.getByDisplayValue('hello')).toBeTruthy()
  })

  it('renders an error message', () => {
    render(
      <GenericImportForm
        errorMessage="there is an error"
        placeholderLabel="seed phrase"
        value="wrong value"
        onChange={noOpFunction}
      />,
    )

    expect(screen.getByText('there is an error')).toBeTruthy()
  })
})
