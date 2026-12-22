const path = require("path");
const { runForge } = require("./forge-runner.cjs");
const { loadPackageEnv } = require("./load-package-env.cjs");

loadPackageEnv(path.resolve(__dirname, ".."));

const forkUrl = process.env.FORK_URL || process.env.MAINNET_RPC_URL;

if (!forkUrl) {
  process.stdout.write(
    "permit2: skipping integration tests (set FORK_URL or MAINNET_RPC_URL, or add FORK_URL to .env)\n"
  );
  process.exit(0);
}

// Use CLI globs instead of FOUNDRY_PROFILE=integration: `match_path = "*/integration/*"`
// does not match Windows paths (backslashes). Dummy --no-match-path clears default profile exclusion.
runForge({
  args: [
    "test",
    "--match-path",
    "test/integration/**",
    "--no-match-path",
    "this/does/not/exist/**",
  ],
  logFile: ".forge-test-integration.log",
  env: { ...process.env, FORK_URL: forkUrl },
  successMessage: "permit2: forge test (integration) complete",
});
