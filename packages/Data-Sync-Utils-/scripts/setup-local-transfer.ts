import { ethers, network } from 'hardhat';
import type {
  ContractTransactionResponse,
  Signer,
  TransactionReceipt,
} from 'ethers';
import fs from 'fs';
import path from 'path';
import { isAddress } from 'ethers';
import { assertHardhatSignerLocalWriteOnly } from './safety/hardhat-write-policy';
import { submitOnceAndWait } from './safety/transaction-executor';

interface LocalDeployment {
  mockToken?: string;
  spenders?: string[];
}

export interface LocalTransferFixture {
  network: string;
  chainId: number;
  token: string;
  node: string;
  source: string;
  operator: string;
  amount: string;
  sourceBalance: string;
  allowance: string;
  preparedAt: string;
}

const DEFAULT_AMOUNT = '100';
const DEFAULT_SOURCE_INDEX = 1;

function deploymentPath(): string {
  return path.join(
    process.cwd(),
    'deployments',
    `${network.name}-deployment.json`
  );
}

function loadDeployment(filePath: string): LocalDeployment {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Local deployment file not found: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as LocalDeployment;
}

function requiredAddress(value: string | undefined, label: string): string {
  if (!value || !isAddress(value)) {
    throw new Error(`${label} is missing or invalid`);
  }
  return value;
}

async function requireContract(address: string, label: string): Promise<void> {
  if ((await ethers.provider.getCode(address)) === '0x') {
    throw new Error(`${label} has no deployed code at ${address}`);
  }
}

async function submitLocalTransaction(
  action: string,
  signer: Signer,
  send: () => Promise<ContractTransactionResponse>
): Promise<TransactionReceipt> {
  await assertHardhatSignerLocalWriteOnly(action, signer);
  let submittedTransaction: ContractTransactionResponse | undefined;
  const { receipt } = await submitOnceAndWait({
    submit: async () => {
      submittedTransaction = await send();
      return submittedTransaction.hash;
    },
    onHash: hash => console.log(`${action} submitted: ${hash}`),
    waitForReceipt: async hash => {
      if (!submittedTransaction || submittedTransaction.hash !== hash) {
        throw new Error(`Submitted transaction unavailable for ${hash}`);
      }
      const transactionReceipt = await submittedTransaction.wait();
      if (!transactionReceipt) {
        throw new Error(`Receipt unavailable for ${hash}`);
      }
      return transactionReceipt;
    },
  });
  if (receipt.status !== 1) {
    throw new Error(`${action} reverted: ${receipt.hash}`);
  }
  return receipt;
}

function writeFixture(fixture: LocalTransferFixture): void {
  const outputPath = process.env.LOCAL_TRANSFER_FIXTURE_FILE?.trim();
  if (!outputPath) return;
  const absolutePath = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  const temporaryPath = `${absolutePath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(fixture, null, 2)}\n`);
  fs.renameSync(temporaryPath, absolutePath);
}

export async function prepareLocalTransfer(): Promise<LocalTransferFixture> {
  const filePath = deploymentPath();
  const deployment = loadDeployment(filePath);
  const tokenAddress = requiredAddress(deployment.mockToken, 'mockToken');
  const nodeAddress = requiredAddress(deployment.spenders?.[0], 'first spender');

  const signers = await ethers.getSigners();
  const sourceIndex = Number(
    process.env.LOCAL_TRANSFER_SOURCE_INDEX ?? DEFAULT_SOURCE_INDEX
  );
  if (!Number.isSafeInteger(sourceIndex) || sourceIndex <= 0) {
    throw new Error('LOCAL_TRANSFER_SOURCE_INDEX must be a positive integer');
  }
  const operator = signers[0];
  const source = signers[sourceIndex];
  if (!operator || !source) {
    throw new Error(`Hardhat signer ${sourceIndex} is unavailable`);
  }

  await assertHardhatSignerLocalWriteOnly('Local transfer fixture', operator);
  await requireContract(tokenAddress, 'MockToken');
  await requireContract(nodeAddress, 'Sync node');

  const amount = ethers.parseEther(
    process.env.LOCAL_TRANSFER_AMOUNT?.trim() || DEFAULT_AMOUNT
  );
  if (amount <= 0n) {
    throw new Error('LOCAL_TRANSFER_AMOUNT must be greater than zero');
  }

  const token = await ethers.getContractAt('MockToken', tokenAddress);
  const sourceAddress = await source.getAddress();
  const operatorAddress = await operator.getAddress();
  const currentBalance = await token.balanceOf(sourceAddress) as bigint;
  if (currentBalance < amount) {
    const shortfall = amount - currentBalance;
    await submitLocalTransaction(
      'Local MockToken distribution',
      operator,
      () => token.connect(operator).transfer(
        sourceAddress,
        shortfall
      ) as Promise<ContractTransactionResponse>
    );
  }

  const currentAllowance = await token.allowance(
    sourceAddress,
    nodeAddress
  ) as bigint;
  if (currentAllowance < amount) {
    await submitLocalTransaction(
      'Local sync node approval',
      source,
      () => token.connect(source).approve(
        nodeAddress,
        amount
      ) as Promise<ContractTransactionResponse>
    );
  }

  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const fixture: LocalTransferFixture = {
    network: network.name,
    chainId,
    token: tokenAddress,
    node: nodeAddress,
    source: sourceAddress,
    operator: operatorAddress,
    amount: amount.toString(),
    sourceBalance: (await token.balanceOf(sourceAddress) as bigint).toString(),
    allowance: (
      await token.allowance(sourceAddress, nodeAddress) as bigint
    ).toString(),
    preparedAt: new Date().toISOString(),
  };
  writeFixture(fixture);
  console.log(JSON.stringify(fixture, null, 2));
  return fixture;
}

if (require.main === module) {
  prepareLocalTransfer().catch((error: unknown) => {
    console.error(
      `Local transfer setup failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    process.exitCode = 1;
  });
}
