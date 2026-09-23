/**
 * Default token list fetch (see `constants/lists` + `fetchTokenList` / `uriToHttpUrls`):
 * Jest hits MSW before network; without handlers MSW logs `console.error` and `jest-fail-on-console` fails.
 */
import fs from 'fs'
import path from 'path'
import { LOCAL_WEB_TOKEN_LIST_PATHS, TOKEN_LIST_CRON_SOURCE_URLS } from 'constants/lists'
import { http, HttpResponse } from 'msw'
import { mswWildcardPathForRootRelative, WEB_RAW_GITHUB_MIRROR_PREFIX } from 'utilities/src/format/urls'

function readBaSecListFixture(): string {
  const mirrorRel = WEB_RAW_GITHUB_MIRROR_PREFIX.replace(/^\//, '').replace(/\/$/, '')
  const mirrorSegments = mirrorRel.split('/').filter(Boolean)
  return fs.readFileSync(
    path.join(__dirname, '../../../public', ...mirrorSegments, 'The-Blockchain-Association', 'sec-notice-list', 'master', 'ba-sec-list.json'),
    'utf8',
  )
}

/** GET handlers for BA SEC list (remote HTTPS + `/web/…` mirror path used by `uriToHttpUrls` + `allowLocalUri`). */
export function createBaSecTokenListMswHandlers() {
  const body = readBaSecListFixture()
  const respond = () =>
    new HttpResponse(body, {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })

  const remote = TOKEN_LIST_CRON_SOURCE_URLS[0]
  const localBaSecListPath = mswWildcardPathForRootRelative(LOCAL_WEB_TOKEN_LIST_PATHS[0])

  return [
    http.get(remote, respond),
    http.get(localBaSecListPath, respond),
  ]
}
