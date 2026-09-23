import { AddressDisplay } from 'components/AccountDetails/AddressDisplay'
import { AUTHENTICATED_HEADER_TEST_ACCOUNT } from 'components/AccountDrawer/authenticatedHeaderTestFixtures'
import userEvent from '@testing-library/user-event'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { webTestQueryClient } from 'test-utils/webTestQueryClient'
import { shortenAddress } from 'utilities/src/addresses'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

const TEST_ACCOUNT = AUTHENTICATED_HEADER_TEST_ACCOUNT

describe('AddressDisplay', () => {
  it('should render shortened address inside Text when no ENS or unitag', async () => {
    await renderAndFlush(<AddressDisplay address={TEST_ACCOUNT} />)

    const shortened = shortenAddress(TEST_ACCOUNT)
    expect(screen.getByText(shortened)).toBeInTheDocument()
    expect(screen.queryByText('.', { exact: true })).not.toBeInTheDocument()
  })

  it('should render unitag username when unitags API returns a username', async () => {
    webTestQueryClient.setQueryData(
      [ReactQueryCacheKey.UnitagsApi, 'address', { address: TEST_ACCOUNT }],
      { username: 'jestunitag', address: TEST_ACCOUNT },
    )

    await renderAndFlush(<AddressDisplay address={TEST_ACCOUNT} />)

    await waitFor(() => {
      expect(screen.getByText('jestunitag')).toBeInTheDocument()
    })
    expect(screen.queryByText(shortenAddress(TEST_ACCOUNT))).not.toBeInTheDocument()
  })

  it('should wrap address in CopyHelper when enableCopyAddress is true', async () => {
    const user = userEvent.setup()
    const { container } = await renderAndFlush(
      <AddressDisplay address={TEST_ACCOUNT} enableCopyAddress />,
    )

    const shortened = shortenAddress(TEST_ACCOUNT)
    const label = screen.getByText(shortened)
    expect(label).toBeInTheDocument()

    await user.hover(label.closest('[role="button"]') ?? label)
    await waitFor(() => {
      expect(container.querySelector('svg')).toBeTruthy()
    })
  })

})
