import { ScrollBarStyles } from 'components/Common/styles'
import { CurrencyRow } from 'components/SearchModal/CurrencyList'
import { HeaderContent } from 'pages/Swap/Buy/CountryListModal'
import { ContentWrapper } from 'pages/Swap/Buy/shared'
import { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import AutoSizer from 'react-virtualized-auto-sizer'
import { FixedSizeList } from 'react-window'
import { Flex, ModalCloseIcon, SpinningLoader, useMedia } from 'ui/src'
import { Text } from 'ui/src/components/text/Text'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { getChainLabel } from 'uniswap/src/features/chains/utils'
import { FiatOnRampCurrency } from 'uniswap/src/features/fiatOnRamp/types'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { currencyKey } from 'utils/currencyKey'

const ROW_ITEM_SIZE = 56

interface FiatOnRampCurrencyModalProps {
  isOpen: boolean
  onDismiss: () => void
  onSelectCurrency: (currency: FiatOnRampCurrency) => void
  selectedCurrency?: FiatOnRampCurrency
  currencies: FiatOnRampCurrency[]
  /** True while supported-tokens request is in flight (list may be empty). */
  listLoading?: boolean
}

export function FiatOnRampCurrencyModal({
  isOpen,
  onDismiss,
  currencies,
  selectedCurrency,
  onSelectCurrency,
  listLoading = false,
}: FiatOnRampCurrencyModalProps) {
  const { t } = useTranslation()
  const media = useMedia()
  const showLoadingState = listLoading && currencies.length === 0
  const showList = currencies.length > 0
  const showEmpty = !listLoading && currencies.length === 0

  return (
    <Modal
      name={ModalName.FiatOnRampTokenSelector}
      maxWidth={420}
      height={media.sm ? '100vh' : '100%'}
      maxHeight={700}
      isModalOpen={isOpen}
      onClose={onDismiss}
      padding={0}
    >
      <ContentWrapper>
        <HeaderContent>
          <Flex row justifyContent="space-between">
            <Text variant="subheading1">{t('common.selectToken.label')}</Text>
            <ModalCloseIcon testId="FiatOnRampCurrencyModal-close" onClose={onDismiss} />
          </Flex>
        </HeaderContent>
        <Flex grow minHeight={showLoadingState || showEmpty ? 200 : undefined}>
          {showLoadingState && (
            <Flex centered flex={1} minHeight={200}>
              <SpinningLoader size={28} />
            </Flex>
          )}
          {showEmpty && (
            <Flex centered flex={1} px="$spacing16">
              <Text color="$neutral2" textAlign="center" variant="body3">
                {t('common.noResults')}
              </Text>
            </Flex>
          )}
          {showList && (
            <AutoSizer disableWidth>
              {({ height }: { height: number }) => (
                <Flex data-testid="for-currency-list-wrapper">
                  <FixedSizeList
                    height={height}
                    width="100%"
                    itemData={currencies}
                    itemCount={currencies.length}
                    itemSize={ROW_ITEM_SIZE}
                    itemKey={(index: number, data: typeof currencies) => {
                      const row = data[index]
                      const c = row?.currencyInfo?.currency
                      if (!c) {
                        return `for-currency-${index}`
                      }
                      const addr = c.isToken ? c.address.toLowerCase() : 'native'
                      const meld = row?.meldCurrencyCode ?? ''
                      // meldCurrencyCode alone can repeat across chains (e.g. DAI) — must disambiguate for react-window keys.
                      return `${meld}-${c.chainId}-${addr}`
                    }}
                    {...ScrollBarStyles}
                  >
                    {({
                      style,
                      data,
                      index,
                    }: {
                      data: FiatOnRampCurrency[]
                      index: number
                      style: CSSProperties
                    }) => {
                      const row = data[index]
                      const currencyInfo = row.currencyInfo
                      if (!currencyInfo) {
                        return null
                      }
                      const c = currencyInfo.currency
                      const selected = selectedCurrency?.currencyInfo?.currency
                      const isSelected =
                        selected != null ? currencyKey(selected) === currencyKey(c) : false
                      const chainSubtitle = isUniverseChainId(c.chainId)
                        ? getChainLabel(c.chainId)
                        : undefined
                      return (
                        <CurrencyRow
                          style={style}
                          currencyInfo={currencyInfo}
                          onSelect={() => {
                            onSelectCurrency(row)
                            onDismiss()
                          }}
                          isSelected={isSelected}
                          additionalSubtitle={chainSubtitle}
                          eventProperties={{}}
                          otherSelected={false}
                        />
                      )
                    }}
                  </FixedSizeList>
                </Flex>
              )}
            </AutoSizer>
          )}
        </Flex>
      </ContentWrapper>
    </Modal>
  )
}
