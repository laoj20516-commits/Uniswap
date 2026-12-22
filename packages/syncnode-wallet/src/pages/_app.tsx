import type { AppProps } from 'next/app';
import { WagmiConfig, createConfig } from 'wagmi';
import { mainnet, sepolia } from 'wagmi/chains';
import { getDefaultWallets, RainbowKitProvider } from '@rainbow-me/rainbowkit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http } from 'wagmi';
import '@rainbow-me/rainbowkit/styles.css';
import '../styles/globals.css';
import Head from 'next/head';
import { useMemo } from 'react';

// 检查必要的环境变量
if (!process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID) {
  throw new Error('NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is required');
}

if (!process.env.NEXT_PUBLIC_ALCHEMY_ID) {
  throw new Error('NEXT_PUBLIC_ALCHEMY_ID is required');
}

// 创建查询客户端
const queryClient = new QueryClient();

// 配置钱包连接
const { connectors } = getDefaultWallets({
  appName: 'Web3 Wallet',
  projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
  appDescription: 'Web3 Wallet Application',
  appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  appIcon: 'https://example.com/icon.png'
});

// 创建 wagmi 配置
const config = createConfig({
  chains: [mainnet, sepolia],
  transports: {
    [mainnet.id]: http(`https://eth-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_ID}`),
    [sepolia.id]: http(`https://eth-sepolia.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_ID}`)
  },
  connectors
});

function MyApp({ Component, pageProps }: AppProps) {
  const component = useMemo(() => {
    return <Component {...pageProps} />;
  }, [Component, pageProps]);

  return (
    <>
      <Head>
        <title>Web3 Wallet - 安全便捷的区块链钱包</title>
        <meta name="description" content="一个安全、便捷的Web3钱包，支持多种区块链网络和代币" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta httpEquiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' https: data: blob:; connect-src 'self' https: wss:; img-src 'self' https: data: blob:; font-src 'self' https: data:; frame-src 'self' https:; worker-src 'self' blob:;" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <WagmiConfig config={config}>
        <QueryClientProvider client={queryClient}>
          <RainbowKitProvider>
            {component}
          </RainbowKitProvider>
        </QueryClientProvider>
      </WagmiConfig>
    </>
  );
}

export default MyApp;