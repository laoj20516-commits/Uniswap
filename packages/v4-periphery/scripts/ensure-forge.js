/**
 * v4-periphery CI pins Foundry v1.3.6+ (multi-solc: 0.8.26 + 0.8.28).
 * See .github/workflows/test.yml and scripts/ensure-solc.js.
 */
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");

const MIN_MAJOR = 1;
const MIN_MINOR = 3;

function parseForgeVersion(output) {
  const match = String(output).match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function isForgeVersionSupported(version) {
  if (!version) {
    return false;
  }
  if (version.major > MIN_MAJOR) {
    return true;
  }
  return version.major === MIN_MAJOR && version.minor >= MIN_MINOR;
}

function checkForgeVersion() {
  const forgePath = getForgePath();
  if (!forgePath) {
    process.stderr.write("[ensure-forge] forge executable not found.\n");
    process.exit(1);
  }

  const probe = spawnSync(forgePath, ["--version"], {
    encoding: "utf8",
    shell: process.platform === "win32" && forgePath === "forge",
  });
  const version = parseForgeVersion(probe.stdout || probe.stderr || "");
  if (!isForgeVersionSupported(version)) {
    const current = version ? `${version.major}.${version.minor}.${version.patch}` : "unknown";
    process.stderr.write(
      `[ensure-forge] Foundry ${current} is too old for v4-periphery (need >= ${MIN_MAJOR}.${MIN_MINOR}.0, CI uses v1.3.6).\n`,
    );
    process.stderr.write(
      "[ensure-forge] Upgrade: Git Bash → foundryup -i 1.3.6   or   https://book.getfoundry.sh/getting-started/installation\n",
    );
    process.exit(1);
  }
}

if (require.main === module) {
  checkForgeVersion();
  process.stdout.write("[ensure-forge] Foundry version OK\n");
}

module.exports = { checkForgeVersion, parseForgeVersion, isForgeVersionSupported };
