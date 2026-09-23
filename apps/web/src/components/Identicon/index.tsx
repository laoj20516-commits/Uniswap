import { LoaderV3 } from 'components/Icons/LoadingSpinner'
import ENSAvatarIcon from 'components/Identicon/ENSAvatarIcon'
import { UnitagProfilePicture } from 'components/UnitagProfilePicture'
import styled from 'lib/styled-components'
import { fadeInAnimation } from 'theme/components/FadePresence'
import { Unicon } from 'ui/src'
import { useENSAvatar } from 'uniswap/src/features/ens/api'
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

export enum IdenticonType {
  LOADING = 'loading',
  UNITAG_PROFILE_PICTURE = 'unitagProfilePicture',
  ENS_AVATAR = 'ensAvatar',
  UNICON = 'unicon',
}

export function useIdenticonType(account?: string) {
  // Unitags HTTP can flake under Playwright; keep that skip. ENS avatar must still hit
  // browser → `/api/rpc` → Anvil-first (same path as useENSName) — do not gate on Anvil.
  const skipUnitagLookup = isPlaywrightEnv() || isLocalAnvilForkEnabled()
  const { unitag, loading: unitagLoading } = useUnitagByAddress(
    skipUnitagLookup ? undefined : (account as `0x${string}` | undefined),
  )
  const { data: avatar, isLoading: ensAvatarLoading } = useENSAvatar(account)

  if (!account) {
    return undefined
  }

  if (unitagLoading) {
    return IdenticonType.LOADING
  } else if (unitag?.metadata?.avatar) {
    return IdenticonType.UNITAG_PROFILE_PICTURE
  } else if (avatar) {
    return IdenticonType.ENS_AVATAR
  } else if (ensAvatarLoading) {
    return IdenticonType.LOADING
  } else {
    return IdenticonType.UNICON
  }
}

const FadeInContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  ${fadeInAnimation}
`

export default function Identicon({ account, size }: { account?: string; size: number }) {
  const identiconType = useIdenticonType(account)
  if (!account) {
    return null
  }

  switch (identiconType) {
    case IdenticonType.LOADING:
      return <LoaderV3 size={size + 'px'} data-testid={TestID.IdenticonLoader} />
    case IdenticonType.UNITAG_PROFILE_PICTURE:
      return (
        <FadeInContainer>
          <UnitagProfilePicture account={account} size={size} />
        </FadeInContainer>
      )
    case IdenticonType.ENS_AVATAR:
      return (
        <FadeInContainer>
          <ENSAvatarIcon account={account} size={size} />
        </FadeInContainer>
      )
    case IdenticonType.UNICON:
      return (
        <FadeInContainer>
          <Unicon address={account} size={size} />
        </FadeInContainer>
      )
    default:
      return null
  }
}
