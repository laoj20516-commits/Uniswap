import { Currency, Token } from '@uniswap/sdk-core'
import Card, { OutlineCard } from 'components/Card/cards'
import CurrencyLogo from 'components/Logo/CurrencyLogo'
import { AutoColumn } from 'components/deprecated/Column'
import { useCurrencyInfo } from 'hooks/Tokens'
import { useAccount } from 'hooks/useAccount'
import styled from 'lib/styled-components'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ThemedText } from 'theme/components'
import { ExternalLink } from 'theme/components/Links'
import { zIndexes } from 'ui/src/theme'
import { Button, Flex, ModalCloseIcon, Text } from 'ui/src'
import { useMergeRefWithDomDataTestId } from 'ui/src/utils/useMergeRefWithDomDataTestId'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TokenList } from 'uniswap/src/features/dataApi/types'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { ExplorerDataType, getExplorerLink } from 'uniswap/src/utils/linking'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { shortenAddress } from 'utilities/src/addresses'

const DetailsFooter = styled.div<{ show: boolean }>`
  padding-top: calc(16px + 2rem);
  padding-bottom: 20px;
  margin-left: auto;
  margin-right: auto;
  margin-top: -2rem;
  width: 100%;
  max-width: 400px;
  border-bottom-left-radius: 20px;
  border-bottom-right-radius: 20px;
  color: ${({ theme }) => theme.neutral2};
  background-color: ${({ theme }) => theme.surface2};
  z-index: ${zIndexes.background};

  transform: ${({ show }) => (show ? 'translateY(0%)' : 'translateY(-100%)')};
  transition: transform 300ms ease-in-out;
  text-align: center;
`

const AddressText = styled(Text)`
  color: ${({ theme }) => theme.accent1};
  font-size: 12px;

  ${({ theme }) => theme.deprecated_mediaWidth.deprecated_upToSmall`
    font-size: 10px;
`}
`

export default function UnsupportedCurrencyFooter({
  show,
  currencies,
}: {
  show: boolean
  currencies: (Currency | undefined | null)[]
}) {
  const { t } = useTranslation()
  const { chainId } = useAccount()
  const [showDetails, setShowDetails] = useState(false)
  const readMoreButtonRef = useMergeRefWithDomDataTestId(undefined, TestID.ReadMoreButton)

  const tokens =
    chainId && currencies
      ? currencies.map((currency) => {
          return currency?.wrapped
        })
      : []

  return (
    <DetailsFooter show={show}>
      <Modal
        name={ModalName.UnsupportedCurrency}
        isModalOpen={showDetails}
        onClose={() => setShowDetails(false)}
        padding={0}
      >
        <Card p="2rem">
          <AutoColumn gap="lg">
            <Flex row width="100%" alignItems="center" justifyContent="space-between">
              <ThemedText.DeprecatedMediumHeader>
                <Trans i18nKey="common.unsupportedAsset_other" />
              </ThemedText.DeprecatedMediumHeader>
              <ModalCloseIcon
                onClose={() => setShowDetails(false)}
                testId={TestID.UnsupportedCurrencyModalClose}
              />
            </Flex>
            {tokens.map((token) => {
              return (
                <UnsupportedTokenCard
                  key={token?.address?.concat('not-supported')}
                  token={token}
                  chainId={chainId}
                />
              )
            })}
            <AutoColumn gap="lg">
              <ThemedText.DeprecatedBody fontWeight={535}>
                <Trans i18nKey="swap.limitedAssets.warning" />
              </ThemedText.DeprecatedBody>
            </AutoColumn>
          </AutoColumn>
        </Card>
      </Modal>
      <Flex centered>
        <Button
          ref={readMoreButtonRef}
          emphasis="secondary"
          onPress={() => setShowDetails(true)}
        >
          {t('swap.unsupportedAssets.readMore')}
        </Button>
      </Flex>
    </DetailsFooter>
  )
}

function UnsupportedTokenCard({ token, chainId }: { token?: Token; chainId?: UniverseChainId }) {
  const currencyInfo = useCurrencyInfo(token)

  if (
    !token ||
    (!currencyInfo?.isSpam && currencyInfo?.safetyInfo?.tokenList === TokenList.Default)
  ) {
    return null
  }

  return (
    <OutlineCard key={token?.address?.concat('not-supported')} data-testid={TestID.UnsupportedTokenCard}>
      <AutoColumn gap="10px">
        <Flex row flexWrap="wrap" alignItems="center" gap={5}>
          <CurrencyLogo currency={token} size={24} />
          <ThemedText.DeprecatedBody fontWeight={535}>{token.symbol}</ThemedText.DeprecatedBody>
        </Flex>
        {chainId && (
          <ExternalLink href={getExplorerLink(chainId, token.address, ExplorerDataType.ADDRESS)}>
            <AddressText>{shortenAddress(token.address)}</AddressText>
          </ExternalLink>
        )}
      </AutoColumn>
    </OutlineCard>
  )
}
