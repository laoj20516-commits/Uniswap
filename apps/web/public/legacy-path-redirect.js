/**
 * Synchronous legacy bookmark redirects before the webpack bundle loads.
 * Keep EXACT_PATH_REDIRECTS in sync with `src/pages/syncLegacyPathRedirects.ts`.
 */
;(function () {
  var VOTE_SITE_URL = 'https://vote.uniswapfoundation.org'
  var EXACT_PATH_REDIRECTS = {
    '/pool': '/positions',
    '/pools': '/positions',
    '/tokens': '/explore/tokens',
    '/create-proposal': VOTE_SITE_URL,
  }

  var path = window.location.pathname
  var target = EXACT_PATH_REDIRECTS[path]
  if (!target) {
    return
  }

  var search = window.location.search || ''
  if (target.indexOf('http://') === 0 || target.indexOf('https://') === 0) {
    window.location.replace(target)
    return
  }

  window.location.replace(window.location.origin + target + search)
})()
