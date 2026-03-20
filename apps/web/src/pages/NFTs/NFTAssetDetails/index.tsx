import { useDisableNFTRoutes } from 'hooks/useDisableNFTRoutes'
import { useAccount } from 'hooks/useAccount'
import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router-dom'
import { Flex, Text } from 'ui/src'
import { useWebNFT } from 'uniswap/src/features/nfts/useWebNFT'
import { InterfacePageName } from 'uniswap/src/features/telemetry/events'
import Trace from 'uniswap/src/features/telemetry/Trace'

export default function NFTAssetDetails() {
  const { t } = useTranslation()
  const { contractAddress, tokenId } = useParams<{ contractAddress: string; tokenId: string }>()
  const account = useAccount()
  const owner = account?.address
  const shouldDisableNFTRoutes = useDisableNFTRoutes()

  const { data: asset, loading } = useWebNFT(owner, contractAddress ?? undefined, tokenId ?? undefined)

  if (shouldDisableNFTRoutes) {
    return <Navigate to="/swap" replace />
  }

  const chainName =
    (asset as { nftContract?: { chain?: string } } | undefined)?.nftContract?.chain?.toLowerCase() ?? 'ethereum'
  const openSeaHref =
    contractAddress && tokenId
      ? `https://opensea.io/assets/${chainName}/${contractAddress}/${tokenId}`
      : undefined

  return (
    <Trace logImpression page={InterfacePageName.NFT_DETAILS_PAGE}>
      <Flex flex={1} flexDirection="column" alignItems="center" justifyContent="center" gap="$spacing16" p="$spacing24">
        <Text variant="heading1">{t('nft.assetDetails')}</Text>

        {loading && (
          <Text variant="body2" color="$neutral2">
            {t('common.loading')}
          </Text>
        )}

        {!loading && !asset && (
          <Text variant="body2" color="$neutral2">
            {owner
              ? t('nft.assetNotFound')
              : t('nft.assetInfo', { address: contractAddress ?? '', tokenId: tokenId ?? '' })}
          </Text>
        )}

        {!loading && asset && (
          <Flex flexDirection="column" gap="$spacing12" maxWidth={400}>
            {(asset as { image?: { url?: string } }).image?.url && (
              <img
                src={(asset as { image?: { url?: string } }).image?.url}
                alt={(asset as { name?: string }).name ?? ''}
                style={{ width: '100%', maxWidth: 400, borderRadius: 12, objectFit: 'contain' }}
              />
            )}
            <Text variant="body1">{(asset as { name?: string }).name ?? t('nft.unnamed')}</Text>
            <Text variant="body2" color="$neutral2">
              {(asset as { collection?: { name?: string } }).collection?.name ?? '—'}
            </Text>
            {openSeaHref && (
              <a href={openSeaHref} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent1)' }}>
                {t('common.opensea.link')}
              </a>
            )}
          </Flex>
        )}

        {!loading && !asset && contractAddress && tokenId && owner && (
          <Text variant="body3" color="$neutral3">
            {t('nft.assetInfo', { address: contractAddress, tokenId })}
          </Text>
        )}
      </Flex>
    </Trace>
  )
}
