/**
 * Read-only: prints the delegation state and the business allowances of one owner at one block, as
 * separate dimensions (design §8). Use before and after every T1–T5 step. Never prints the RPC URL.
 *
 *   npx tsx scripts/level3Eoa7702Readback.ts --config config/level3.eoa7702.sepolia.json --owner 0x... --spender 0x... [--block 123]
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createPublicClient, getAddress, http } from "viem";
import { classifyEoa7702Code, implementationCodeMatches } from "../src/level3/eoa7702/ambireAccount7702.js";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import { readEoa7702Snapshot } from "../src/level3/eoa7702/eoa7702Snapshot.js";

const { values } = parseArgs({
  options: { config: { type: "string" }, owner: { type: "string" }, spender: { type: "string" }, block: { type: "string" }, "nonce-key": { type: "string" } },
});
if (!values.config || !values.owner || !values.spender) throw new Error("Usage: level3Eoa7702Readback.ts --config <file> --owner <address> --spender <address> [--block <n>]");
const parsed = parseEoa7702Config(JSON.parse(readFileSync(values.config, "utf8")));
if (!parsed.ok) throw new Error(`Invalid config: ${parsed.problems.join(", ")}`);
const config = parsed.config;
const url = process.env.LEVEL3_OPS_RPC_URL ?? process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ transport: http(url) });
if ((await client.getChainId()) !== config.chainId) throw new Error("CHAIN_MISMATCH");

const snapshot = await readEoa7702Snapshot(
  client,
  {
    owner: getAddress(values.owner),
    token: config.policyTemplate.token,
    permit2: config.binding.permit2,
    spender: getAddress(values.spender),
    entryPoint: config.binding.entryPoint,
    delegateImplementation: config.binding.delegateImplementation,
    ...(values["nonce-key"] === undefined ? {} : { nonceKey: BigInt(values["nonce-key"]) }),
  },
  values.block === undefined ? undefined : BigInt(values.block),
);
const state = classifyEoa7702Code(snapshot.delegation.code, config.binding.delegateImplementation);
console.log(
  JSON.stringify(
    {
      at: new Date().toISOString(),
      blockNumber: snapshot.blockNumber.toString(),
      blockHash: snapshot.blockHash,
      delegation: {
        state: state.kind,
        code: snapshot.delegation.code ?? "0x",
        implementationCodeMatchesPin: implementationCodeMatches(snapshot.delegation.implementationCode, config.binding.delegateCodeHash),
        eoaNonce: snapshot.delegation.eoaNonce,
        entryPointNonce: snapshot.delegation.entryPointNonce.toString(),
      },
      business: Object.fromEntries(
        Object.entries(snapshot.business).map(([key, value]) => [key, typeof value === "bigint" ? value.toString() : value]),
      ),
    },
    null,
    2,
  ),
);
