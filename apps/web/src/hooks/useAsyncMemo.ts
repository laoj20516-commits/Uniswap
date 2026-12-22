import { useCallback, useEffect, useRef, useState } from 'react'
import { unstable_batchedUpdates } from 'react-dom'
import { getLogger } from 'utilities/src/logger/logger'

interface AsyncMemoState<T> {
  loading: boolean
  error: Error | null
  value: T | null
}

export type UseAsyncMemoOptions = {
  /** When false, the async factory is not run; state stays at rest (`loading: false`, `value === initial`). */
  enabled?: boolean
}

/**
 * 异步版本的 useMemo
 * 用于处理需要异步计算的派生状态
 * @param factory 异步工厂函数
 * @param deps 依赖项数组
 * @param initial 初始值
 * @param onCancel 取消回调函数
 * @param options 可选：`enabled: false` 跳过异步 factory（初始态 `loading: false`）
 */
export function useAsyncMemo<T>(
  factory: () => Promise<T>,
  deps: React.DependencyList,
  initial: T | null = null,
  onCancel?: () => void,
  options?: UseAsyncMemoOptions,
): AsyncMemoState<T> {
  const enabled = options?.enabled !== false
  const [state, setState] = useState<AsyncMemoState<T>>({
    loading: enabled,
    error: null,
    value: initial,
  })

  const onCancelRef = useRef(onCancel)
  const lastFactory = useRef(factory)
  const lastPromise = useRef<Promise<T> | null>(null)

  // 更新 onCancel 引用
  useEffect(() => {
    onCancelRef.current = onCancel
  }, [onCancel])

  const runFactory = useCallback(() => {
    let isCancelled = false
    const thisPromise = factory()
    lastPromise.current = thisPromise
    lastFactory.current = factory

    unstable_batchedUpdates(() => {
      setState((prev) => ({ ...prev, loading: true }))
    })

    // 返回清理函数
    const cleanup = () => {
      isCancelled = true
      if (onCancelRef.current) {
        onCancelRef.current()
      }
    }

    thisPromise.then(
      (result) => {
        // 检查竞态条件
        if (isCancelled || thisPromise !== lastPromise.current || factory !== lastFactory.current) {
          return
        }

        unstable_batchedUpdates(() => {
          setState({
            loading: false,
            error: null,
            value: result,
          })
        })
      },
      (error) => {
        // 检查竞态条件
        if (isCancelled || thisPromise !== lastPromise.current || factory !== lastFactory.current) {
          return
        }

        getLogger().debug('useAsyncMemo', 'useAsyncMemo', 'Error in useAsyncMemo:', error)
        unstable_batchedUpdates(() => {
          setState({
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
            value: initial,
          })
        })
      },
    )

    return cleanup
  }, [factory, initial])

  useEffect(() => {
    if (!enabled) {
      unstable_batchedUpdates(() => {
        setState({ loading: false, error: null, value: initial })
      })
      return undefined
    }
    const cleanup = runFactory()
    return cleanup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, initial])

  return state
}
