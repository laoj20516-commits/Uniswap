import { describe, expect, it } from '@jest/globals'
import { classifyRetryability } from './retry.js'

describe('classifyRetryability', () => {
  it('marks transient axios transport errors as retryable', () => {
    const err = {
      isAxiosError: true,
      code: 'ETIMEDOUT',
      message: 'timeout of 5000ms exceeded',
    }
    expect(classifyRetryability(err)).toBe('retryable')
  })

  it('marks rate-limit/server errors as retryable', () => {
    expect(
      classifyRetryability({
        isAxiosError: true,
        response: { status: 429 },
        message: 'too many requests',
      }),
    ).toBe('retryable')

    expect(
      classifyRetryability({
        isAxiosError: true,
        response: { status: 503 },
        message: 'service unavailable',
      }),
    ).toBe('retryable')
  })

  it('marks axios 4xx caller errors as non-retryable', () => {
    const err = {
      isAxiosError: true,
      response: { status: 400 },
      message: 'bad request',
    }
    expect(classifyRetryability(err)).toBe('non_retryable')
  })

  it('marks certificate-related errors as non-retryable', () => {
    const err = {
      isAxiosError: true,
      message: 'self signed certificate in certificate chain',
    }
    expect(classifyRetryability(err)).toBe('non_retryable')
  })
})
