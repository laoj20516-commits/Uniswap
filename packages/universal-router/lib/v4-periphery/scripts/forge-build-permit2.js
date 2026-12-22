/**
 * Build lib/permit2 (Forge) with log to lib/permit2/.forge-build.log.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");
const { checkForgeVersion } = require("./ensure-forge.js");

const peripheryDir = path.resolve(__dirname, "..");
const permit2Dir = path.join(peripheryDir, "lib", "permit2");
const logPath = path.join(permit2Dir, ".forge-build.log");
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
  process.stderr.write("permit2: forge executable not found\n");
  process.exit(1);
}

const result = spawnSync(forgePath, ["build"], {
  cwd: permit2Dir,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: isWin,
  env: { ...process.env, FOUNDRY_PROFILE: process.env.FOUNDRY_PROFILE || "default" },
});

const out = (result.stdout || Buffer.alloc(0)).toString("binary");
const err = (result.stderr || Buffer.alloc(0)).toString("binary");
fs.writeFileSync(logPath, out + err, "binary");

if (result.status !== 0) {
  process.stderr.write("permit2: forge build failed. See lib/permit2/.forge-build.log\n");
  process.exit(result.status ?? 1);
}
process.stdout.write("permit2: forge build complete\n");
