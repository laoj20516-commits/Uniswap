/**
 * Prepare v4-core FFI test helpers (test/js-scripts).
 * Installs deps and builds dist/ when missing. Exports helpers for forge-build/test-core.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");

const defaultCoreDir = path.resolve(__dirname, "../lib/v4-core");
const isWin = process.platform === "win32";

function jsScriptsDir(coreDir = defaultCoreDir) {
  return path.join(coreDir, "test", "js-scripts");
}

function npmCmd() {
  return isWin ? "npm.cmd" : "npm";
}

function runNpm(args, cwd) {
  const result = spawnSync(npmCmd(), args, {
    cwd,
    stdio: "inherit",
    shell: isWin,
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`npm ${args.join(" ")} failed in ${cwd}`);
  }
}

function needsInstall(coreDir = defaultCoreDir) {
  return !fs.existsSync(path.join(jsScriptsDir(coreDir), "node_modules"));
}

function needsBuild(coreDir = defaultCoreDir) {
  const distDir = path.join(jsScriptsDir(coreDir), "dist");
  const required = ["getSqrtPriceAtTick.js", "getTickAtSqrtPrice.js", "getModifyLiquidityResult.js"];
  return required.some((f) => !fs.existsSync(path.join(distDir, f)));
}

/** Install + esbuild dist for FFI tests (does not delete node_modules like upstream npm run build). */
function ensureV4CoreJsScripts(coreDir = defaultCoreDir) {
  const jsDir = jsScriptsDir(coreDir);
  if (!needsBuild(coreDir)) {
    return;
  }
  if (needsInstall(coreDir)) {
    process.stdout.write("[v4-core] installing js-scripts dependencies…\n");
    runNpm(["install", "--no-audit", "--no-fund"], jsDir);
  }
  process.stdout.write("[v4-core] building js-scripts dist/…\n");
  const buildJs = path.join(jsDir, "build.js");
  const result = spawnSync(process.execPath, [buildJs], { cwd: jsDir, stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error("js-scripts build.js failed");
  }
}

function resolveNodeCmd() {
  const isWindows = process.platform === "win32";
  const whichCmd = isWindows ? ["cmd", ["/c", "where node"]] : ["sh", ["-c", "which node"]];
  const whichResult = spawnSync(whichCmd[0], whichCmd[1], { encoding: "utf8", windowsHide: true });
  const lines = (whichResult.stdout || "")
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines[0] && fs.existsSync(lines[0])) return lines[0];
  return fs.existsSync(process.execPath) ? process.execPath : null;
}

function resolveNpmCmd() {
  const isWindows = process.platform === "win32";
  const whichCmd = isWindows ? ["cmd", ["/c", "where npm"]] : ["sh", ["-c", "which npm"]];
  const whichResult = spawnSync(whichCmd[0], whichCmd[1], { encoding: "utf8", windowsHide: true });
  const lines = (whichResult.stdout || "")
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (isWindows) {
    const cmd = lines.find((l) => l.toLowerCase().endsWith("npm.cmd"));
    if (cmd && fs.existsSync(cmd)) return cmd;
  }
  if (lines[0] && fs.existsSync(lines[0])) return lines[0];
  const nodeDir = path.dirname(process.execPath);
  const candidate = path.join(nodeDir, isWindows ? "npm.cmd" : "npm");
  return fs.existsSync(candidate) ? candidate : null;
}

/** Forge child env: expose node (and npm) to vm.ffi on Windows. */
function forgeChildEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  const shimDir = path.join(__dirname, "ffi-shims");
  fs.mkdirSync(shimDir, { recursive: true });

  const nodeCmd = resolveNodeCmd();
  const npmCmd = resolveNpmCmd();
  const pathParts = [shimDir];

  if (nodeCmd) {
    if (isWin) {
      const shim = `@echo off\r\n"${nodeCmd}" %*\r\n`;
      fs.writeFileSync(path.join(shimDir, "node.cmd"), shim);
      fs.writeFileSync(path.join(shimDir, "node.bat"), shim);
    } else {
      try {
        fs.unlinkSync(path.join(shimDir, "node"));
      } catch {
        /* ignore */
      }
      fs.symlinkSync(nodeCmd, path.join(shimDir, "node"));
    }
    pathParts.push(path.dirname(nodeCmd));
  }

  if (npmCmd) {
    if (isWin) {
      const shim = `@echo off\r\n"${npmCmd}" %*\r\n`;
      fs.writeFileSync(path.join(shimDir, "npm.cmd"), shim);
      fs.writeFileSync(path.join(shimDir, "npm.bat"), shim);
    }
    pathParts.push(path.dirname(npmCmd));
  }

  env.PATH = pathParts.join(path.delimiter) + path.delimiter + (env.PATH || "");
  return env;
}

if (require.main === module) {
  try {
    ensureV4CoreJsScripts();
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  }
}

module.exports = { ensureV4CoreJsScripts, forgeChildEnv };
