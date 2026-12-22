/**
 * Readonly: read EntryPoint UserOperationEvent for the Sepolia activation canary.
 * Never broadcasts. Never prints secrets.
 */
import "dotenv/config";
import { createPublicClient, formatEther, getAddress, http, parseAbi, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";

const TX = "0x21473614d37ab9ea5ea88e7a4b088bb4b5c5eae94a63684af2884511ff2828d3" as Hex;
const USER_OP_HASH = "0xdf4d59f1a129528e2b535a69fb8a6148e4c2a8ba640f79814fd213b29c11b397" as Hex;
const EXPECTED_SENDER = getAddress("0xB7478B8a1CeD0fA55B67280Ff512069B2a451e7F");
const EXPECTED_PAYMASTER = getAddress("0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC");
const CAP_WEI = 10n ** 16n; // 0.01 ETH approved ceiling

const rpc = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!rpc) throw new Error("RPC missing");

const client = createPublicClient({ chain: sepolia, transport: http(rpc) });
const abi = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash,address indexed sender,address indexed paymaster,uint256 nonce,bool success,uint256 actualGasCost,uint256 actualGasUsed)",
]);

const receipt = await client.getTransactionReceipt({ hash: TX });
const logs = await client.getLogs({
  address: ENTRY_POINT_V07,
  event: abi[0],
  args: { userOpHash: USER_OP_HASH },
  fromBlock: receipt.blockNumber,
  toBlock: receipt.blockNumber,
});

if (logs.length !== 1) {
  console.log(JSON.stringify({ ok: false, error: `expected 1 UserOperationEvent, got ${logs.length}` }));
  process.exit(2);
}

const log = logs[0]!;
const args = log.args;
const actualGasCost = args.actualGasCost ?? 0n;
const actualGasUsed = args.actualGasUsed ?? 0n;
const sender = args.sender ? getAddress(args.sender) : null;
const paymaster = args.paymaster ? getAddress(args.paymaster) : null;

const deposit = await client.readContract({
  address: EXPECTED_PAYMASTER,
  abi: parseAbi(["function getDeposit() view returns (uint256)"]),
  functionName: "getDeposit",
});

console.log(
  JSON.stringify(
    {
      ok: true,
      txHash: TX,
      userOpHash: USER_OP_HASH,
      blockNumber: receipt.blockNumber.toString(),
      success: args.success === true,
      sender,
      senderMatchesExecutor: sender === EXPECTED_SENDER,
      paymaster,
      paymasterMatches: paymaster === EXPECTED_PAYMASTER,
      nonce: args.nonce?.toString() ?? null,
      actualGasCostWei: actualGasCost.toString(),
      actualGasCostEth: formatEther(actualGasCost),
      actualGasUsed: actualGasUsed.toString(),
      withinApprovedCap: actualGasCost <= CAP_WEI,
      approvedCapEth: formatEther(CAP_WEI),
      paymasterDepositNowWei: deposit.toString(),
      paymasterDepositNowEth: formatEther(deposit),
      budgetNote:
        "Canary used in-process MemorySponsorLedger; this read confirms on-chain actualGasCost vs 0.01 ETH cap only — not Postgres daily-budget settle",
    },
    null,
    2,
  ),
);

if (args.success !== true || sender !== EXPECTED_SENDER || paymaster !== EXPECTED_PAYMASTER || actualGasCost > CAP_WEI) {
  process.exitCode = 2;
}
