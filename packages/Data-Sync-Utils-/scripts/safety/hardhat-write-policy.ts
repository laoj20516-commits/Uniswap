import { ethers, network } from 'hardhat';
import type { Signer } from 'ethers';
import type { Address, Hex } from 'viem';
import {
  assertLocalWriteOnly,
  assertWriteAllowed,
  type ValidatedWriteContext,
} from './write-policy';
import { submitOnceAndWait } from './transaction-executor';

async function observedInput(action: string, providedSigner?: Signer) {
  const [defaultSigner] = providedSigner ? [] : await ethers.getSigners();
  const signer = providedSigner ?? defaultSigner;
  if (!signer) {
    throw new Error(`${action} requires an available Hardhat signer`);
  }
  const provider = providedSigner?.provider ?? ethers.provider;
  if (!provider) {
    throw new Error(`${action} signer has no provider`);
  }
  const connectedNetwork = await provider.getNetwork();
  return {
    action,
    networkName: network.name,
    chainId: Number(connectedNetwork.chainId),
    signerAddress: await signer.getAddress(),
    confirmation: process.env.PUBLIC_NETWORK_CONFIRM,
  };
}

interface ViemPublicClientLike<Receipt> {
  getChainId(): Promise<number>;
  waitForTransactionReceipt(args: { hash: Hex }): Promise<Receipt>;
}

interface ViemWalletClientLike<Account extends { address: Address }> {
  account?: Account;
}

export async function submitViemWrite<
  Account extends { address: Address },
  Receipt extends { from: Address },
>(options: {
  action: string;
  publicClient: ViemPublicClientLike<Receipt>;
  walletClient: ViemWalletClientLike<Account>;
  submit: (account: Account) => Promise<Hex>;
  waitForReceipt?: (hash: Hex) => Promise<Receipt>;
  localOnly?: boolean;
  onHash?: (hash: Hex) => void | Promise<void>;
}): Promise<{ hash: Hex; receipt: Receipt; context: ValidatedWriteContext }> {
  const account = options.walletClient.account;
  if (!account) {
    throw new Error(`${options.action} requires a Viem wallet account`);
  }
  const observedChainId = await options.publicClient.getChainId();
  const input = {
    action: options.action,
    networkName: network.name,
    chainId: observedChainId,
    signerAddress: account.address,
    confirmation: process.env.PUBLIC_NETWORK_CONFIRM,
  };
  const context = options.localOnly
    ? assertLocalWriteOnly(input)
    : assertWriteAllowed(input);

  const { hash, receipt } = await submitOnceAndWait({
    submit: () => options.submit(account),
    waitForReceipt: transactionHash =>
      options.waitForReceipt
        ? options.waitForReceipt(transactionHash)
        : options.publicClient.waitForTransactionReceipt({
          hash: transactionHash,
        }),
    onHash: options.onHash,
  });

  const finalChainId = await options.publicClient.getChainId();
  if (finalChainId !== context.chainId) {
    throw new Error(
      `${options.action} RPC chain changed from ${context.chainId} to ${finalChainId}`
    );
  }
  if (receipt.from.toLowerCase() !== context.signerAddress.toLowerCase()) {
    throw new Error(
      `${options.action} transaction sender ${receipt.from} does not match validated signer ${context.signerAddress}`
    );
  }
  return { hash, receipt, context };
}

export async function assertHardhatWriteAllowed(
  action: string
): Promise<ValidatedWriteContext> {
  return assertWriteAllowed(await observedInput(action));
}

export async function assertHardhatSignerWriteAllowed(
  action: string,
  signer: Signer
): Promise<ValidatedWriteContext> {
  return assertWriteAllowed(await observedInput(action, signer));
}

export async function assertHardhatSignerLocalWriteOnly(
  action: string,
  signer: Signer
): Promise<ValidatedWriteContext> {
  return assertLocalWriteOnly(await observedInput(action, signer));
}

export async function assertHardhatLocalWriteOnly(
  action: string
): Promise<ValidatedWriteContext> {
  return assertLocalWriteOnly(await observedInput(action));
}
