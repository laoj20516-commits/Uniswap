/* eslint-disable react/forbid-elements */
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ogImageUrlForImageResponse } from '../../utils/ogImageUrlForImageResponse'
import { OgNetworkBadge, OgRelativeBox, OgRow, OgText } from './OgLayout'

function UnknownTokenImage({ symbol }: { symbol?: string }) {
  const ticker = symbol?.slice(0, 3)
  return (
    <div
      style={{
        fontFamily: 'Inter',
        fontSize: '32px',
        color: 'white',
        width: '84px',
        height: '168px',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: '168px 0 0 168px',
        borderRight: '4px solid #1B1B1B',
        clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0% 100%)',
      }}
    >
      {ticker ?? 'UNK'}
    </div>
  )
}

export function PoolOgTokenPair({
  token0ImageUrl,
  token1ImageUrl,
  tokenSymbol0,
  tokenSymbol1,
  networkLogoUrl,
}: {
  token0ImageUrl?: string
  token1ImageUrl?: string
  tokenSymbol0?: string
  tokenSymbol1?: string
  networkLogoUrl?: string
}) {
  const token0Image = ogImageUrlForImageResponse(token0ImageUrl)
  const token1Image = ogImageUrlForImageResponse(token1ImageUrl)

  return (
    <OgRelativeBox style={{ width: '168px', height: '168px' }}>
      {token0Image ? (
        <div
          style={{
            width: '84px',
            height: '168px',
            backgroundImage: `url(${token0Image})`,
            backgroundSize: '200% 100%',
            borderRadius: '168px 0 0 168px',
            borderRight: '4px solid #1B1B1B',
            clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0% 100%)',
          }}
        />
      ) : (
        <UnknownTokenImage symbol={tokenSymbol0} />
      )}
      {token1Image ? (
        <div
          style={{
            width: '84px',
            height: '168px',
            backgroundImage: `url(${token1Image})`,
            backgroundPosition: '100% 0%',
            backgroundSize: '200% 100%',
            borderRadius: '0 168px 168px 0',
            borderLeft: '4px solid #1B1B1B',
            clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0% 100%)',
          }}
        />
      ) : (
        <UnknownTokenImage symbol={tokenSymbol1} />
      )}
      {networkLogoUrl ? <OgNetworkBadge src={networkLogoUrl} /> : null}
    </OgRelativeBox>
  )
}

export function PoolOgTitleRow({
  name,
  protocolVersion,
}: {
  name: string
  protocolVersion?: ProtocolVersion
}) {
  return (
    <OgRow style={{ gap: '24px' }}>
      <OgText
        style={{
          fontSize: '100px',
          lineHeight: '120px',
        }}
      >
        {name}
      </OgText>
      {protocolVersion === ProtocolVersion.V2 ? (
        <OgText
          style={{
            fontSize: '48px',
            lineHeight: '48px',
            backgroundColor: '#FFFFFF12',
            borderRadius: '24px',
            padding: '12px 20px',
            color: '#9B9B9B',
            alignSelf: 'center',
          }}
        >
          {protocolVersion}
        </OgText>
      ) : null}
    </OgRow>
  )
}

export function PoolOgFeeTier({ feeTier }: { feeTier?: string }) {
  return (
    <OgText
      style={{
        fontSize: '72px',
        lineHeight: '72px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        width: '100%',
        color: '#9B9B9B',
      }}
    >
      {feeTier}
    </OgText>
  )
}
