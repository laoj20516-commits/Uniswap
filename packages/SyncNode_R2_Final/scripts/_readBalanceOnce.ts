import "dotenv/config";
import { createPublicClient, formatEther, getAddress, http } from "viem";
import { sepolia } from "viem/chains";

const owner = getAddress("0x043f2F2dC8aF1a2C8d988989059eDAe8a20FA60a");
const rpc = process.env.RPC_URL ?? process.env.SEPOLIA_RPC_URL;
if (!rpc) throw new Error("no rpc");
const client = createPublicClient({ chain: sepolia, transport: http(rpc, { timeout: 30_000 }) });
const [balance, block] = await Promise.all([client.getBalance({ address: owner }), client.getBlockNumber()]);
console.log(JSON.stringify({ balanceWei: balance.toString(), balanceEth: formatEther(balance), block: block.toString() }));
