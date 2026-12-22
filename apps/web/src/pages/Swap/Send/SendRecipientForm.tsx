import Identicon from 'components/Identicon'
import { MouseoverTooltip, TooltipSize } from 'components/Tooltip'
import Column, { AutoColumn } from 'components/deprecated/Column'
import {
  SEND_RECIPIENT_FIELD_ID,
  resolveFormFieldIdentity,
} from 'components/formFieldIdentity'
import { useAccount } from 'hooks/useAccount'
import { useGroupedRecentTransfers } from 'hooks/useGroupedRecentTransfers'
import { useOnClickOutside } from 'hooks/useOnClickOutside'
import { useUnmountingAnimation } from 'hooks/useUnmountingAnimation'
import styled, { css, keyframes } from 'lib/styled-components'
import {
  ChangeEvent,
  FocusEvent,
  ForwardedRef,
  KeyboardEvent,
  forwardRef,
  useCallback,
  useRef,
  useState,
} from 'react'
import { X } from 'react-feather'
import { useTranslation } from 'react-i18next'
import { useSendContext } from 'state/send/SendContext'
import { RecipientData } from 'state/send/hooks'
import { ThemedText } from 'theme/components'
import { AnimationType } from 'theme/components/FadePresence'
import { ClickableStyle, ClickableTamaguiStyle } from 'theme/components/styles'
import { capitalize } from 'tsafe'
import { Flex, Text, styled as tamaguiStyled } from 'ui/src'
import { Unitag } from 'ui/src/components/icons/Unitag'
import { useENSName } from 'uniswap/src/features/ens/api'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { shortenAddress } from 'utilities/src/addresses'

const StyledConfirmedRecipientRow = tamaguiStyled(Flex, {
  row: true,
  width: '100%',
  alignItems: 'center',
  justifyContent: 'space-between',
  py: '$spacing6',
})

const StyledConfirmedRecipientDisplayRow = tamaguiStyled(Flex, {
  row: true,
  alignItems: 'center',
  gap: '$spacing12',
  ...ClickableTamaguiStyle,
})

const StyledCloseIcon = styled(X)`
  color: ${({ theme }) => theme.neutral3};
  ${ClickableStyle}
`

const RecipientWrapper = styled(Column)<{ $disabled?: boolean }>`
  position: relative;
  background-color: ${({ theme }) => theme.surface2};
  border-radius: 16px;
  padding: 12px 16px;
  gap: 4px;
  opacity: ${({ $disabled }) => (!$disabled ? 1 : 0.4)};
  pointer-events: ${({ $disabled }) => (!$disabled ? 'initial' : 'none')};
`

const StyledRecipientInputRow = styled.div`
  display: flex;
  flex-direction: row;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  color: ${({ theme }) => theme.neutral2};
`

const StyledRecipientInput = styled.input`
  background: none;
  width: 100%;
  color: ${({ theme }) => theme.neutral1};
  outline: none;
  border: none;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;

  ::placeholder {
    color: ${({ theme }) => theme.neutral3};
  }
`

const slideIn = keyframes`
  from { opacity: 0; transform: translateY(-40px) }
  to { opacity: 1; transform: translateY(0px) }
`
const slideInAnimation = css`
  animation: ${slideIn}
    ${({ theme }) => `${theme.transition.duration.medium} ${theme.transition.timing.inOut}`};
`

const slideOut = keyframes`
  from { opacity: 1; transform: translateY(0px) }
  to { opacity: 0; transform: translateY(-40px) }
`
const slideOutAnimation = css`
  animation: ${slideOut}
    ${({ theme }) => `${theme.transition.duration.medium} ${theme.transition.timing.inOut}`};
`

const MenuFlyout = styled(AutoColumn)`
  width: calc(100% - 8px);
  background-color: ${({ theme }) => theme.surface2};
  border: 1px solid ${({ theme }) => theme.surface3};
  box-shadow: 0px 0px 1px rgba(0, 0, 0, 0.01), 0px 4px 8px rgba(0, 0, 0, 0.04),
    0px 16px 24px rgba(0, 0, 0, 0.04), 0px 24px 32px rgba(0, 0, 0, 0.01);
  border-radius: 12px;
  position: absolute;
  top: 76px;
  left: 4px;
  z-index: 100;
  padding: 16px;
  transition: display
    ${({ theme }) => `${theme.transition.duration.fast} ${theme.transition.timing.inOut}`};
  ${slideInAnimation}
  &.${AnimationType.EXITING} {
    ${slideOutAnimation}
  }
`

const StyledTransferText = styled(ThemedText.BodySecondary)`
  flex-shrink: 0;
`

const StyledAutocompleteRow = tamaguiStyled(Flex, {
  row: true,
  width: '100%',
  alignItems: 'center',
  justifyContent: 'space-between',
  py: '$spacing8',
  ...ClickableTamaguiStyle,
})

const AutocompleteRow = ({
  address,
  validatedEnsName,
  numberOfTransfers,
  selectRecipient,
}: {
  address: string
  validatedEnsName?: string
  numberOfTransfers: number
  selectRecipient: (recipient: RecipientData) => void
}) => {
  const { t } = useTranslation()
  const account = useAccount()
  const addressAsHex = address as `0x${string}`
  const { unitag } = useUnitagByAddress(addressAsHex)
  const { data: ENSName } = useENSName(addressAsHex)
  const cachedEnsName = ENSName || validatedEnsName
  const formattedAddress = shortenAddress(address, 8)
  const shouldShowAddress = !unitag?.username && !cachedEnsName

  const boundSelectRecipient = useCallback(
    () =>
      selectRecipient({
        address,
        ensName: cachedEnsName,
        unitag: unitag?.username,
      }),
    [address, cachedEnsName, selectRecipient, unitag?.username],
  )

  return (
    <StyledAutocompleteRow onPress={boundSelectRecipient}>
      <Flex row gap="$spacing8" alignItems="center">
        <Identicon account={address} size={36} />
        <Column>
          <Flex row gap="$spacing4" alignItems="center">
            {shouldShowAddress ? (
              <MouseoverTooltip text={address} placement="top-start" size={TooltipSize.Max}>
                <ThemedText.BodyPrimary lineHeight="24px">
                  {formattedAddress}
                </ThemedText.BodyPrimary>
              </MouseoverTooltip>
            ) : (
              <ThemedText.BodyPrimary lineHeight="24px">
                {unitag?.username ?? cachedEnsName}
              </ThemedText.BodyPrimary>
            )}
            {unitag?.username && <Unitag size={18} />}
          </Flex>
          {!shouldShowAddress && (
            <ThemedText.LabelSmall lineHeight="20px">
              <MouseoverTooltip text={address} placement="top-start" size={TooltipSize.Max}>
                {formattedAddress}
              </MouseoverTooltip>
            </ThemedText.LabelSmall>
          )}
        </Column>
      </Flex>
      {account.isConnected && (
        <StyledTransferText>
          {numberOfTransfers} {t('common.transfer', { count: numberOfTransfers })}
        </StyledTransferText>
      )}
    </StyledAutocompleteRow>
  )
}

interface AutocompleteFlyoutProps {
  transfers?: { [address: string]: number }
  validatedRecipientData?: RecipientData
  selectRecipient: (recipient: RecipientData) => void
}

const AutocompleteFlyout = forwardRef(
  (props: AutocompleteFlyoutProps, ref: ForwardedRef<HTMLDivElement>) => {
    const { transfers, validatedRecipientData, selectRecipient } = props
    const { t } = useTranslation()

    if (validatedRecipientData) {
      return (
        <MenuFlyout ref={ref}>
          <AutocompleteRow
            address={validatedRecipientData.address}
            validatedEnsName={validatedRecipientData.ensName}
            numberOfTransfers={transfers?.[validatedRecipientData.address] ?? 0}
            selectRecipient={selectRecipient}
          />
        </MenuFlyout>
      )
    }

    if (!transfers) {
      return null
    }

    return (
      <MenuFlyout ref={ref}>
        <ThemedText.SubHeaderSmall>
          {t('sendRecipientForm.recentAddresses.label')}
        </ThemedText.SubHeaderSmall>
        {Object.keys(transfers)
          .slice(0, 3)
          .map((address) => (
            <AutocompleteRow
              key={address}
              address={address}
              numberOfTransfers={transfers[address]}
              selectRecipient={selectRecipient}
            />
          ))}
      </MenuFlyout>
    )
  },
)

AutocompleteFlyout.displayName = 'AutocompleteFlyout'

export function SendRecipientForm({ disabled }: { disabled?: boolean }) {
  const { t } = useTranslation()
  const account = useAccount()
  const { sendState, setSendState, derivedSendInfo } = useSendContext()
  const { recipient } = sendState
  const { recipientData } = derivedSendInfo

  const { transfers: recentTransfers } = useGroupedRecentTransfers(account.address)

  const [[isFocusing, isForcingFocus], setFocus] = useState([false, false])
  const handleFocus = useCallback((focus: boolean) => setFocus([focus, false]), [])
  const handleForceFocus = useCallback((focus: boolean) => setFocus([focus, true]), [])

  const inputNode = useRef<HTMLInputElement | null>(null)
  const inputWrapperNode = useRef<HTMLDivElement | null>(null)
  useOnClickOutside(inputWrapperNode, isFocusing ? () => handleFocus(false) : undefined)

  const showFlyout = isFocusing && (!!recipientData || !recipient)
  const flyoutRef = useRef<HTMLDivElement>(null)
  useUnmountingAnimation(flyoutRef, () => AnimationType.EXITING)

  const handleInputValidatedRecipient = useCallback(
    (value?: RecipientData) => {
      setSendState((prev) => ({
        ...prev,
        recipient: value?.address ?? '',
        validatedRecipientData: value,
      }))
    },
    [setSendState],
  )

  const handleInput = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.target.value
      const inputWithoutSpaces = input.replace(/\s+/g, '')
      setSendState((prev) => ({
        ...prev,
        recipient: inputWithoutSpaces,
        validatedRecipientData: undefined,
      }))
    },
    [setSendState],
  )

  const selectValidatedRecipient = useCallback(
    (value: RecipientData) => {
      if (!recipientData) {
        handleInputValidatedRecipient(value)
      }

      handleFocus(false)
      inputNode.current?.blur()
    },
    [handleFocus, handleInputValidatedRecipient, recipientData],
  )

  const clearValidatedRecipient = useCallback(
    (e: React.MouseEvent<SVGElement>) => {
      e.preventDefault()
      e.stopPropagation()
      handleForceFocus(true)
      handleInputValidatedRecipient(undefined)
    },
    [handleForceFocus, handleInputValidatedRecipient],
  )

  const editValidatedRecipient = useCallback(() => {
    handleForceFocus(true)
  }, [handleForceFocus])

  const handleRecipientKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      // Enter/Tab confirm validated recipient and close autocomplete so it cannot cover Send CTA.
      if ((e.key === 'Enter' || e.key === 'Tab') && recipientData) {
        inputNode.current?.blur()
        handleFocus(false)
      }
    },
    [handleFocus, recipientData],
  )

  const handleRecipientBlur = useCallback(
    (e: FocusEvent<HTMLInputElement>) => {
      const next = e.relatedTarget as Node | null
      // Keep flyout mounted while focusing an autocomplete row inside the wrapper.
      if (next && inputWrapperNode.current?.contains(next)) {
        return
      }
      handleFocus(false)
    },
    [handleFocus],
  )

  const showInputField = !recipientData || isFocusing || isForcingFocus
  // Chrome Issues / production autofill: AddressInputPanel historically used id="recipient".
  const { id: recipientFieldId, name: recipientFieldName } = resolveFormFieldIdentity({
    id: SEND_RECIPIENT_FIELD_ID,
    testId: TestID.SelectRecipient,
    fallbackId: SEND_RECIPIENT_FIELD_ID,
  })
  return (
    <RecipientWrapper $disabled={disabled}>
      {showInputField ? (
        <>
          <Text variant="body3" userSelect="none" color="$neutral2">
            {capitalize(t('common.to'))}
          </Text>
          <StyledRecipientInputRow>
            <Flex row ref={inputWrapperNode}>
              <StyledRecipientInput
                ref={inputNode}
                id={recipientFieldId}
                name={recipientFieldName}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck="false"
                data-testid={TestID.SelectRecipient}
                placeholder={recipientData ? '' : t('common.addressOrENS')}
                onChange={handleInput}
                onFocus={() => handleFocus(true)}
                onBlur={handleRecipientBlur}
                value={recipient}
                onKeyDown={handleRecipientKeyDown}
                autoFocus={isForcingFocus}
              />
              {showFlyout && (
                <AutocompleteFlyout
                  ref={flyoutRef}
                  transfers={recentTransfers}
                  validatedRecipientData={recipientData}
                  selectRecipient={selectValidatedRecipient}
                />
              )}
            </Flex>
          </StyledRecipientInputRow>
        </>
      ) : (
        <StyledConfirmedRecipientRow>
          <StyledConfirmedRecipientDisplayRow onPress={editValidatedRecipient}>
            <Identicon account={recipientData.address} size={36} />
            <Column>
              <Flex row gap="$spacing4" alignItems="center">
                <ThemedText.BodyPrimary lineHeight="24px">
                  {recipientData.unitag ??
                    recipientData.ensName ??
                    shortenAddress(recipientData.address)}
                </ThemedText.BodyPrimary>
                {recipientData.unitag && <Unitag size={18} />}
              </Flex>
              {Boolean(recipientData.ensName) && (
                <ThemedText.LabelMicro lineHeight="16px">
                  {shortenAddress(recipientData.address)}
                </ThemedText.LabelMicro>
              )}
            </Column>
          </StyledConfirmedRecipientDisplayRow>
          <StyledCloseIcon size={20} onClick={clearValidatedRecipient} />
        </StyledConfirmedRecipientRow>
      )}
    </RecipientWrapper>
  )
}
