import type { UseMutateAsyncFunction, UseMutateFunction } from '@tanstack/react-query'
import type {
  UseSignInWithPasskeyResult,
  UseSignInWithPasskeySlice,
} from 'hooks/useSignInWithPasskey'

const DEFAULT_TEST_SIGN_IN: UseMutateFunction<string, Error, void, unknown> = () => undefined

const DEFAULT_TEST_MUTATE_ASYNC: UseMutateAsyncFunction<string, Error, void, unknown> = async () =>
  '0x0000000000000000000000000000000000000001'

/**
 * Builds a {@link UseSignInWithPasskeyResult} for tests / Storybook (idle/pending shapes align with TanStack Query).
 * Lives outside `useSignInWithPasskey.ts` so `jest.mock('hooks/useSignInWithPasskey')` can still import this module.
 * `UseSignInWithPasskeyResult` uses `Omit<UseMutationResult, 'mutate'>`, so TS cannot narrow by `status`; we assert once here instead of `unknown`.
 */
/** Maps a full stub to the slice accepted by `WalletModal` `Option` via `passkeyOverride`. */
export function toPasskeySlice(result: UseSignInWithPasskeyResult): UseSignInWithPasskeySlice {
  return { mutateAsync: result.mutateAsync, isPending: result.isPending }
}

export function createUseSignInWithPasskeyTestStub(
  options: {
    state?: 'idle' | 'pending'
    signInWithPasskey?: UseMutateFunction<string, Error, void, unknown>
    mutateAsync?: UseMutateAsyncFunction<string, Error, void, unknown>
  } = {},
): UseSignInWithPasskeyResult {
  const signInWithPasskey = options.signInWithPasskey ?? DEFAULT_TEST_SIGN_IN
  const mutateAsync = options.mutateAsync ?? DEFAULT_TEST_MUTATE_ASYNC
  const reset = () => {}

  if (options.state === 'pending') {
    return {
      data: undefined,
      variables: undefined,
      error: null,
      isError: false,
      isIdle: false,
      isPending: true,
      isSuccess: false,
      status: 'pending',
      signInWithPasskey,
      mutateAsync,
      reset,
      context: undefined,
      failureCount: 0,
      failureReason: null,
      isPaused: false,
      submittedAt: 0,
    } as UseSignInWithPasskeyResult
  }

  return {
    data: undefined,
    variables: undefined,
    error: null,
    isError: false,
    isIdle: true,
    isPending: false,
    isSuccess: false,
    status: 'idle',
    signInWithPasskey,
    mutateAsync,
    reset,
    context: undefined,
    failureCount: 0,
    failureReason: null,
    isPaused: false,
    submittedAt: 0,
  } as UseSignInWithPasskeyResult
}
