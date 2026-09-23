/**
 * Run forge test with output to .forge-test.log (avoids Turbo UTF-8 log errors on Windows).
 * Ensures Permit2 artifact is present for DeployPermit2Local before running tests.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");
const { ensurePermit2Artifact } = require("./ensure-permit2-artifact.js");

const pkgDir = path.resolve(__dirname, "..");
const logPath = path.join(pkgDir, ".forge-test.log");

ensurePermit2Artifact();

const forgePath = getForgePath();
const isWin = process.platform === "win32";
let result;

if (forgePath) {
  result = spawnSync(forgePath, ["test"], {
    cwd: pkgDir,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: isWin,
  });
  const out = (result.stdout || Buffer.alloc(0)).toString("binary");
  const err = (result.stderr || Buffer.alloc(0)).toString("binary");
  fs.writeFileSync(logPath, out + err, "binary");
} else if (isWin) {
  result = spawnSync(
    "powershell",
    ["-NoProfile", "-Command", `Set-Location -LiteralPath '${pkgDir.replace(/'/g, "''")}'; & forge test *> '${logPath.replace(/'/g, "''")}'; exit $LASTEXITCODE`],
    { stdio: "inherit", env: process.env }
  );
} else {
  const cmd = `cd "${pkgDir}" && forge test > "${logPath}" 2>&1; exit $?`;
  result = spawnSync("sh", ["-c", cmd], { stdio: "inherit", env: process.env });
}

if (result.status !== 0) {
  process.stderr.write("v4-periphery: forge test failed. See .forge-test.log\n");
  process.exit(result.status ?? 1);
}
process.stdout.write("v4-periphery: forge test complete\n");
