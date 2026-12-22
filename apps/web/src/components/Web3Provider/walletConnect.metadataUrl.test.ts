import { resolveWalletConnectMetadataUrl } from 'components/Web3Provider/walletConnect'

describe('resolveWalletConnectMetadataUrl', () => {
  it('should use the page origin for LAN / WSL hosts (WalletConnect metadata must match document)', () => {
    expect(resolveWalletConnectMetadataUrl('http://172.30.16.1:3000')).toBe('http://172.30.16.1:3000')
    expect(resolveWalletConnectMetadataUrl('http://localhost:3000/')).toBe('http://localhost:3000')
  })

  it('should fall back to configured DOMAIN when origin is unavailable', () => {
    expect(resolveWalletConnectMetadataUrl('')).toBe('http://localhost:3000')
  })
})
