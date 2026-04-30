import Identicon, { IdenticonType, useIdenticonType } from 'components/Identicon'
import { screen } from 'test-utils/render'
import { renderAndFlush, renderHookAndFlush } from 'test-utils/renderAndFlush'
import { useENSAvatar } from 'uniswap/src/features/ens/api'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'

jest.mock('uniswap/src/features/unitags/hooks', () => ({
  useUnitagByAddress: jest.fn(),
}))

jest.mock('uniswap/src/features/ens/api', () => ({
  ...jest.requireActual<typeof import('uniswap/src/features/ens/api')>('uniswap/src/features/ens/api'),
  useENSAvatar: jest.fn(),
}))

const ADDRESS = '0x9984b4b4E408e8D618A879e5315BD30952c89103' as const

function stubUnitagIdle(): ReturnType<typeof useUnitagByAddress> {
  return {
    unitag: undefined,
    loading: false,
    pending: false,
    fetching: false,
  }
}

function stubEnsIdle(): Pick<ReturnType<typeof useENSAvatar>, 'data' | 'isLoading' | 'isPending' | 'isFetching'> {
  return {
    data: undefined,
    isLoading: false,
    isPending: false,
    isFetching: false,
  }
}

describe('useIdenticonType', () => {
  beforeEach(() => {
    jest.mocked(useUnitagByAddress).mockReset().mockReturnValue(stubUnitagIdle())
    jest.mocked(useENSAvatar).mockReset().mockReturnValue(stubEnsIdle() as ReturnType<typeof useENSAvatar>)
  })

  it('should return undefined when account is missing', async () => {
    const { result } = await renderHookAndFlush(() => useIdenticonType(undefined))
    expect(result.current).toBeUndefined()
  })

  it('should return LOADING while unitag query is loading', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: undefined,
      loading: true,
      pending: true,
      fetching: true,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: undefined,
      isLoading: false,
      isPending: false,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.LOADING)
  })

  it('should return LOADING when unitag resolved but ENS avatar is still loading', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: undefined,
      loading: false,
      pending: false,
      fetching: false,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: undefined,
      isLoading: true,
      isPending: true,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.LOADING)
  })

  it('should return UNICON when neither unitag avatar nor ENS avatar applies', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: undefined,
      loading: false,
      pending: false,
      fetching: false,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: undefined,
      isLoading: false,
      isPending: false,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.UNICON)
  })

  it('should return ENS_AVATAR when ENS avatar URL is available and unitag has no profile image', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: { username: 'x', metadata: {} } as NonNullable<
        ReturnType<typeof useUnitagByAddress>['unitag']
      >,
      loading: false,
      pending: false,
      fetching: false,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: 'https://example.com/ens-avatar.png',
      isLoading: false,
      isPending: false,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.ENS_AVATAR)
  })

  it('should return UNITAG_PROFILE_PICTURE when unitag metadata includes avatar', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: {
        username: 'hayden',
        metadata: { avatar: 'https://example.com/unitag.png' },
      } as NonNullable<ReturnType<typeof useUnitagByAddress>['unitag']>,
      loading: false,
      pending: false,
      fetching: false,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: undefined,
      isLoading: false,
      isPending: false,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    const { result } = await renderHookAndFlush(() => useIdenticonType(ADDRESS))
    expect(result.current).toBe(IdenticonType.UNITAG_PROFILE_PICTURE)
  })
})

describe('Identicon', () => {
  beforeEach(() => {
    jest.mocked(useUnitagByAddress).mockReset().mockReturnValue(stubUnitagIdle())
    jest.mocked(useENSAvatar).mockReset().mockReturnValue(stubEnsIdle() as ReturnType<typeof useENSAvatar>)
  })

  it('should not render identicon markup when account is missing', async () => {
    const { container } = await renderAndFlush(<Identicon account={undefined} size={36} />)
    expect(screen.queryByTestId('IdenticonLoader')).not.toBeInTheDocument()
    // Provider tree may still mount wrapper nodes; Identicon itself returns null (no SVG from Unicon)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('should show loader while dependencies are loading then Unicon when idle', async () => {
    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: undefined,
      loading: true,
      pending: true,
      fetching: true,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: undefined,
      isLoading: false,
      isPending: false,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    const { rerender } = await renderAndFlush(<Identicon account={ADDRESS} size={36} />)
    expect(screen.getByTestId('IdenticonLoader')).toBeInTheDocument()

    jest.mocked(useUnitagByAddress).mockReturnValue({
      unitag: undefined,
      loading: false,
      pending: false,
      fetching: false,
    })
    jest.mocked(useENSAvatar).mockReturnValue({
      data: undefined,
      isLoading: false,
      isPending: false,
      isFetching: false,
    } as ReturnType<typeof useENSAvatar>)

    rerender(<Identicon account={ADDRESS} size={36} />)
    expect(screen.queryByTestId('IdenticonLoader')).not.toBeInTheDocument()
    expect(document.querySelector('svg')).toBeTruthy()
  })
})
