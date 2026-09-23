const { spawnSync } = require("child_process");
const path = require("path");
const { runForge } = require("./forge-runner.cjs");

const scriptsDir = __dirname;
const node = process.execPath;
const sync = spawnSync(node, [path.join(scriptsDir, "sync-deploy-permit2-bytecode.cjs")], {
  stdio: "inherit",
  env: process.env,
});
if (sync.status !== 0) {
  process.exit(sync.status ?? 1);
}

runForge({
  args: ["test", "--no-match-path", "test/integration/**"],
  logFile: ".forge-test.log",
  successMessage: "permit2: forge test (unit) complete",
});
