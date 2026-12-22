const { runForge } = require("./forge-runner.cjs");

const check = process.argv.includes("--check");
const args = check ? ["fmt", "--check"] : ["fmt"];

runForge({
  args,
  successMessage: check ? "permit2: forge fmt --check complete" : "permit2: forge fmt complete",
});
