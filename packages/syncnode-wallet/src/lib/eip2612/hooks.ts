import { useCallback } from 'react';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { signPermit, submitPermit, PermitParams, PermitData } from './implementation';

export function useEIP2612() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const sign = useCallback(async (params: PermitParams): Promise<PermitData> => {
    if (!address || !walletClient || !publicClient) {
      throw new Error('钱包未连接');
    }

    return signPermit(params, publicClient, walletClient);
  }, [address, walletClient, publicClient]);

  const submit = useCallback(async (permitData: PermitData): Promise<`0x${string}`> => {
    if (!publicClient) {
      throw new Error('Provider not available');
    }

    return submitPermit(permitData, publicClient);
  }, [publicClient]);

  return {
    sign,
    submit
  };
} 