import type { NextPage } from 'next';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import DirectWalletSigningComponent from '../components/DirectWalletSigningComponent';
import { useEffect, useState } from 'react';

const Home: NextPage = () => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  return (
    <div className="container">
      <header>
        <h1>Web3 Wallet</h1>
        <ConnectButton />
      </header>

      <main>
        <section className="wallet-section">
          <h2>直接钱包签名</h2>
          <DirectWalletSigningComponent 
            onSignComplete={(data) => {
              console.log('签名成功:', data);
            }}
            onError={(error) => {
              console.error('签名失败:', error);
            }}
          />
        </section>
      </main>

      <style jsx>{`
        .container {
          max-width: 1200px;
          margin: 0 auto;
          padding: 20px;
        }

        header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 40px;
        }

        h1 {
          font-size: 2rem;
          color: #333;
        }

        main {
          display: flex;
          flex-direction: column;
          gap: 40px;
        }

        .wallet-section {
          background: #f8f9fa;
          padding: 20px;
          border-radius: 8px;
          box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }

        h2 {
          font-size: 1.5rem;
          color: #444;
          margin-bottom: 20px;
        }
      `}</style>
    </div>
  );
};

export default Home; 