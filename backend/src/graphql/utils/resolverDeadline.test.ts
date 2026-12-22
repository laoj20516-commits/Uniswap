import { describe, expect, it } from '@jest/globals'
import { ResolverDeadlineError, withResolverDeadline } from './resolverDeadline.js'

describe('withResolverDeadline', () => {
  it('should resolve when fn completes within deadline', async () => {
    await expect(withResolverDeadline('fast', 500, async () => 42)).resolves.toBe(42)
  })

  it('should reject with ResolverDeadlineError when fn exceeds deadline', async () => {
    await expect(
      withResolverDeadline(
        'slow',
        20,
        () => new Promise((resolve) => setTimeout(() => resolve('late'), 80)),
      ),
    ).rejects.toBeInstanceOf(ResolverDeadlineError)
  })
})
