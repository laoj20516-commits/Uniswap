import { PlatformSplitStubError } from 'utilities/src/errors'

export type UriOpenBlockedReason = 'unsafe_scheme' | 'unsupported' | 'open_failed'

export function showUriOpenBlockedFeedback(_reason: UriOpenBlockedReason): void {
  throw new PlatformSplitStubError('showUriOpenBlockedFeedback')
}
