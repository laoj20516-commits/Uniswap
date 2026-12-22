/* eslint-disable react/forbid-elements */
import { ogImageUrlForImageResponse } from '../../utils/ogImageUrlForImageResponse'
import { OgNetworkBadge, OgRelativeBox, OgText } from './OgLayout'

export function TokenOgAvatar({
  name,
  ogImageUrl,
  networkLogoUrl,
}: {
  name: string
  ogImageUrl?: string
  networkLogoUrl?: string
}) {
  const image = ogImageUrlForImageResponse(ogImageUrl)

  if (image) {
    return (
      <OgRelativeBox style={{ width: '144px', height: '144px' }}>
        <img src={image} width="144px" style={{ borderRadius: '100%' }} />
        {networkLogoUrl ? <OgNetworkBadge src={networkLogoUrl} /> : null}
      </OgRelativeBox>
    )
  }

  return (
    <OgRelativeBox
      style={{
        width: '144px',
        height: '144px',
        borderRadius: '100%',
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <OgText
        style={{
          fontSize: '48px',
          lineHeight: '58px',
          color: 'white',
        }}
      >
        {name?.slice(0, 3).toUpperCase()}
      </OgText>
      {networkLogoUrl ? <OgNetworkBadge src={networkLogoUrl} /> : null}
    </OgRelativeBox>
  )
}

export function TokenOgSymbol({ symbol }: { symbol?: string }) {
  return (
    <OgText
      style={{
        fontSize: '168px',
        lineHeight: '133px',
        marginLeft: '-13px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        width: '100%',
      }}
    >
      {symbol}
    </OgText>
  )
}
