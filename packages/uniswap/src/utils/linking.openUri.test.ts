jest.mock('uniswap/src/utils/showUriOpenBlockedFeedback', () => ({
  showUriOpenBlockedFeedback: jest.fn(),
}))

import * as link from 'uniswap/src/utils/link'
import { openUri } from 'uniswap/src/utils/linking'
import { showUriOpenBlockedFeedback } from 'uniswap/src/utils/showUriOpenBlockedFeedback'
import { getLogger } from 'utilities/src/logger/logger'

describe('openUri', () => {
  beforeEach(() => {
    jest.mocked(showUriOpenBlockedFeedback).mockClear()
  })

  it('invokes blocked feedback for untrusted non-http(s) URLs and logs', async () => {
    const logSpy = jest.spyOn(getLogger(), 'error').mockImplementation(() => {})

    await openUri('about:blank', false, false)

    expect(showUriOpenBlockedFeedback).toHaveBeenCalledWith('unsafe_scheme')
    expect(logSpy).toHaveBeenCalled()

    logSpy.mockRestore()
  })

  it('invokes blocked feedback when canOpenURL is false for non-http(s) safe URIs', async () => {
    const canOpenSpy = jest.spyOn(link, 'canOpenURL').mockResolvedValue(false)

    await openUri('tel:+15555550100', false, true)

    expect(showUriOpenBlockedFeedback).toHaveBeenCalledWith('unsupported')

    canOpenSpy.mockRestore()
  })
})
