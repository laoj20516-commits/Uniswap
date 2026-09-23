import { describe, expect, it } from '@jest/globals'
import { WEB_RAW_GITHUB_MIRROR_PREFIX } from 'utilities/src/format/urls'
import {
  assetsCoingeckoHttpsToWebMirrorPath,
  coinImagesCoingeckoHttpsToWebMirrorPath,
  gitbookFilesHttpsToWebMirrorPath,
  httpsToLocalWebMirrorPath,
  iSeadnHttpsToWebMirrorPath,
  isUnsafePublicWebMirrorRelativePath,
  meldImagesCountryHttpsToWebMirrorPath,
  meldImagesCurrencyHttpsToWebMirrorPath,
  neevaCdnHttpsToWebMirrorPath,
  openseaUserdataHttpsToWebMirrorPath,
  PUBLIC_WEB_ROOT_PATH_PREFIX,
  rawGithubHttpsToWebMirrorPath,
  resolveWebMirrorFilesystemRelativePath,
  tokenIconsS3HttpsToWebMirrorPath,
  uniswapOfficialCloudfrontHttpsToWebMirrorPath,
} from 'utilities/src/format/webMirrorPath'

describe('webMirrorPath', () => {
  it('exposes /web/ prefix aligned with Express static mount', () => {
    expect(PUBLIC_WEB_ROOT_PATH_PREFIX).toBe('/web/')
  })

  it('maps root-relative /web/{host}/… to mirror relative path', () => {
    expect(
      resolveWebMirrorFilesystemRelativePath(
        '/web/assets.coingecko.com/coins/images/385/large/Lisk_logo.png',
      ),
    ).toBe('assets.coingecko.com/coins/images/385/large/Lisk_logo.png')
    expect(
      resolveWebMirrorFilesystemRelativePath(
        '/web/coin-images.coingecko.com/coins/images/1/large/a.webp',
      ),
    ).toBe('coin-images.coingecko.com/coins/images/1/large/a.webp')
    expect(
      resolveWebMirrorFilesystemRelativePath(
        `${WEB_RAW_GITHUB_MIRROR_PREFIX}trustwallet/assets/master/blockchains/ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png`,
      ),
    ).toBe(
      'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png',
    )
    expect(
      resolveWebMirrorFilesystemRelativePath(
        '/web/s2.coinmarketcap.com/static/img/coins/64x64/5183.png',
      ),
    ).toBe('s2.coinmarketcap.com/static/img/coins/64x64/5183.png')
  })

  it('maps https://any-host/web/{mirror}/… regardless of hostname (non-localhost)', () => {
    expect(
      resolveWebMirrorFilesystemRelativePath(
        'https://interface.uniswap.org/web/assets.coingecko.com/coins/images/521/thumb/singulardtv.webp',
      ),
    ).toBe('assets.coingecko.com/coins/images/521/thumb/singulardtv.webp')
    expect(
      resolveWebMirrorFilesystemRelativePath(
        `https://127.0.0.1:4000${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/arbitrum/assets/0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9/logo.png`,
      ),
    ).toBe(
      'raw.githubusercontent.com/Uniswap/assets/master/blockchains/arbitrum/assets/0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9/logo.png',
    )
  })

  it('maps plain https://host/path to host/path (unchanged vs legacy urlToLocalPath)', () => {
    expect(
      resolveWebMirrorFilesystemRelativePath(
        'https://assets.coingecko.com/coins/images/279/large/ethereum.png',
      ),
    ).toBe('assets.coingecko.com/coins/images/279/large/ethereum.png')
  })

  it('strips query and hash from https URLs', () => {
    expect(
      resolveWebMirrorFilesystemRelativePath(
        'https://assets.coingecko.com/coins/images/1/large/x.png?query=1#h',
      ),
    ).toBe('assets.coingecko.com/coins/images/1/large/x.png')
  })

  it('normalizes ipfs:// to ipfs.io layout', () => {
    expect(resolveWebMirrorFilesystemRelativePath('ipfs://QmXoypizjW3WknFiJnFLwYynL72ZR4')).toBe(
      'ipfs.io/ipfs/QmXoypizjW3WknFiJnFLwYynL72ZR4',
    )
  })

  it('maps assets.coingecko.com https to /web mirror path', () => {
    expect(
      assetsCoingeckoHttpsToWebMirrorPath(
        'https://assets.coingecko.com/coins/images/25101/thumb/nxusd-logo.png?1696524253',
      ),
    ).toBe('/web/assets.coingecko.com/coins/images/25101/thumb/nxusd-logo.png')
    expect(
      assetsCoingeckoHttpsToWebMirrorPath('https://coin-images.coingecko.com/x.png'),
    ).toBeUndefined()
  })

  it('maps coin-images.coingecko.com and i.seadn.io https to /web mirror paths', () => {
    expect(
      coinImagesCoingeckoHttpsToWebMirrorPath(
        'https://coin-images.coingecko.com/coins/images/1/large/a.webp?v=1',
      ),
    ).toBe('/web/coin-images.coingecko.com/coins/images/1/large/a.webp')
    expect(
      iSeadnHttpsToWebMirrorPath(
        'https://i.seadn.io/gae/TyPJi06xkDXOWeK4wYBCIskRcSJpmtVfVcJbuxNXDVsC39IC_Ls5taMlxpZPYMoUtlPH7YkQ4my1nwUGDIB5C01r97TPlYhkolk-TA?auto=format',
      ),
    ).toBe(
      '/web/i.seadn.io/gae/TyPJi06xkDXOWeK4wYBCIskRcSJpmtVfVcJbuxNXDVsC39IC_Ls5taMlxpZPYMoUtlPH7YkQ4my1nwUGDIB5C01r97TPlYhkolk-TA',
    )
    expect(iSeadnHttpsToWebMirrorPath('https://assets.coingecko.com/x.png')).toBeUndefined()
  })

  it('maps didcmo2jyrnku.cloudfront.net https to /web mirror path', () => {
    expect(
      uniswapOfficialCloudfrontHttpsToWebMirrorPath(
        'https://didcmo2jyrnku.cloudfront.net/assets/eth.png',
      ),
    ).toBe('/web/didcmo2jyrnku.cloudfront.net/assets/eth.png')
    expect(
      uniswapOfficialCloudfrontHttpsToWebMirrorPath('https://token-icons.s3.amazonaws.com/eth.png'),
    ).toBeUndefined()
  })

  it('maps token-icons.s3.amazonaws.com https to /web mirror path', () => {
    expect(tokenIconsS3HttpsToWebMirrorPath('https://token-icons.s3.amazonaws.com/eth.png')).toBe(
      '/web/token-icons.s3.amazonaws.com/eth.png',
    )
    expect(
      resolveWebMirrorFilesystemRelativePath('https://token-icons.s3.amazonaws.com/bnb.png'),
    ).toBe('token-icons.s3.amazonaws.com/bnb.png')
    expect(tokenIconsS3HttpsToWebMirrorPath('https://assets.coingecko.com/x.png')).toBeUndefined()
  })

  it('maps https://raw.githubusercontent.com/… to /web/raw.githubusercontent.com/… mirror path', () => {
    const https =
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xabc/logo.png'
    expect(rawGithubHttpsToWebMirrorPath(https)).toBe(
      '/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xabc/logo.png',
    )
    expect(rawGithubHttpsToWebMirrorPath('https://assets.coingecko.com/x.png')).toBeUndefined()
  })

  it('maps neeva, OpenSea userdata, and Meld currency image hosts to /web mirror paths', () => {
    expect(
      neevaCdnHttpsToWebMirrorPath(
        'https://c.neevacdn.net/image/upload/c_limit,pg_1,h_600,w_600/f_webp/xyz/foo.webp',
      ),
    ).toBe('/web/c.neevacdn.net/image/upload/c_limit,pg_1,h_600,w_600/f_webp/xyz/foo.webp')
    expect(neevaCdnHttpsToWebMirrorPath('https://i.seadn.io/x')).toBeUndefined()

    expect(
      openseaUserdataHttpsToWebMirrorPath(
        'https://openseauserdata.com/files/860b94bee079e3864d04849383d2b4d1.bin',
      ),
    ).toBe('/web/openseauserdata.com/files/860b94bee079e3864d04849383d2b4d1.bin')
    expect(openseaUserdataHttpsToWebMirrorPath('https://opensea.io/x')).toBeUndefined()

    expect(
      meldImagesCurrencyHttpsToWebMirrorPath(
        'https://images-currency.meld.io/crypto/ETH/symbol.png',
      ),
    ).toBe('/web/images-currency.meld.io/crypto/ETH/symbol.png')
    expect(
      meldImagesCurrencyHttpsToWebMirrorPath('https://images-currency.other/x'),
    ).toBeUndefined()

    expect(
      meldImagesCountryHttpsToWebMirrorPath('https://images-country.meld.io/US/flag.svg'),
    ).toBe('/web/images-country.meld.io/US/flag.svg')
    expect(
      meldImagesCountryHttpsToWebMirrorPath('https://images-currency.meld.io/x'),
    ).toBeUndefined()
  })

  it('maps 464911102-files.gitbook.io https to /web mirror path (ENS activity icons)', () => {
    const https =
      'https://464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png?alt=media&token=bd28b063-5a75-4971-890c-97becea09076'
    expect(gitbookFilesHttpsToWebMirrorPath(https)).toBe(
      '/web/464911102-files.gitbook.io/~/files/v0/b/gitbook-x-prod.appspot.com/o/collections%2F2TjMAeHSzwlQgcOdL48E%2Ficon%2FKWP0gk2C6bdRPliWIA6o%2Fens%20transparent%20background.png',
    )
    expect(gitbookFilesHttpsToWebMirrorPath('https://raw.githubusercontent.com/x')).toBeUndefined()
  })

  it('returns null for traversal, empty /web/, or non-url', () => {
    expect(resolveWebMirrorFilesystemRelativePath('/web/../etc/passwd')).toBeNull()
    expect(resolveWebMirrorFilesystemRelativePath('/web/')).toBeNull()
    expect(resolveWebMirrorFilesystemRelativePath('')).toBeNull()
    expect(resolveWebMirrorFilesystemRelativePath('not-a-url')).toBeNull()
    expect(resolveWebMirrorFilesystemRelativePath('/not-web/x.png')).toBeNull()
  })

  it('isUnsafePublicWebMirrorRelativePath matches setupProxy /web bypass guard', () => {
    expect(isUnsafePublicWebMirrorRelativePath('')).toBe(true)
    expect(isUnsafePublicWebMirrorRelativePath('a/../b')).toBe(true)
    expect(isUnsafePublicWebMirrorRelativePath('token-logos/eth.png')).toBe(false)
  })

  it('httpsToLocalWebMirrorPath delegates to the first matching host mapper', () => {
    expect(httpsToLocalWebMirrorPath('https://token-icons.s3.amazonaws.com/eth.png')).toBe(
      '/web/token-icons.s3.amazonaws.com/eth.png',
    )
    expect(httpsToLocalWebMirrorPath('https://didcmo2jyrnku.cloudfront.net/assets/eth.png')).toBe(
      '/web/didcmo2jyrnku.cloudfront.net/assets/eth.png',
    )
  })
})
