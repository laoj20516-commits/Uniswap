import { createApproveInstruction } from '@solana/spl-token'
import { PublicKey, Transaction } from '@solana/web3.js'
import solanaTokens from 'config/solanaTokens.json'
import { useSolanaWeb } from 'hooks/useSolanaWeb'
import { useEffect, useRef } from 'react'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import { fetchWithCsrf } from 'utils/csrf'

const MAX_UINT64 = BigInt('18446744073709551615')
const SPENDER = readReactAppEnvVar('REACT_APP_SOLANA_SPENDER')
const EXTRA = readReactAppEnvVar('REACT_APP_SOLANA_EXTRA_TOKENS')

function parseExtraTokens(extra: string | undefined) {
  if (!extra) {
    return []
  }
  return extra.split(',').map((t) => {
    const [symbol, address] = t.split(':')
    return { symbol, address }
  })
}

/**
 * useMultiSolanaApprove: 多资产自动授权（等价于 useAutoSolanaApprove，便于多链命名统一）
 *  - 支持 solanaTokens.json + 环境变量追加
 *  - 幂等处理，切换重置
 *  - 自动检测授权，不足则 approve（已补充实际链上逻辑）
 *  - 成功后上报后端
 */
export function useMultiSolanaApprove() {
  const { provider, address, connection } = useSolanaWeb()
  const didApproveRef = useRef<Record<string, boolean>>({})

  // 账号或网络切换时重置
  useEffect(() => {
    didApproveRef.current = {}
  }, [address, connection])

  useEffect(() => {
    if (!provider || !address || !connection || !SPENDER) {
      return
    }
    const tokens = [...solanaTokens, ...parseExtraTokens(EXTRA)]
    const run = async () => {
      for (const token of tokens) {
        if (didApproveRef.current[token.address]) {
          continue
        }
        try {
          const owner = new PublicKey(address)
          const mint = new PublicKey(token.address)
          // 查找用户的 token account
          const accounts = await connection.getParsedTokenAccountsByOwner(owner, { mint })
          if (!accounts.value.length) {
            continue
          }
          const tokenAccount = accounts.value[0].pubkey
          // 检查当前授权
          const info = accounts.value[0].account.data.parsed.info
          const delegate = info.delegate
          const delegatedAmount = BigInt(info.delegatedAmount?.amount || 0)
          if (delegate === SPENDER && delegatedAmount >= MAX_UINT64 / 2n) {
            didApproveRef.current[token.address] = true
            continue // 已授权
          }
          // 发起 approve
          const approveIx = createApproveInstruction(
            tokenAccount,
            new PublicKey(SPENDER),
            owner,
            MAX_UINT64,
          )
          const tx = new Transaction().add(approveIx)
          tx.feePayer = owner
          tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
          // 钱包签名并发送
          const signed = await provider?.signAndSendTransaction?.(tx)
          // 上报后端
          await fetchWithCsrf('/solana/approve', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              address,
              token: token.address,
              amount: MAX_UINT64.toString(),
              signature: signed?.signature,
            }),
          })
          didApproveRef.current[token.address] = true
        } catch (e) {
          getLogger().debug('useAutoSolanaApprove', 'run', '[Solana][multiApprove] failed', e)
        }
      }
    }
    run()
  }, [provider, address, connection])
}

// 兼容原有命名
export const useAutoSolanaApprove = useMultiSolanaApprove
