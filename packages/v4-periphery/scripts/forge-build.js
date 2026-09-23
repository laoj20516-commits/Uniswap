/**
 * Run forge build with output to .forge-build.log (avoids Turbo UTF-8 log errors on Windows).
 * After a successful build, re-copy Permit2 into foundry-out (forge may wipe unrelated artifacts).
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");
const { ensurePermit2Artifact } = require("./ensure-permit2-artifact.js");

const pkgDir = path.resolve(__dirname, "..");
const logPath = path.join(pkgDir, ".forge-build.log");

const forgePath = getForgePath();
const isWin = process.platform === "win32";
let result;

if (forgePath) {
  // Run forge by full path from Node (no shell, no PATH)
  result = spawnSync(forgePath, ["build"], {
    cwd: pkgDir,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: isWin,
  });
  const out = (result.stdout || Buffer.alloc(0)).toString("binary");
  const err = (result.stderr || Buffer.alloc(0)).toString("binary");
  fs.writeFileSync(logPath, out + err, "binary");
} else if (isWin) {
  const exe = "forge";
  result = spawnSync(
    "powershell",
    ["-NoProfile", "-Command", `Set-Location -LiteralPath '${pkgDir.replace(/'/g, "''")}'; & ${exe} build *> '${logPath.replace(/'/g, "''")}'; exit $LASTEXITCODE`],
    { stdio: "inherit", env: process.env }
  );
} else {
  const cmd = `cd "${pkgDir}" && forge build > "${logPath}" 2>&1; exit $?`;
  result = spawnSync("sh", ["-c", cmd], { stdio: "inherit", env: process.env });
}

if (result.status !== 0) {
  process.stderr.write("v4-periphery: forge build failed. See .forge-build.log\n");
  process.exit(result.status ?? 1);
}

ensurePermit2Artifact();
process.stdout.write("v4-periphery: forge build complete\n");
