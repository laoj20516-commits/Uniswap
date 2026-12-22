import { fireEvent } from '@testing-library/react-native'
import { LearnMoreLink } from 'uniswap/src/components/text/LearnMoreLink'
import { ON_PRESS_EVENT_PAYLOAD } from 'uniswap/src/test/fixtures'
import { renderWithProviders } from 'uniswap/src/test/render'
import * as linking from 'uniswap/src/utils/linking'

describe(LearnMoreLink, () => {
  beforeEach(() => {
    jest.spyOn(linking, 'openUri').mockResolvedValue(undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders without error', () => {
    const tree = renderWithProviders(<LearnMoreLink url="https://example.com" />)

    expect(tree).toMatchSnapshot()
  })

  it('renders a learn more link', () => {
    const { queryByText } = renderWithProviders(<LearnMoreLink url="https://example.com" />)

    const learnMoreLink = queryByText('Learn more')

    expect(learnMoreLink).toBeTruthy()
  })

  it('calls openUri when pressed', () => {
    const { getByText } = renderWithProviders(<LearnMoreLink url="https://example.com" />)

    const learnMoreLink = getByText('Learn more')
    fireEvent.press(learnMoreLink, ON_PRESS_EVENT_PAYLOAD)

    expect(linking.openUri).toHaveBeenCalledTimes(1)
    expect(linking.openUri).toHaveBeenCalledWith('https://example.com')
  })
})
