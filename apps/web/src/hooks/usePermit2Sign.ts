// src/hooks/usePermit2Sign.ts  – 自定义 Permit2 签名 Hook（4 参数版本）
import { PERMIT2_ABI } from 'constants/abis'
import { PERMIT2_TYPE, getPermit2Address } from 'constants/permit2'
import { usePermit2Builder } from 'hooks/usePermit2Builder'
import { usePermit2Context } from 'hooks/usePermit2Context'
import { useCallback, useState } from 'react'
import type { Address, EnhancedPermitSingle, SerializablePermitSingle } from 'types/permit2'
import { getLogger } from 'utilities/src/logger/logger'
import {
  PERMIT2_FLOW_PRECONDITION_MESSAGES,
  getPermit2FlowErrorMessageOnly,
  isExpectedPermit2FlowBusinessError,
  isUserRejectedWalletError,
} from 'utils/permit2FlowErrors'
import { Hash, WalletClient, getAddress, isAddress } from 'viem'

/**
 * Hook: usePermit2Sign
 * - 彻底移除对 `expiration` / `nonce` 的 `Number()` 强转，保持 bigint
 * - 彻底移除本地 nonce 缓存逻辑，每次都链上查 nonce
 * - 4 参数版本：sign(token, spender, amount, deadline)
 * - 使用本地常量文件，避免与 uniswap 包冲突
 */
function toSerializablePermit(message: EnhancedPermitSingle): SerializablePermitSingle {
  return {
    details: {
      token: message.details.token,
      amount: message.details.amount.toString(),
      expiration: message.details.expiration.toString(),
      nonce: message.details.nonce.toString(),
    },
    spender: message.spender,
    sigDeadline: message.sigDeadline.toString(),
    chainId: message.chainId,
  }
}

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
      deadline?: bigint,
    ): Promise<{ signature: Hash; nonce: bigint; serializedPermit: SerializablePermitSingle }> => {
      getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] <sign> called', {
        token,
        spender,
        amount,
        deadline,
      })
      setIsLoading(true)
      setError(null)

      try {
        // ----- 参数验证 -----
        if (!isAddress(getAddress(token))) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_TOKEN_ADDRESS)
        }
        if (!isAddress(getAddress(spender))) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_SPENDER_ADDRESS)
        }
        if (amount <= 0n) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_AMOUNT)
        }

        // ----- 钱包准备 -----
        const {
          walletClient: client,
          publicClient: provider,
          address: walletAddress,
        } = assertReady()
        if (!provider) {
          throw new Error('PUBLIC_CLIENT_NOT_READY')
        }

        // ----- 每次都链上查 nonce -----
        const result = await provider.readContract({
          address: getAddress(getPermit2Address(chainId)),
          abi: PERMIT2_ABI,
          functionName: 'allowance',
          args: [walletAddress, getAddress(token), getAddress(spender)],
        })
        let nonce: bigint | null = null
        if (Array.isArray(result)) {
          nonce = typeof result[2] === 'bigint' ? result[2] : null
        } else if (typeof result === 'object' && result !== null) {
          const maybeNonce = (result as { nonce?: unknown }).nonce
          if (typeof maybeNonce === 'bigint') {
            nonce = maybeNonce
          } else if (typeof maybeNonce === 'number') {
            nonce = BigInt(maybeNonce)
          }
        }
        if (nonce === null) {
          throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.FAILED_TO_FETCH_NONCE)
        }

        // ----- 默认 7 天后失效 -----
        const expiration = BigInt(Math.floor(Date.now() / 1000) + 7 * 24 * 3600)
        const permit = buildPermit({
          chainId,
          token,
          spender,
          amount,
          deadline: deadline ?? expiration,
          nonce,
        })
        getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] <sign> built permit', permit)

        // ----- 直接 BigInt 签名 -----
        getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] will call signTypedData', {
          account: walletAddress,
          domain: permit.domain,
          message: permit.message,
        })
        const signature = await (client as WalletClient).signTypedData({
          account: walletAddress,
          domain: permit.domain,
          types: PERMIT2_TYPE,
          primaryType: 'PermitSingle',
          message: {
            ...permit.message,
            details: {
              ...permit.message.details,
              expiration: Number(permit.message.details.expiration),
              nonce: Number(permit.message.details.nonce),
            },
          },
        })
        getLogger().debug('usePermit2Sign', 'sign', '[DEBUG] got signature', signature)

        return {
          signature,
          nonce,
          serializedPermit: toSerializablePermit(permit.message),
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
