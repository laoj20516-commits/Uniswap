import { EmptyWalletModule } from 'nft/components/profile/view/EmptyWalletContent'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('EmptyWalletContent.tsx', () => {
  it('matches base snapshot', async () => {
    const { asFragment } = await renderAndFlush(
      <>
        <EmptyWalletModule type="nft" />
        <EmptyWalletModule type="token" />
        <EmptyWalletModule type="activity" />
        <EmptyWalletModule type="pool" />
      </>,
    )
    // Wait for ConnectionProvider and child effects to settle so no "not wrapped in act" update
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Explore NFTs/i }).length).toBeGreaterThan(0)
    })
    expect(asFragment()).toMatchSnapshot()
  })
})
