const { spawnSync } = require("child_process");
const path = require("path");

const scriptsDir = __dirname;
const node = process.execPath;

function runScript(name) {
  const scriptPath = path.join(scriptsDir, name);
  const result = spawnSync(node, [scriptPath], { stdio: "inherit", env: process.env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

runScript("forge-test.cjs");
runScript("forge-test-integration.cjs");
process.stdout.write("permit2: all tests complete\n");
