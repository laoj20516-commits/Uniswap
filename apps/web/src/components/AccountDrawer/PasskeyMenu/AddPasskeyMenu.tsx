import {
  GenericPasskeyMenuModal,
  PasskeyMenuModalState,
} from 'components/AccountDrawer/PasskeyMenu/PasskeyMenuModal'
import { useAccount } from 'hooks/useAccount'
import { usePasskeyAuthWithHelpModal } from 'hooks/usePasskeyAuthWithHelpModal'
import { getDefaultStore } from 'jotai'
import { Dispatch, SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { passkeyMenuVerifyCredentialAtom } from 'state/passkeyMenuVerifyCredential'
import { ClickableTamaguiStyle } from 'theme/components/styles'
import { Flex, Text, TouchableArea } from 'ui/src'
import { ChevronLeft } from 'ui/src/components/icons/ChevronLeft'
import { Cloud } from 'ui/src/components/icons/Cloud'
import { Mobile } from 'ui/src/components/icons/Mobile'
import { Passkey } from 'ui/src/components/icons/Passkey'
import { colors } from 'ui/src/theme'
import {
  AuthenticatorAttachment,
  registerNewAuthenticator,
} from 'uniswap/src/features/passkey/embeddedWallet'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { ElementName, ModalName } from 'uniswap/src/features/telemetry/events'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'

export function AddPasskeyMenu({
  show,
  setPasskeyMenuModalState,
  refreshAuthenticators,
  credential,
  numAuthenticators,
}: {
  show: boolean
  setPasskeyMenuModalState: Dispatch<SetStateAction<PasskeyMenuModalState | undefined>>
  refreshAuthenticators: () => void | Promise<void>
  credential?: string
  numAuthenticators: number
}) {
  const { t } = useTranslation()
  const account = useAccount()
  // Username is optional for RegisterNewAuthenticator — do not block CTA on unitag fetch.
  const { unitag } = useUnitagByAddress(account.address)
  const newPasskeyUsername = unitag?.username
    ? `${unitag.username} (${numAuthenticators + 1})`
    : undefined

  const { mutate: registerAuthenticator } = usePasskeyAuthWithHelpModal(
    async (authenticatorAttachment: AuthenticatorAttachment) => {
      const existingCredential =
        getDefaultStore().get(passkeyMenuVerifyCredentialAtom) ?? credential
      if (!existingCredential) {
        throw new Error('Missing verify credential before registering a new passkey')
      }
      const registered = await registerNewAuthenticator({
        authenticatorAttachment,
        existingCredential,
        username: newPasskeyUsername,
      })
      if (!registered) {
        throw new Error('RegisterNewAuthenticator did not complete')
      }
      await refreshAuthenticators()
    },
    {
      onSettled: () => {
        setPasskeyMenuModalState(undefined)
      },
    },
  )

  return (
    <Trace logImpression modal={ModalName.AddPasskey}>
      <GenericPasskeyMenuModal show={show} onClose={() => setPasskeyMenuModalState(undefined)}>
        <Flex
          alignItems="center"
          justifyContent="center"
          background="$surface2"
          borderRadius="$rounded12"
          p="$padding12"
          width="min-content"
        >
          <Passkey size="$icon.24" color="$neutral1" />
        </Flex>
        <Flex gap="$gap8" pb="$padding8">
          <Text textAlign="center" variant="subheading1">
            {t('common.passkeys.add')}
          </Text>
          <Text textAlign="center" variant="body3" color="$neutral2">
            {t('common.passkeys.add.description')}
          </Text>
        </Flex>
        <Trace logPress element={ElementName.AddPasskeyPlatform}>
          <TouchableArea
            role="button"
            aria-label={t('common.device')}
            onPress={() => registerAuthenticator(AuthenticatorAttachment.PLATFORM)}
            width="100%"
          >
            <Flex
              row
              gap="$gap12"
              justifyContent="center"
              alignItems="center"
              width="100%"
              {...ClickableTamaguiStyle}
            >
              <Flex
                p="$padding6"
                background={colors.pinkLight}
                borderRadius="$rounded6"
                height="min-content"
              >
                <Cloud size="$icon.20" color="$accent1" />
              </Flex>
              <Flex>
                <Text variant="body2">{t('common.device')}</Text>
                <Text variant="body3" color="$neutral2">
                  {t('account.passkey.type.platform')}
                </Text>
              </Flex>
              <ChevronLeft size="$icon.16" color="$neutral2" ml="auto" />
            </Flex>
          </TouchableArea>
        </Trace>
        <Trace logPress element={ElementName.AddPasskeyCrossPlatform}>
          <TouchableArea
            onPress={() => registerAuthenticator(AuthenticatorAttachment.CROSS_PLATFORM)}
            width="100%"
          >
            <Flex
              row
              gap="$gap12"
              justifyContent="center"
              alignItems="center"
              width="100%"
              {...ClickableTamaguiStyle}
            >
              <Flex
                p="$padding6"
                background={colors.pinkLight}
                borderRadius="$rounded6"
                height="min-content"
              >
                <Mobile size="$icon.20" color="$accent1" />
              </Flex>
              <Flex>
                <Text variant="body2">{t('common.device.other')}</Text>
                <Text variant="body3" color="$neutral2">
                  {t('account.passkey.type.crossplatform')}
                </Text>
              </Flex>
              <ChevronLeft size="$icon.16" color="$neutral2" ml="auto" />
            </Flex>
          </TouchableArea>
        </Trace>
      </GenericPasskeyMenuModal>
    </Trace>
  )
}
