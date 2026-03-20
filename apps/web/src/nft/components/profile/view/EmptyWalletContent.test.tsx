import { EmptyWalletModule } from 'nft/components/profile/view/EmptyWalletContent'
import { render, screen, waitFor } from 'test-utils/render'

describe('EmptyWalletContent.tsx', () => {
  it('matches base snapshot', async () => {
    const { asFragment } = render(
      <>
        <EmptyWalletModule type="nft" />
        <EmptyWalletModule type="token" />
        <EmptyWalletModule type="activity" />
        <EmptyWalletModule type="pool" />
      </>,
    )
    // Wait for ConnectionProvider and child effects to settle so no "not wrapped in act" update
    await waitFor(() => {
      expect(screen.getAllByTestId('nft-explore-nfts-button').length).toBeGreaterThan(0)
    })
    expect(asFragment()).toMatchSnapshot()
  })
})
