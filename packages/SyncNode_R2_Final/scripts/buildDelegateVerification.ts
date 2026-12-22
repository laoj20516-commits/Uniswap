/**
 * Writes verification/Bounded7702Delegate.json: the standard JSON compiler input and compiler
 * version Etherscan needs to verify policy delegates. Commit the result; the worker's verification
 * loop and `npm run verify:delegate` read it, and a test fails when the contract source changes
 * without regenerating it.
 *
 * It must describe the compilation the deployed factory embeds: regenerate together with
 * `npm run deploy:delegate-factory`, not for a factory deployed from older sources.
 *
 *   npm run build:delegate-verification
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { DELEGATE_VERIFICATION_ARTIFACT } from "../src/verification/delegateVerification.js";

const CONTRACT = "contracts/Bounded7702Delegate.sol:Bounded7702Delegate";
const ANY_ADDRESS = "0x0000000000000000000000000000000000000001";

function forge(args: string[]): string {
  const result = spawnSync("forge", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`forge ${args[0]} failed:\n${result.stderr}`);
  return result.stdout;
}

forge(["build"]);
const standardJsonInput: unknown = JSON.parse(forge(["verify-contract", "--show-standard-json-input", ANY_ADDRESS, CONTRACT]));
const buildArtifact = z
  .object({ metadata: z.object({ compiler: z.object({ version: z.string() }) }) })
  .parse(JSON.parse(readFileSync("out/Bounded7702Delegate.sol/Bounded7702Delegate.json", "utf8")));

const outFile = fileURLToPath(DELEGATE_VERIFICATION_ARTIFACT);
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(
  outFile,
  `${JSON.stringify({ contractName: CONTRACT, compilerVersion: `v${buildArtifact.metadata.compiler.version}`, standardJsonInput }, null, 2)}\n`,
);
console.log(`wrote ${outFile} (solc v${buildArtifact.metadata.compiler.version})`);
