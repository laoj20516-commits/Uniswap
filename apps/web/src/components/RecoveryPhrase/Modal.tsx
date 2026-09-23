import { ModalContent } from 'components/NavBar/DownloadApp/Modal/Content'
import { useModalState } from 'hooks/useModalState'
import { usePasskeyAuthWithHelpModal } from 'hooks/usePasskeyAuthWithHelpModal'
import { useAtom } from 'jotai'
import ms from 'ms'
import { useEffect, useRef, useState } from 'react'
import { X } from 'react-feather'
import { useTranslation } from 'react-i18next'
import {
  coalesceRecoveryPhraseExport,
  parseRecoveryPhraseWords,
  recoveryPhraseSeedWordsAtom,
} from 'state/recoveryPhraseSeedWords'
import { CopyHelper } from 'theme/components/CopyHelper'
import { ClickableTamaguiStyle } from 'theme/components/styles'
import { Flex, Loader, Text, styled } from 'ui/src'
import { EyeSlash } from 'ui/src/components/icons/EyeSlash'
import { LockedDocument } from 'ui/src/components/icons/LockedDocument'
import { zIndexes } from 'ui/src/theme'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { exportSeedPhrase } from 'uniswap/src/features/passkey/utils'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { getLogger } from 'utilities/src/logger/logger'
import { useEvent, useOnClickOutside } from 'utilities/src/react/hooks'

const StyledX = styled(X, {
  color: '$neutral2',
  zIndex: 1,
  ...ClickableTamaguiStyle,
})

function Seed({
  seed,
  position,
  revealed,
}: {
  seed?: string
  position: number
  revealed?: boolean
}) {
  return seed ? (
    revealed ? (
      <Flex flexDirection="row" gap="$gap8">
        <Text variant="body2" lineHeight="24px" color="$neutral2" width="$gap16">
          {position}
        </Text>
        <Text variant="body2" lineHeight="24px">
          {seed}
        </Text>
      </Flex>
    ) : (
      <Flex
        flexShrink={0}
        width="100%"
        height="16px"
        mb="$padding8"
        backgroundColor="$surface3"
        borderRadius="$rounded16"
      />
    )
  ) : (
    <Loader.Box flexShrink={0} width="100%" height="18px" mb="$padding8" />
  )
}

export function RecoveryPhraseModal() {
  const { t } = useTranslation()
  const { isOpen, closeModal } = useModalState(ModalName.RecoveryPhrase)
  const [seedPhrase, setSeedPhrase] = useAtom(recoveryPhraseSeedWordsAtom)
  const [isRevealed, setIsRevealed] = useState(false)
  const hideRevealTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearHideRevealTimeout = useEvent(() => {
    if (hideRevealTimeoutRef.current !== null) {
      clearTimeout(hideRevealTimeoutRef.current)
      hideRevealTimeoutRef.current = null
    }
  })

  const applyExportedPhrase = useEvent((phrase: string | undefined) => {
    // Never clear an already-exported phrase on undefined (e.g. cancelled follow-up export).
    if (phrase === undefined) {
      return
    }
    const words = parseRecoveryPhraseWords(phrase)
    if (!words) {
      getLogger().error(new Error('Recovery phrase export returned unexpected word count'), {
        tags: { file: 'RecoveryPhrase/Modal.tsx', function: 'applyExportedPhrase' },
        extra: { wordCount: phrase.trim().split(/\s+/).filter(Boolean).length },
      })
      return
    }
    setSeedPhrase(words)
  })

  const handleClose = useEvent(() => {
    clearHideRevealTimeout()
    closeModal()
    setIsRevealed(false)
    setSeedPhrase(undefined)
  })

  const seedPhraseContentRef = useRef<HTMLDivElement>(null)
  useOnClickOutside(
    seedPhraseContentRef,
    isRevealed ? () => setIsRevealed(false) : undefined,
  )

  const { mutateAsync: exportSeedPhraseAsync } = usePasskeyAuthWithHelpModal(
    async (): Promise<string | undefined> => {
      const phrase = await exportSeedPhrase()
      applyExportedPhrase(phrase)
      return phrase
    },
  )
  const exportSeedPhraseAsyncRef = useRef(exportSeedPhraseAsync)
  exportSeedPhraseAsyncRef.current = exportSeedPhraseAsync

  const handleReveal = useEvent(() => {
    setIsRevealed(true)
    clearHideRevealTimeout()
    hideRevealTimeoutRef.current = setTimeout(() => {
      setIsRevealed(false)
      hideRevealTimeoutRef.current = null
    }, ms('1m'))
  })

  useEffect(() => {
    if (!isOpen) {
      return
    }
    void coalesceRecoveryPhraseExport(async () => {
      // Only the first coalesced runner clears — StrictMode remount must not wipe words mid-export.
      setSeedPhrase(undefined)
      setIsRevealed(false)
      return exportSeedPhraseAsyncRef.current()
    })
      .then((phrase) => {
        applyExportedPhrase(phrase)
      })
      .catch(() => undefined)
  }, [applyExportedPhrase, isOpen, setSeedPhrase])

  useEffect(() => {
    return () => {
      clearHideRevealTimeout()
    }
  }, [clearHideRevealTimeout])

  return (
    <Modal
      position="relative"
      name={ModalName.RecoveryPhrase}
      isModalOpen={isOpen}
      onClose={handleClose}
      maxWidth={464}
      zIndex={zIndexes.popover}
    >
      <Flex position="absolute" top="32px" right="32px">
        <StyledX onClick={handleClose} />
      </Flex>
      <ModalContent
        title={t('setting.recoveryPhrase.title')}
        subtext={t('setting.recoveryPhrase.view.warning.message1')}
        header={
          <Flex p="$spacing12" background="$surface3" borderRadius="$rounded12">
            <LockedDocument size="$icon.24" />
          </Flex>
        }
        maxWidth={undefined}
      >
        <Flex
          p="$spacing32"
          gap="$spacing36"
          flexDirection="row"
          borderRadius="$rounded20"
          borderWidth="1px"
          borderStyle="solid"
          borderColor="$surface2"
          width="100%"
          position="relative"
          backgroundColor="$surface2"
          ref={seedPhraseContentRef}
        >
          {Array.from({ length: 3 }).map((_, i) => (
            <Flex flexShrink={0} key={`recovery-phrase-cover-col-${i}`} gap="$gap16" width="88px">
              {Array.from({ length: 4 }).map((_, j) => {
                const index = i * 4 + j + 1
                return (
                  <Seed
                    key={`recovery-phrase-item-${index}`}
                    seed={seedPhrase?.[index - 1]}
                    position={index}
                    revealed={isRevealed}
                  />
                )
              })}
            </Flex>
          ))}
          {!!seedPhrase && !isRevealed && (
            <Flex
              role="button"
              aria-label={t('common.button.reveal')}
              position="absolute"
              py="$padding8"
              px="10px"
              gap="$gap4"
              flexDirection="row"
              alignItems="center"
              backgroundColor="$surface1"
              borderRadius="$rounded16"
              borderWidth="1px"
              borderStyle="solid"
              borderColor="$surface2"
              top="50%"
              left="50%"
              hoverStyle={{ opacity: 0.6 }}
              cursor="pointer"
              userSelect="none"
              transform="translate(-50%, -50%)" // ClickableTamaguiStyle (animate) breaks this transform
              onPress={handleReveal}
            >
              <EyeSlash minHeight={20} minWidth={20} color="$accent1" />
              <Text variant="buttonLabel3" color="$accent1">
                {t('common.button.reveal')}
              </Text>
            </Flex>
          )}
          {isRevealed && !!seedPhrase && (
            <Flex
              py="$padding8"
              px="10px"
              gap="$gap4"
              opacity={0.8}
              borderRadius="$rounded20"
              background="$surface1"
              borderWidth="1px"
              borderStyle="solid"
              borderColor="$surface3"
              position="absolute"
              left="50%"
              top="0"
              transform="translate(-50%, -50%)" // ClickableTamaguiStyle (animate) breaks this transform
              zIndex={1}
              hoverStyle={{ opacity: 0.6 }}
              cursor="pointer"
              userSelect="none"
              onPress={() => {
                clearHideRevealTimeout()
                hideRevealTimeoutRef.current = setTimeout(() => {
                  setIsRevealed(false)
                  hideRevealTimeoutRef.current = null
                }, 500) // Allows Copy animation to finish before hiding
              }}
            >
              <CopyHelper iconSize={20} iconPosition="left" toCopy={seedPhrase.join(' ')}>
                {t('common.button.copy')}
              </CopyHelper>
            </Flex>
          )}
        </Flex>
      </ModalContent>
    </Modal>
  )
}
