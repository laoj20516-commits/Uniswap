/**
 * Read-only: writes the Sepolia runtime bytecode the T0 Foundry test etches at the real addresses
 * (test/fixtures/*.sepolia.runtime.hex) and prints each code hash. Never prints the RPC URL.
 *
 *   npx tsx scripts/level3DumpRuntimeFixtures.ts
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createPublicClient, getAddress, http, keccak256 } from "viem";

const TARGETS = [
  { file: "test/fixtures/ambireAccount7702.sepolia.runtime.hex", address: getAddress("0x5A7FC11397E9a8AD41BF10bf13F22B0a63f96f6d") },
  { file: "test/fixtures/entryPointV07.sepolia.runtime.hex", address: getAddress("0x0000000071727De22E5E9d8BAf0edAc6f37da032") },
  { file: "test/fixtures/snUsd.sepolia.runtime.hex", address: getAddress("0x801a52e09193e533770075fe4e1F15065EA39016") },
] as const;

const url = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ transport: http(url) });
if ((await client.getChainId()) !== 11155111) throw new Error("not Sepolia");
const block = await client.getBlockNumber();
for (const target of TARGETS) {
  const code = await client.getCode({ address: target.address, blockNumber: block });
  if (code === undefined || code === "0x") throw new Error(`no code at ${target.address}`);
  writeFileSync(target.file, code);
  console.log(JSON.stringify({ file: target.file, address: target.address, block: block.toString(), bytes: (code.length - 2) / 2, codeHash: keccak256(code) }));
}
