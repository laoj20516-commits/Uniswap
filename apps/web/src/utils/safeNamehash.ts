import { namehash } from '@ethersproject/hash'
import { getLogger } from 'utilities/src/logger/logger'

export function safeNamehash(name?: string): string | undefined {
  if (name === undefined) {
    return undefined
  }

  try {
    return namehash(name)
  } catch (error) {
    getLogger().info('safeNamehash', 'safeNamehash', 'error', error, { name })
    return undefined
  }
}
