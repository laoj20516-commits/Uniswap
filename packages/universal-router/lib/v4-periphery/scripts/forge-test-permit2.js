/**
 * Run lib/permit2 forge test (unit tests; integration excluded by foundry.toml default).
 * Set FOUNDRY_PROFILE=integration for fork tests (requires FORK_URL in lib/permit2/.env).
 * @dev Upstream permit2 uses plain `forge test` (no --isolate); GasSnapshot setUp breaks under isolate.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { getForgePath } = require("./forge-path.js");
const { checkForgeVersion } = require("./ensure-forge.js");

const peripheryDir = path.resolve(__dirname, "..");
const permit2Dir = path.join(peripheryDir, "lib", "permit2");
const logPath = path.join(permit2Dir, ".forge-test.log");
const isWin = process.platform === "win32";

checkForgeVersion();

const forgePath = getForgePath();
if (!forgePath) {
  process.stderr.write("permit2: forge executable not found\n");
  process.exit(1);
}

const profile = process.env.FOUNDRY_PROFILE || "default";
const isIntegration = profile === "integration";

function hasForkUrl() {
  if (process.env.FORK_URL) {
    return true;
  }
  const envPath = path.join(permit2Dir, ".env");
  if (!fs.existsSync(envPath)) {
    return false;
  }
  return /^FORK_URL\s*=/m.test(fs.readFileSync(envPath, "utf8"));
}

function buildForgeTestArgs() {
  const args = ["test"];
  // Foundry 1.3.x on Windows: foundry.toml match_path/no_match_path globs using
  // `*/integration/*` never match test files (path separator mismatch). Override on CLI.
  if (isWin) {
    if (isIntegration) {
      args.push("--match-path", "test/integration/**/*.t.sol", "--no-match-path", "__none__");
    } else {
      args.push("--no-match-path", "test/integration/**/*.t.sol");
    }
  }
  return args;
}

if (isIntegration && !hasForkUrl()) {
  process.stderr.write(
    "permit2: FOUNDRY_PROFILE=integration requires FORK_URL (set env or lib/permit2/.env)\n",
  );
  process.exit(1);
}

const result = spawnSync(forgePath, buildForgeTestArgs(), {
  cwd: permit2Dir,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: isWin,
  env: { ...process.env, FOUNDRY_PROFILE: profile },
});

const out = (result.stdout || Buffer.alloc(0)).toString("binary");
const err = (result.stderr || Buffer.alloc(0)).toString("binary");
fs.writeFileSync(logPath, out + err, "binary");

if (result.status !== 0) {
  process.stderr.write("permit2: forge test failed. See lib/permit2/.forge-test.log\n");
  process.exit(result.status ?? 1);
}
process.stdout.write("permit2: forge test complete\n");
