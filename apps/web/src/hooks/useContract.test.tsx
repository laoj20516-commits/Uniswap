import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  useContract,
  useInterfaceMulticall,
  usePairContract,
  useTokenContract,
  useV2MigratorContract,
  useV3NFTPositionManagerContract,
  useV4NFTPositionManagerContract,
  useWETHContract,
} from 'hooks/useContract'
import { MULTICALL_ADDRESSES, NONFUNGIBLE_POSITION_MANAGER_ADDRESSES, V3_MIGRATOR_ADDRESSES } from '@uniswap/sdk-core'
import { WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { InterfaceEventName } from 'uniswap/src/features/telemetry/events'
import { getContract } from 'utilities/src/contracts/getContract'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { useAccount } from 'hooks/useAccount'
import { useEthersProvider } from 'hooks/useEthersProvider'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('hooks/useEthersProvider', () => ({
  useEthersProvider: jest.fn(),
}))

jest.mock('utilities/src/contracts/getContract', () => ({
  getContract: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/send', () => {
  const actual = jest.requireActual('uniswap/src/features/telemetry/send')
  return {
    ...actual,
    sendAnalyticsEvent: jest.fn(),
  }
})

const mockedUseAccount = jest.mocked(useAccount)
const mockedUseEthersProvider = jest.mocked(useEthersProvider)
const mockedGetContract = jest.mocked(getContract)
const mockedSendAnalyticsEvent = jest.mocked(sendAnalyticsEvent)

describe('useContract hooks', () => {
  const provider = { id: 'provider' } as any
  const fakeContract = { address: '0x1111111111111111111111111111111111111111' } as any

  beforeEach(() => {
    mockedUseAccount.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x2222222222222222222222222222222222222222',
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mockedUseEthersProvider.mockReturnValue(provider)
    mockedGetContract.mockReturnValue(fakeContract)
    mockedGetContract.mockClear()
    mockedSendAnalyticsEvent.mockClear()
  })

  it('returns null when address or ABI or provider is missing', async () => {
    mockedUseEthersProvider.mockReturnValue(undefined as any)
    const { result } = await renderHookAndFlush(() =>
      useContract('0xabc', [] as any, true, UniverseChainId.Mainnet),
    )
    expect(result.current).toBeNull()
  })

  it('creates contract with signer address when allowed', async () => {
    const { result } = await renderHookAndFlush(() =>
      useContract('0xabc', [] as any, true, UniverseChainId.Mainnet),
    )
    expect(result.current).toBe(fakeContract)
    expect(mockedGetContract).toHaveBeenCalledWith(
      '0xabc',
      expect.any(Array),
      provider,
      '0x2222222222222222222222222222222222222222',
    )
  })

  it('creates contract without signer when disabled', async () => {
    await renderHookAndFlush(() => useContract('0xabc', [] as any, false, UniverseChainId.Mainnet))
    expect(mockedGetContract).toHaveBeenCalledWith('0xabc', expect.any(Array), provider, undefined)
  })

  it('logs warning and returns null when getContract throws', async () => {
    mockedGetContract.mockImplementation(() => {
      throw new Error('boom')
    })
    const { result } = await renderHookAndFlush(() =>
      useContract('0xabc', [] as any, true, UniverseChainId.Mainnet),
    )
    expect(result.current).toBeNull()
  })

  it('useV2MigratorContract wires address and chain correctly', async () => {
    await renderHookAndFlush(() => useV2MigratorContract())
    expect(mockedGetContract).toHaveBeenCalledWith(
      V3_MIGRATOR_ADDRESSES[UniverseChainId.Mainnet],
      expect.any(Array),
      provider,
      '0x2222222222222222222222222222222222222222',
    )
  })

  it('useTokenContract/useWETHContract/usePairContract/useInterfaceMulticall wire params', async () => {
    await renderHookAndFlush(() => useTokenContract('0xtoken', true, UniverseChainId.Mainnet))
    await renderHookAndFlush(() => useWETHContract(true, UniverseChainId.Mainnet))
    await renderHookAndFlush(() => usePairContract('0xpair', true))
    await renderHookAndFlush(() => useInterfaceMulticall(UniverseChainId.Mainnet))

    expect(mockedGetContract).toHaveBeenCalledWith('0xtoken', expect.any(Array), provider, expect.any(String))
    expect(mockedGetContract).toHaveBeenCalledWith(
      WRAPPED_NATIVE_CURRENCY[UniverseChainId.Mainnet]?.address,
      expect.any(Array),
      provider,
      expect.any(String),
    )
    expect(mockedGetContract).toHaveBeenCalledWith('0xpair', expect.any(Array), provider, expect.any(String))
    expect(mockedGetContract).toHaveBeenCalledWith(
      MULTICALL_ADDRESSES[UniverseChainId.Mainnet],
      expect.any(Array),
      provider,
      undefined,
    )
  })

  it('sends analytics when v3/v4 position manager contracts exist and account connected', async () => {
    await renderHookAndFlush(() => useV3NFTPositionManagerContract(true, UniverseChainId.Mainnet))
    await renderHookAndFlush(() => useV4NFTPositionManagerContract(true, UniverseChainId.Mainnet))

    expect(mockedGetContract).toHaveBeenCalledWith(
      NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[UniverseChainId.Mainnet],
      expect.any(Array),
      provider,
      expect.any(String),
    )
    expect(mockedSendAnalyticsEvent).toHaveBeenCalledWith(
      InterfaceEventName.WALLET_PROVIDER_USED,
      expect.objectContaining({
        source: 'useV3NFTPositionManagerContract',
      }),
    )
    expect(mockedSendAnalyticsEvent).toHaveBeenCalledWith(
      InterfaceEventName.WALLET_PROVIDER_USED,
      expect.objectContaining({
        source: 'useV4NFTPositionManagerContract',
      }),
    )
  })

  it('does not send analytics when account is disconnected', async () => {
    mockedUseAccount.mockReturnValue(createMockAppAccountDisconnected())

    await renderHookAndFlush(() => useV3NFTPositionManagerContract(true, UniverseChainId.Mainnet))
    await renderHookAndFlush(() => useV4NFTPositionManagerContract(true, UniverseChainId.Mainnet))

    expect(mockedSendAnalyticsEvent).not.toHaveBeenCalled()
  })
})

