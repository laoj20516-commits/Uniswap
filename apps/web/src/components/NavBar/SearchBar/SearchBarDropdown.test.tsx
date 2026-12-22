import { SearchBarDropdown } from 'components/NavBar/SearchBar/SearchBarDropdown'
import { useDisableNFTRoutes } from 'hooks/useDisableNFTRoutes'
import { mocked } from 'test-utils/mocked'
import { renderAndFlush } from 'test-utils/renderAndFlush'

jest.mock('hooks/useDisableNFTRoutes', () => ({
  useDisableNFTRoutes: jest.fn(),
}))

const SearchBarDropdownProps = {
  toggleOpen: () => void 0,
  tokens: [],
  queryText: '',
  hasInput: false,
  isLoading: false,
}

describe('load popular tokens in searchbar', () => {
  it('should render popular tokens', async () => {
    mocked(useDisableNFTRoutes).mockReturnValue(false)
    const { container } = await renderAndFlush(<SearchBarDropdown {...SearchBarDropdownProps} />)
    expect(container).toHaveTextContent('Popular tokens')
  })
})
