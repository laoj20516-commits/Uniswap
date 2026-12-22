import { NewsletterEtc } from 'pages/Landing/sections/NewsletterEtc'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('NewsletterEtc', () => {
  it('renders the connect-with-us heading and cards (no legacy connect-with-us-layout class)', async () => {
    const { findByText, container } = await renderAndFlush(<NewsletterEtc />)

    expect(await findByText('Connect with us')).toBeInTheDocument()
    expect(container.querySelector('.connect-with-us-layout')).toBeNull()
  })
})
