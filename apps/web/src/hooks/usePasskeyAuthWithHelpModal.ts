import { useMutation, UseMutationOptions, UseMutationResult } from '@tanstack/react-query'
import { useModalState } from 'hooks/useModalState'
import { atom } from 'jotai'
import { useSetAtom } from 'jotai'
import { PasskeysHelpModalTypes } from 'uniswap/src/features/passkey/PasskeysHelpModal'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { getLogger } from 'utilities/src/logger/logger'

export const PasskeysHelpModalTypeAtom = atom<PasskeysHelpModalTypes>(
  PasskeysHelpModalTypes.Default,
)

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : ''
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isExpectedPasskeyAbort(error: unknown): boolean {
  const name = errorName(error)
  const message = errorMessage(error)
  return (
    name === 'AbortError' ||
    /abort signal|cancelling existing webauthn api call|ceremony was sent an abort signal/i.test(message)
  )
}

function isExpectedPasskeyNotAllowed(error: unknown): boolean {
  const name = errorName(error)
  const message = errorMessage(error)
  return name === 'NotAllowedError' || /timed out or was not allowed/i.test(message)
}

/**
 * Hook that provides a wrapper around useMutation for passkey operations
 * Shows the passkey help modal on error
 *
 * @param mutationFn - The function to execute when the mutation is triggered
 * @param options - Additional options for the mutation
 * @returns The mutation result with added handleError function
 */
export function usePasskeyAuthWithHelpModal<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  options?: Omit<UseMutationOptions<TData, TError, TVariables, TContext>, 'mutationFn'>,
): UseMutationResult<TData, TError, TVariables, TContext> {
  const { openModal: openPasskeysHelpModal } = useModalState(ModalName.PasskeysHelp)
  const setPasskeysHelpModalType = useSetAtom(PasskeysHelpModalTypeAtom)

  return useMutation({
    mutationFn,
    ...options,
    onError: (error: TError, variables: TVariables, context: TContext | undefined) => {
      const isAbort = isExpectedPasskeyAbort(error)
      const isNotAllowed = isExpectedPasskeyNotAllowed(error)
      if (isAbort) {
        getLogger().debug(
          'usePasskeyAuthWithHelpModal.ts',
          mutationFn.name || 'anonymousMutation',
          'Passkey auth aborted by a newer WebAuthn request; skip modal/error reporting',
          { variables, context, message: errorMessage(error) },
        )
        options?.onError?.(error, variables, context)
        return
      }
      if (isNotAllowed) {
        getLogger().warn(
          'usePasskeyAuthWithHelpModal.ts',
          mutationFn.name || 'anonymousMutation',
          'Passkey auth not allowed/timed out (user canceled or prompt expired); skip exception reporting',
          { variables, context, message: errorMessage(error) },
        )
        options?.onError?.(error, variables, context)
        return
      }

      const errorContext = {
        variables,
        context,
        message: '',
        type: PasskeysHelpModalTypes.Default,
      }
      let errorType = PasskeysHelpModalTypes.Default

      // Verify if the error message contains a transactionID from our BE
      const uuidRegex = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/
      if (error instanceof Error && uuidRegex.test(error.message)) {
        if (error.message.includes('not_found')) {
          errorType = PasskeysHelpModalTypes.InvalidPasskey
        } else {
          errorType = PasskeysHelpModalTypes.TechnicalError
        }
        errorContext.message = error.message
        errorContext.type = errorType
      }

      setPasskeysHelpModalType(errorType)
      getLogger().error(error, {
        tags: {
          file: 'usePasskeyAuthWithHelpModal',
          function: mutationFn.name,
        },
        extra: errorContext,
      })
      openPasskeysHelpModal()
      options?.onError?.(error, variables, context)
    },
  })
}
