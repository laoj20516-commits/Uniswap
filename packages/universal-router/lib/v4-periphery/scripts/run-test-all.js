/**
 * Run v4-core + lib/permit2 + v4-periphery Forge test suites sequentially.
 */
const path = require("path");
const { spawnSync } = require("child_process");

const pkgDir = path.resolve(__dirname, "..");

function run(label, script) {
  process.stdout.write(`[test:all] ${label}…\n`);
  const result = spawnSync(process.execPath, [path.join(__dirname, script)], {
    cwd: pkgDir,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("v4-core build", "forge-build-core.js");
run("v4-core tests", "forge-test-core.js");
run("permit2 build", "forge-build-permit2.js");
run("permit2 tests", "forge-test-permit2.js");
run("v4-periphery build", "forge-build.js");
run("v4-periphery tests", "forge-test.js");
process.stdout.write("[test:all] complete\n");
