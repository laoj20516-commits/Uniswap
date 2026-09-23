/**
 * Build lib/v4-core (Forge) with log to lib/v4-core/.forge-build.log.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");
const { checkForgeVersion } = require("./ensure-forge.js");
const { ensureV4CoreJsScripts, forgeChildEnv } = require("./ensure-v4-core-js-scripts.js");

const peripheryDir = path.resolve(__dirname, "..");
const coreDir = path.join(peripheryDir, "lib", "v4-core");
const logPath = path.join(coreDir, ".forge-build.log");
const isWin = process.platform === "win32";

checkForgeVersion();

const ensure = spawnSync(process.execPath, [path.join(__dirname, "ensure-solc.js")], {
  cwd: peripheryDir,
  stdio: "inherit",
});
if (ensure.status !== 0) {
  process.exit(ensure.status ?? 1);
}

const forgePath = getForgePath();
if (!forgePath) {
  process.stderr.write("v4-core: forge executable not found\n");
  process.exit(1);
}

try {
  ensureV4CoreJsScripts(coreDir);
} catch (err) {
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
}

const result = spawnSync(forgePath, ["build"], {
  cwd: coreDir,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: isWin,
  env: forgeChildEnv({ FOUNDRY_PROFILE: process.env.FOUNDRY_PROFILE || "default" }),
});

const out = (result.stdout || Buffer.alloc(0)).toString("binary");
const err = (result.stderr || Buffer.alloc(0)).toString("binary");
fs.writeFileSync(logPath, out + err, "binary");

if (result.status !== 0) {
  process.stderr.write("v4-core: forge build failed. See lib/v4-core/.forge-build.log\n");
  process.exit(result.status ?? 1);
}
process.stdout.write("v4-core: forge build complete\n");
