/**
 * Ensure Permit2 runtime bytecode is available under foundry-out/ for DeployPermit2Local.
 * Builds lib/permit2 if needed, then copies the artifact (Permit2 is 0.8.28 — outside this
 * package's solc graph, so it cannot be resolved via vm.getDeployedCode).
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { resolvePermit2ArtifactDir, main: copyPermit2Artifact } = require("./copy-permit2-artifact.js");

const pkgDir = path.resolve(__dirname, "..");

function runNode(script) {
  const result = spawnSync(process.execPath, [path.join(__dirname, script)], {
    cwd: pkgDir,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function ensurePermit2Artifact() {
  const dest = path.join(pkgDir, "foundry-out", "Permit2.sol", "Permit2.json");
  if (!fs.existsSync(dest) && !resolvePermit2ArtifactDir()) {
    process.stdout.write("[ensure-permit2-artifact] building lib/permit2…\n");
    runNode("forge-build-permit2.js");
  }
  copyPermit2Artifact();
}

module.exports = { ensurePermit2Artifact };

if (require.main === module) {
  try {
    ensurePermit2Artifact();
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  }
}
