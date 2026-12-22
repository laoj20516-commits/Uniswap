/**
 * Run lib/v4-core forge test --isolate with log to lib/v4-core/.forge-test.log.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");
const { checkForgeVersion } = require("./ensure-forge.js");
const { ensureV4CoreJsScripts, forgeChildEnv } = require("./ensure-v4-core-js-scripts.js");

const peripheryDir = path.resolve(__dirname, "..");
const coreDir = path.join(peripheryDir, "lib", "v4-core");
const logPath = path.join(coreDir, ".forge-test.log");
const isWin = process.platform === "win32";

checkForgeVersion();

try {
  ensureV4CoreJsScripts(coreDir);
} catch (err) {
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
}

const forgePath = getForgePath();
if (!forgePath) {
  process.stderr.write("v4-core: forge executable not found\n");
  process.exit(1);
}

const args = ["test", "--isolate"];
if (process.env.FORGE_SNAPSHOT_CHECK === "1" || process.env.FORGE_SNAPSHOT_CHECK === "true") {
  args.push("--gas-report");
}

const result = spawnSync(forgePath, args, {
  cwd: coreDir,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: isWin,
  env: forgeChildEnv({ FOUNDRY_PROFILE: process.env.FOUNDRY_PROFILE || "default" }),
});

const out = (result.stdout || Buffer.alloc(0)).toString("binary");
const err = (result.stderr || Buffer.alloc(0)).toString("binary");
fs.writeFileSync(logPath, out + err, "binary");

if (result.status !== 0) {
  process.stderr.write("v4-core: forge test failed. See lib/v4-core/.forge-test.log\n");
  process.exit(result.status ?? 1);
}
process.stdout.write("v4-core: forge test complete\n");
