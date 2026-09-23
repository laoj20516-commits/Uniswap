/**
 * RTL helpers for hook tests that do **not** need AppTestProviders / ConnectionProvider.
 *
 * Wraps StrictMode like production `indexRoot` so effect double-invoke semantics match dev.
 */
import {
  act,
  renderHook as rtlRenderHook,
  waitFor,
  type RenderHookOptions,
} from '@testing-library/react'
import type { PropsWithChildren, ReactElement } from 'react'
import { StrictMode } from 'react'

function StrictModeWrapper({ children }: PropsWithChildren): ReactElement {
  return <StrictMode>{children}</StrictMode>
}

function PassthroughWrapper({ children }: PropsWithChildren): ReactElement {
  return <>{children}</>
}

export type RenderHookUnitOptions<Props> = RenderHookOptions<Props> & {
  /**
   * Default `true` (matches production `indexRoot`). Set `false` when a test asserts
   * exact mount-time call counts for timers / one-shot mocks that StrictMode would double-invoke.
   *
   * Reserve `expect(mock).toHaveBeenCalledTimes(2)` for cases that **explicitly** document
   * dev StrictMode double-invoke (e.g. provider wiring). Otherwise prefer `strictMode: false`
   * + `toHaveBeenCalledTimes(1)`, or a loose `toHaveBeenCalled()`.
   */
  strictMode?: boolean
}

export function renderHook<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: RenderHookUnitOptions<Props>,
): ReturnType<typeof rtlRenderHook<Result, Props>> {
  const { wrapper: UserWrapper, strictMode = true, ...rest } = options ?? {}
  const ModeWrapper = strictMode ? StrictModeWrapper : PassthroughWrapper
  return rtlRenderHook(hook, {
    ...rest,
    wrapper: UserWrapper
      ? function ModeWithUserWrapper({ children }: PropsWithChildren): ReactElement {
          return (
            <ModeWrapper>
              <UserWrapper>{children}</UserWrapper>
            </ModeWrapper>
          )
        }
      : ModeWrapper,
  })
}

export { act, waitFor }
