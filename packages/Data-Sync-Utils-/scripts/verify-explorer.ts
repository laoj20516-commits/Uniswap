/**
 * CLI: yarn verify:explorer:sepolia / verify:explorer:mainnet
 * Default linkMode=opt-in (PROXY_ADDRESS or VERIFY_SPENDERS=true).
 * For auto-link of all known nodes, use yarn audit:sepolia.
 */
import { runExplorerVerification } from './lib/explorer-verify';

runExplorerVerification().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
