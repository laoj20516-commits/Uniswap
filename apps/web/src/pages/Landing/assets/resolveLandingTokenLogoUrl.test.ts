import { resolveLandingTokenLogoUrl } from 'pages/Landing/assets/resolveLandingTokenLogoUrl'

describe('resolveLandingTokenLogoUrl', () => {
  it('should route i.seadn.io logos through image-proxy instead of direct CDN', () => {
    const remote =
      'https://i.seadn.io/gae/vfYB4RarIqixy2-wyfP4lIdK6fsOT8uNrmKxvYCJdjdRwAMj2ZjC2zTSxL-YKky0s-4Pb6eML7ze3Ouj54HrpUlfSWx52xF_ZK2TYw?auto=format&dpr=1&w=750'
    const resolved = resolveLandingTokenLogoUrl(remote)

    expect(resolved).toBe(`/api/image-proxy?url=${encodeURIComponent(remote)}`)
    expect(resolved).not.toContain('https://i.seadn.io')
  })

  it('should map raw GitHub token logos to /web mirror paths', () => {
    const remote =
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png'
    expect(resolveLandingTokenLogoUrl(remote)).toBe(
      '/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
    )
  })

  it('should leave bundled relative paths unchanged', () => {
    expect(resolveLandingTokenLogoUrl('/static/media/eth.abc123.png')).toBe('/static/media/eth.abc123.png')
  })
})
