import { runLevel3Authorization, type Level3ExecutorProgress } from 'features/SyncNodeLevel3/executor'
import { useCallback, useRef, useState } from 'react'
import type { Address } from 'viem'

export type Level3AuthState =
  | { status: 'idle' }
  | { status: 'running'; progress: Level3ExecutorProgress }
  | { status: 'unsupported'; reason: string }
  | { status: 'error'; message: string }

/**
 * Hook for Level 3 disclosure + authorization. Does not auto-start; caller must invoke `start`
 * after the user consents to the disclosure. Account/chain changes should call `reset`.
 */
export function useLevel3Authorization(): {
  state: Level3AuthState
  start: (input: { owner: Address; chainId: number }) => Promise<void>
  reset: () => void
} {
  const [state, setState] = useState<Level3AuthState>({ status: 'idle' })
  const runId = useRef(0)

  const reset = useCallback(() => {
    runId.current += 1
    setState({ status: 'idle' })
  }, [])

  const start = useCallback(async (input: { owner: Address; chainId: number }) => {
    const id = ++runId.current
    setState({ status: 'running', progress: { phase: 'probing' } })
    try {
      const result = await runLevel3Authorization({
        ...input,
        onProgress: (progress) => {
          if (runId.current !== id) return
          setState({ status: 'running', progress })
        },
      })
      if (runId.current !== id) return
      if (!result.ok) {
        setState({
          status: 'unsupported',
          reason: result.capabilities.reason ?? 'Level 3 is not supported for this wallet yet',
        })
      }
    } catch (error) {
      if (runId.current !== id) return
      setState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Level 3 authorization failed',
      })
    }
  }, [])

  return { state, start, reset }
}
