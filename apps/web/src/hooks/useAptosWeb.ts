import { useEffect, useState } from 'react';

export function useAptosWeb() {
  const [provider, setProvider] = useState<any>(null);
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    const aptos = (window as any).aptos;
    if (aptos) {
      setProvider(aptos);
      aptos.connect().then((res: any) => {
        setAddress(res.address || null);
      }).catch(() => {});
    }
  }, []);

  return { provider, address };
}
