/* eslint-disable react/forbid-elements */
import { ImageResponse } from '@vercel/og'

import { getWatermarkUrl } from '../../../constants'
import getFont from '../../../utils/getFont'
import { ensurePngImageUrl } from '../../../utils/ensurePngImageUrl'
import getNetworkLogoUrl from '../../../utils/getNetworkLogoURL'
import { getRGBColor } from '../../../utils/getRGBColor'
import {
  getBackendMetaApiOrigin,
  getDataFromBackend,
} from '../../../utils/getDataFromBackend'
import { getRequest } from '../../../utils/getRequest'
import getToken from '../../../utils/getToken'

export const onRequest: PagesFunction = async ({ params, request, env }) => {
  try {
    const origin = new URL(request.url).origin
    const watermarkUrl = getWatermarkUrl(origin)
    const { index } = params
    const networkName = String(index[0])
    const tokenAddress = String(index[1])

    const cacheUrl = origin + '/tokens/' + networkName + '/' + tokenAddress
    const backendOrigin = getBackendMetaApiOrigin(env as Record<string, unknown>)
    const getData = backendOrigin
      ? () => getDataFromBackend(request.url, backendOrigin)
      : () => getToken(networkName, tokenAddress, cacheUrl, env)
    const data = await getRequest(
      cacheUrl,
      getData,
      (data): data is NonNullable<Awaited<ReturnType<typeof getToken>>> =>
        Boolean(data.tokenData?.symbol && data.name),
    )

    if (!data) {
      return new Response('Token not found.', { status: 404 })
    }

    const [fontData, palette] = await Promise.all([
      getFont(origin),
      getRGBColor(data.ogImage, true),
    ])

    const networkLogo = getNetworkLogoUrl(networkName.toUpperCase(), origin)

    // Convert WebP to PNG via proxy for Satori compatibility (ensurePngImageUrl)
    const ogImage = ensurePngImageUrl(data.ogImage)

    return new ImageResponse(
      (
        <div
          style={{
            backgroundColor: 'black',
            display: 'flex',
            width: '1200px',
            height: '630px',
          }}
        >
          <div
            style={{
              display: 'flex',
              backgroundColor: `rgba(${palette.red}, ${palette.green}, ${palette.blue})`,
              alignItems: 'center',
              height: '100%',
              padding: '72px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                width: '100%',
                height: '100%',
                color: 'white',
              }}
            >
              {ogImage ? (
                <img src={ogImage} width="144px" style={{ borderRadius: '100%' }}>
                  {networkLogo != '' && (
                    <img
                      src={networkLogo}
                      width="48px"
                      style={{
                        position: 'absolute',
                        right: '2px',
                        bottom: '0px',
                      }}
                    />
                  )}
                </img>
              ) : (
                <div
                  style={{
                    width: '144px',
                    height: '144px',
                    borderRadius: '100%',
                    backgroundColor: 'rgba(255, 255, 255, 0.12)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'Inter',
                      fontSize: '48px',
                      lineHeight: '58px',
                      color: 'white',
                    }}
                  >
                    {data.name?.slice(0, 3).toUpperCase()}
                  </div>
                  {networkLogo != '' && (
                    <img
                      src={networkLogo}
                      width="48px"
                      style={{
                        position: 'absolute',
                        right: '2px',
                        bottom: '0px',
                      }}
                    />
                  )}
                </div>
              )}
              <div
                style={{
                  fontFamily: 'Inter',
                  fontSize: '72px',
                  lineHeight: '72px',
                  marginLeft: '-5px',
                  marginTop: '24px',
                }}
              >
                {data.name}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  width: '100%',
                }}
              >
                <div
                  style={{
                    fontFamily: 'Inter',
                    fontSize: '168px',
                    lineHeight: '133px',
                    marginLeft: '-13px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    width: '100%',
                  }}
                >
                  {data.tokenData?.symbol}
                </div>
                <img src={watermarkUrl} alt="Uniswap" height="72px" width="324px" />
              </div>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        fonts: [
          {
            name: 'Inter',
            data: fontData,
            style: 'normal',
          },
        ],
      },
    ) as Response
  } catch (error: any) {
    return new Response(error.message || error.toString(), { status: 500 })
  }
}
