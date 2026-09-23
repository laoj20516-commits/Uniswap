import type { OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import type { TokenSelectorOption } from 'uniswap/src/components/lists/items/types'

/** Props read from mocked {@link TokenSelectorList} in selector list tests. */
export type TokenSelectorListMockProps = {
  sections?: OnchainItemSection<TokenSelectorOption>[]
  hasError?: boolean
  errorText?: string
}

export function lastTokenSelectorListMockProps(
  mockTokenSelectorList: jest.Mock,
): TokenSelectorListMockProps {
  const lastCall = mockTokenSelectorList.mock.calls[mockTokenSelectorList.mock.calls.length - 1]
  return (lastCall?.[0] as TokenSelectorListMockProps | undefined) ?? {}
}
