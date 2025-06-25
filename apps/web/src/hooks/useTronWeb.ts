import { useEffect, useState } from 'react';
import type { TronWeb as TronWebType } from 'tronweb';

// 判断当前 tronWeb 是否主网
function isTronMainnet(tronWeb: any): boolean {
  return !!tronWeb && typeof tronWeb.fullNode?.host === 'string' && tronWeb.fullNode.host.includes('trongrid.io');
}

export function useTronWeb() {
  const [tronWeb, setTronWeb] = useState<TronWebType | null>(null);
  const [address, setAddress] = useState<string>();
  const [isTron, setIsTron] = useState(false);

  useEffect(() => {
    let lastAddress = '';
    let lastTronWeb: any = null;
    const timer = setInterval(() => {
      const injected = (window as any).tronWeb;
      if (injected && injected.ready) {
        const base58 = injected.defaultAddress?.base58;
        if (lastTronWeb !== injected || lastAddress !== base58) {
          setTronWeb(injected);
          setAddress(base58);
          setIsTron(isTronMainnet(injected));
          lastTronWeb = injected;
          lastAddress = base58;
        }
      } else {
        setTronWeb(null);
        setAddress(undefined);
        setIsTron(false);
      }
    }, 500);
    return () => clearInterval(timer);
  }, []);

  return { tronWeb, address, isTron };
}
