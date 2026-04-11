const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

// 仅从 packages/default-token-list/.env 和 packages/token-list-bridge-utils/.env 加载，供 chainify 使用 MAINNET_RPC 等
const pkgDir = path.join(__dirname, "..");
const defaultTokenListEnv = path.join(pkgDir, ".env");
const bridgeUtilsEnv = path.join(pkgDir, "..", "token-list-bridge-utils", ".env");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const raw = trimmed.slice(eq + 1).trim();
    let value = raw;
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
      value = raw.slice(1, -1).replace(/\\n/g, "\n");
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(defaultTokenListEnv);
loadEnvFile(bridgeUtilsEnv);

// chainify 使用 MAINNET_RPC；.env.defaults 里多为 REACT_APP_MAINNET_RPC_URL / REACT_APP_RPC_URL / MAINNET_RPC_URL
if (!process.env.MAINNET_RPC || process.env.MAINNET_RPC === "") {
  process.env.MAINNET_RPC =
    process.env.REACT_APP_MAINNET_RPC_URL ||
    process.env.REACT_APP_RPC_URL ||
    process.env.MAINNET_RPC_URL ||
    "";
}

const env = { ...process.env };
env.NODE_OPTIONS = (env.NODE_OPTIONS || "").trim().split(/\s+/).filter(Boolean).concat("--no-deprecation").join(" ");

const cwd = pkgDir;
execSync("npx tsx src/buildTokenList.ts", { stdio: "inherit", env, cwd });
