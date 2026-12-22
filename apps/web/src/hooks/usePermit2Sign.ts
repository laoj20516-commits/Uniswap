import {
  getPermit2Address,
  PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
  PERMIT2_SIG_DEADLINE_SECONDS,
} from 'constants/permit2'
import { usePermit2Builder } from 'hooks/usePermit2Builder'
import { usePermit2Context } from 'hooks/usePermit2Context'
import { useCallback, useState } from 'react'
import type { Address, SerializablePermitSingle } from 'types/permit2'
import { PERMIT2_ABI } from 'uniswap/src/abis/permit2'
import { getLogger } from 'utilities/src/logger/logger'
import { serializePermit } from 'utils/permit2'
import {
  PERMIT2_FLOW_PRECONDITION_MESSAGES,
  getPermit2FlowErrorMessageOnly,
  isExpectedPermit2FlowBusinessError,
  isUserRejectedWalletError,
} from 'utils/permit2FlowErrors'
import { resolveWalletActiveChainId } from 'utils/walletClientChain'
import { Hash, getAddress, isAddress } from 'viem'

/**
 * Parse Permit2 `allowance` return → nonce.
 * viem may return a tuple `[amount, expiration, nonce]` and/or a named object;
 * `uint48` fields are often `number`, not `bigint`.
 */
export function parsePermit2AllowanceNonce(result: unknown): bigint | null {
  const coerce = (value: unknown): bigint | null => {
    if (typeof value === 'bigint') {
      return value
    }
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return BigInt(value)
    }
    if (typeof value === 'string' && value.length > 0) {
      try {
        return BigInt(value)
      } catch {
        return null
      }
    }
    return null
  }

  if (Array.isArray(result)) {
    return coerce(result[2])
  }
  if (typeof result === 'object' && result !== null) {
    return coerce((result as { nonce?: unknown }).nonce)
  }
  return null
}

/**
 * Hook: usePermit2Sign
 * EIP-712 via usePermit2Builder → AllowanceTransfer.getPermitData (same as usePermitAllowance).
 * Wire format via {@link serializePermit} (same as POST /api/permit2/submit).
 */
export function usePermit2Sign() {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const { chainId, assertReady } = usePermit2Context()
  const buildPermit = usePermit2Builder()

  const sign = useCallback(
    async (
      token: Address,
      spender: Address,
      amount: bigint,
      deadlines?: {
        expiration?: bigint
        sigDeadline?: bigint
      },
    ): Promise<{ signature: Hash; nonce: bigint; serializedPermit: SerializablePermitSingle }> => {
      getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] <sign> called', {
        token,
        spender,
        amount,
        deadlines,
      })
      setIsLoading(true)
      setError(null)

      try {
        if (!isAddress(getAddress(token))) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_TOKEN_ADDRESS)
        }
        if (!isAddress(getAddress(spender))) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_SPENDER_ADDRESS)
        }
        if (amount <= 0n) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_AMOUNT)
        }

        const {
          walletClient: client,
          publicClient: provider,
          address: walletAddress,
        } = assertReady()
        if (!provider) {
          throw new Error('PUBLIC_CLIENT_NOT_READY')
        }

        const walletActiveChainId = await resolveWalletActiveChainId(client)
        if (walletActiveChainId != null && walletActiveChainId !== chainId) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.CHAIN_ID_MISMATCH)
        }

        const result = await provider.readContract({
          address: getPermit2Address(chainId),
          abi: PERMIT2_ABI,
          functionName: 'allowance',
          args: [walletAddress, getAddress(token), getAddress(spender)],
        })
        const nonce = parsePermit2AllowanceNonce(result)
        if (nonce === null) {
          getLogger().warn('usePermit2Sign', 'sign', '[Permit2] allowance nonce parse failed', {
            result,
            chainId,
            token,
            spender,
          })
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.FAILED_TO_FETCH_NONCE)
        }

        const nowSec = BigInt(Math.floor(Date.now() / 1000))
        const permit = buildPermit({
          chainId,
          token,
          spender,
          amount,
          expiration: deadlines?.expiration ?? nowSec + BigInt(PERMIT2_ALLOWANCE_EXPIRATION_SECONDS),
          sigDeadline: deadlines?.sigDeadline ?? nowSec + BigInt(PERMIT2_SIG_DEADLINE_SECONDS),
          nonce,
        })
        getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] <sign> built permit', {
          domain: permit.domain,
          message: permit.message,
          chainId: permit.chainId,
        })

        // EIP-712 message = official PermitSingle only (no message.chainId).
        const eip712Message = {
          details: {
            token: permit.message.details.token,
            amount: permit.message.details.amount,
            expiration: Number(permit.message.details.expiration),
            nonce: Number(permit.message.details.nonce),
          },
          spender: permit.message.spender,
          sigDeadline: permit.message.sigDeadline,
        }

        getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] will call signTypedData', {
          account: walletAddress,
          domain: permit.domain,
          message: eip712Message,
        })
        const signature = await client.signTypedData({
          account: walletAddress,
          domain: permit.domain,
          types: permit.types,
          primaryType: 'PermitSingle',
          message: eip712Message,
        })
        getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] got signature', signature)

        return {
          signature,
          nonce,
          serializedPermit: serializePermit({
            ...permit.message,
            chainId: permit.chainId,
          }),
        }
      } catch (err: unknown) {
        if (isUserRejectedWalletError(err)) {
          getLogger().info('usePermit2Sign', 'sign', '[Permit2] 用户在钱包内取消了 EIP-712 签名请求')
        } else if (isExpectedPermit2FlowBusinessError(err)) {
          getLogger().info(
            'usePermit2Sign',
            'sign',
            `[Permit2] 预期内中断：${getPermit2FlowErrorMessageOnly(err)}`,
          )
        } else {
          getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] sign error', err)
        }
        setError(err instanceof Error ? err : new Error('UNKNOWN_ERROR'))
        throw err
      } finally {
        setIsLoading(false)
      }
    },
    [chainId, buildPermit, assertReady],
  )

  return { sign, isLoading, error }
}
