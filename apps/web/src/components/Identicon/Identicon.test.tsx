import Identicon, { IdenticonType, useIdenticonType } from 'components/Identicon'
import { screen } from 'test-utils/render'
import { renderAndFlush, renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockEnsAvatarIdle,
  createMockEnsAvatarLoading,
  createMockEnsAvatarWithUrl,
} from 'test-utils/ensAvatarQueryTestDoubles'
import {
  createMockUnitagIdle,
  createMockUnitagLoading,
  createMockUnitagWithProfile,
} from 'test-utils/unitagByAddressTestDoubles'
import { useENSAvatar } from 'uniswap/src/features/ens/api'
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

jest.mock('uniswap/src/features/unitags/hooks', () => ({
  useUnitagByAddress: jest.fn(),
}))

jest.mock('uniswap/src/features/providers/localAnvilRpc', () => ({
  isLocalAnvilForkEnabled: jest.fn(() => false),
}))

jest.mock('utilities/src/environment/env', () => ({
  ...jest.requireActual<typeof import('utilities/src/environment/env')>('utilities/src/environment/env'),
  isPlaywrightEnv: jest.fn(() => false),
}))

jest.mock('uniswap/src/features/ens/api', () => ({
  ...jest.requireActual<typeof import('uniswap/src/features/ens/api')>('uniswap/src/features/ens/api'),
  useENSAvatar: jest.fn(),
}))

const ADDRESS = '0x9984b4b4E408e8D618A879e5315BD30952c89103' as const

describe('useIdenticonType', () => {
  beforeEach(() => {
    jest.mocked(isLocalAnvilForkEnabled).mockReset().mockReturnValue(false)
    jest.mocked(isPlaywrightEnv).mockReset().mockReturnValue(false)
    jest.mocked(useUnitagByAddress).mockReset().mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReset().mockReturnValue(createMockEnsAvatarIdle())
  })

  it('should return undefined when account is missing', async () => {
    const { result } = await renderHookAndFlush(() => useIdenticonType(undefined))
    expect(result.current).toBeUndefined()
  })

  it('should return LOADING while unitag query is loading', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagLoading())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.LOADING)
  })

  it('should return LOADING when unitag resolved but ENS avatar is still loading', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarLoading())

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.LOADING)
  })

  it('should return UNICON when neither unitag avatar nor ENS avatar applies', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.UNICON)
  })

  it('should still resolve ENS avatar when local Anvil fork is enabled (skip unitags only)', async () => {
    jest.mocked(isLocalAnvilForkEnabled).mockReturnValue(true)
    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    await renderHookAndFlush(() => useIdenticonType(ADDRESS))

    expect(useENSAvatar).toHaveBeenCalledWith(ADDRESS)
    expect(useUnitagByAddress).toHaveBeenCalledWith(undefined)
  })

  it('should skip unitag lookup in Playwright E2E', async () => {
    jest.mocked(isPlaywrightEnv).mockReturnValue(true)
    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    await renderHookAndFlush(() => useIdenticonType(ADDRESS))

    expect(useUnitagByAddress).toHaveBeenCalledWith(undefined)
  })

  it('should return ENS_AVATAR when ENS avatar URL is available and unitag has no profile image', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue(
      createMockUnitagWithProfile({ username: 'x', metadata: {} }),
    )
    jest
      .mocked(useENSAvatar)
      .mockReturnValue(createMockEnsAvatarWithUrl('https://example.com/ens-avatar.png'))

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.ENS_AVATAR)
  })

  it('should return UNITAG_PROFILE_PICTURE when unitag metadata includes avatar', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue(
      createMockUnitagWithProfile({
        username: 'hayden',
        metadata: { avatar: 'https://example.com/unitag.png' },
      }),
    )
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.UNITAG_PROFILE_PICTURE)
  })
})

describe('Identicon', () => {
  beforeEach(() => {
    jest.mocked(isLocalAnvilForkEnabled).mockReset().mockReturnValue(false)
    jest.mocked(isPlaywrightEnv).mockReset().mockReturnValue(false)
    jest.mocked(useUnitagByAddress).mockReset().mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReset().mockReturnValue(createMockEnsAvatarIdle())
  })

  it('should not render identicon markup when account is missing', async () => {
    const { container } = await renderAndFlush(<Identicon account={undefined} size={36} />)
    expect(screen.queryByTestId('IdenticonLoader')).not.toBeInTheDocument()
    // Provider tree may still mount wrapper nodes; Identicon itself returns null (no SVG from Unicon)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('should show loader while dependencies are loading then Unicon when idle', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagLoading())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    const { rerender } = await renderAndFlush(<Identicon account={ADDRESS} size={36} />)
    expect(screen.getByTestId(TestID.IdenticonLoader)).toBeInTheDocument()

    jest.mocked(useUnitagByAddress).mockReturnValue(createMockUnitagIdle())
    jest.mocked(useENSAvatar).mockReturnValue(createMockEnsAvatarIdle())

    rerender(<Identicon account={ADDRESS} size={36} />)
    expect(screen.queryByTestId('IdenticonLoader')).not.toBeInTheDocument()
    expect(document.querySelector('svg')).toBeTruthy()
  })
})
