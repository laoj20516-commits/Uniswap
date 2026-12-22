/**
 * Copy Permit2 build artifact into v4-periphery foundry-out.
 * Prefers lib/permit2/out (submodule pin); falls back to packages/permit2/out.
 * Enables DeployPermit2Local to load bytecode without importing Permit2.sol (=0.8.28).
 */
const fs = require("fs");
const path = require("path");

const pkgDir = path.resolve(__dirname, "..");
const destDir = path.join(pkgDir, "foundry-out", "Permit2.sol");

const permit2Sources = [
  { label: "lib/permit2", dir: path.join(pkgDir, "lib", "permit2") },
  { label: "packages/permit2", dir: path.resolve(pkgDir, "../permit2") },
];

function resolvePermit2ArtifactDir() {
  for (const { label, dir } of permit2Sources) {
    const artifactDir = path.join(dir, "out", "Permit2.sol");
    const json = path.join(artifactDir, "Permit2.json");
    if (fs.existsSync(json)) {
      return { label, artifactDir };
    }
  }
  return null;
}

function copyIfExists(srcDir, name) {
  const src = path.join(srcDir, name);
  const dest = path.join(destDir, name);
  if (!fs.existsSync(src)) {
    throw new Error(`missing ${src}`);
  }
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(src, dest);
}

function main() {
  const resolved = resolvePermit2ArtifactDir();
  if (!resolved) {
    throw new Error(
      "Permit2 artifact not found — run: node scripts/forge-build-permit2.js (or cd lib/permit2 && forge build)",
    );
  }

  copyIfExists(resolved.artifactDir, "Permit2.json");
  const bin = path.join(resolved.artifactDir, "Permit2.bin");
  if (fs.existsSync(bin)) {
    copyIfExists(resolved.artifactDir, "Permit2.bin");
  }

  process.stdout.write(
    `[copy-permit2-artifact] Permit2.sol:Permit2 from ${resolved.label} → foundry-out/\n`,
  );
}

try {
  if (require.main === module) {
    main();
  }
} catch (err) {
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
}

module.exports = { resolvePermit2ArtifactDir, main };
