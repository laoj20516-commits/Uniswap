import { afterEach, describe, expect, it } from '@jest/globals'
import axios from 'axios'

import {
  abortTrackedAxiosRequests,
  getAxiosInFlightCount,
  installAxiosAbortTracking,
  resetAxiosAbortTracking,
} from './axiosAbortTracking.js'

describe('axiosAbortTracking', () => {
  afterEach(async () => {
    await abortTrackedAxiosRequests()
    resetAxiosAbortTracking()
  })

  it('aborts pending axios requests on abortTrackedAxiosRequests', async () => {
    installAxiosAbortTracking()

    const pending = axios.get('http://127.0.0.1:9/slow', { timeout: 60_000 }).catch((err) => err)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(getAxiosInFlightCount()).toBeGreaterThan(0)

    await abortTrackedAxiosRequests()
    expect(getAxiosInFlightCount()).toBe(0)

    const result = await pending
    expect(axios.isCancel(result) || (result instanceof Error && result.name === 'CanceledError')).toBe(true)
  })
})
