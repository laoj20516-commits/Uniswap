import { lazy, Suspense } from 'react'

const PrimaryAppInstanceDebugger = lazy(() => import('src/store/PrimaryAppInstanceDebugger'))

/**
 * Dev-only primary-instance indicator. Must wrap `lazy()` in Suspense — otherwise React
 * suspends the whole tree (blank onboarding/sidebar under NODE_ENV=development one-shot builds).
 */
export function PrimaryAppInstanceDebuggerLazy(): JSX.Element | null {
  if (!__DEV__) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <PrimaryAppInstanceDebugger />
    </Suspense>
  )
}
