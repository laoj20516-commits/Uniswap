import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  buildDefaultUniswapWalletCapabilities,
  buildUnsupportedWalletCapabilitiesForChainIds,
  buildUniswapWalletCapabilitiesForChainIds,
  parseWalletGetCapabilitiesChainIds,
  resolveEmbeddedWalletGetCapabilities,
  resolveUniswapWalletGetCapabilities,
  toHexChainId,
} from 'uniswap/src/features/smartWallet/eip7702/walletGetCapabilities'

describe('walletGetCapabilities', () => {
  it('should include atomic and eip7702 for supported chains', () => {
    const capabilities = buildUniswapWalletCapabilitiesForChainIds([UniverseChainId.Mainnet])
    expect(capabilities['0x1']).toEqual({
      atomic: { status: 'supported', optional: false },
      eip7702: { status: 'supported', optional: false },
    })
  })

  it('should omit unsupported chain ids', () => {
    expect(buildUniswapWalletCapabilitiesForChainIds([999999])).toEqual({})
  })

  it('should format hex chain ids', () => {
    expect(toHexChainId(1)).toBe('0x1')
    expect(toHexChainId(10)).toBe('0xa')
  })

  it('should build default capabilities for all EIP-7702 chains', () => {
    const capabilities = buildDefaultUniswapWalletCapabilities()
    expect(capabilities['0x1']?.eip7702?.status).toBe('supported')
    expect(Object.keys(capabilities).length).toBeGreaterThan(5)
  })

  it('should parse chainIds from EIP-5792 params[1], not the EOA in params[0]', () => {
    expect(
      parseWalletGetCapabilitiesChainIds([
        '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
        ['0x1', '0x2105'],
      ]),
    ).toEqual([UniverseChainId.Mainnet, UniverseChainId.Base])
    expect(
      parseWalletGetCapabilitiesChainIds(['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266']),
    ).toBeNull()
  })

  it('should resolve Uniswap wallet_getCapabilities using params[1] chainIds', () => {
    expect(
      resolveUniswapWalletGetCapabilities([
        '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
        ['0x1'],
      ]),
    ).toEqual(buildUniswapWalletCapabilitiesForChainIds([UniverseChainId.Mainnet]))
  })

  it('should advertise unsupported atomic/eip7702 for embedded wallet', () => {
    expect(
      resolveEmbeddedWalletGetCapabilities(
        ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', ['0x1', '0x2105']],
        UniverseChainId.Mainnet,
      ),
    ).toEqual(
      buildUnsupportedWalletCapabilitiesForChainIds([
        UniverseChainId.Mainnet,
        UniverseChainId.Base,
      ]),
    )
    expect(
      resolveEmbeddedWalletGetCapabilities(
        ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'],
        UniverseChainId.Mainnet,
      ),
    ).toEqual(buildUnsupportedWalletCapabilitiesForChainIds([UniverseChainId.Mainnet]))
  })
})
