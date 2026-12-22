import { config } from "../src/config.js";
import { createPermit2PublicClient, readPermit2Allowance } from "../src/permit2/client.js";

const owner = process.argv[2] as `0x${string}` | undefined;
const token = process.argv[3] as `0x${string}` | undefined;
if (!owner || !token) throw new Error("Usage: npm run demo -- <owner> <token>");

const client = createPermit2PublicClient(config.rpc, config.chainId);
const allowance = await readPermit2Allowance({
  client,
  permit2: config.permit2Address,
  owner,
  token,
  spender: config.spenderAddress,
});
console.log({ ...allowance, amount: allowance.amount.toString(), expiration: allowance.expiration.toString(), nonce: allowance.nonce.toString() });
