import { getLogger } from './logger';
import { ethers } from 'hardhat';

const logger = getLogger('permit2');

// 各链的 Permit2 地址
const CHAIN_PERMIT2: { [chainId: number]: string } = {
  1: '0x000000000022D473030F116dDEE9F6B43aC78BA3',    // Mainnet
  11155111: '0x000000000022D473030F116dDEE9F6B43aC78BA3', // Sepolia
  31337: '0x000000000022D473030F116dDEE9F6B43aC78BA3',  // Hardhat Network
};

/**
 * 获取当前网络的 Permit2 地址
 * @returns Permit2 合约地址
 */
export async function getPermit2Address(): Promise<string> {
  const network = await ethers.provider.getNetwork();

  const chainId = network.chainId;
  const networkName = network.name;

  logger.info(`当前网络: ${networkName} (Chain ID: ${chainId})`);

  const numericChainId = Number(chainId);
  const permit2Address = CHAIN_PERMIT2[numericChainId];
  if (!permit2Address) {
    throw new Error(`不支持的链 ID: ${chainId}`);
  }

  if (
    (numericChainId === 1 || numericChainId === 11155111) &&
    (await ethers.provider.getCode(permit2Address)) === '0x'
  ) {
    throw new Error(
      `Canonical Permit2 has no code on public chain ${numericChainId}`
    );
  }

  return permit2Address;
}