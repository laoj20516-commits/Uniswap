import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join, resolve } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(__dirname, "..");
/** Monorepo root (for INPUT_PATH like ./packages/... or packages/...) */
const workspaceRoot = join(__dirname, "..", "..", "..");

const { version } = JSON.parse(
  readFileSync(join(__dirname, "..", "package.json"), "utf8")
);

/** Solana chainId in this list; tokens with this are kept from tokens/solana.json only. */
const SOLANA_CHAIN_ID = 501000101;

/** Drop duplicate rows that share the same chain + address (e.g. merged from multiple JSON sources). */
function dedupeTokensByChainAndAddress(tokens) {
  const seen = new Set();
  const out = [];
  for (const t of tokens) {
    if (!t || typeof t.chainId !== "number" || t.address == null) {
      continue;
    }
    const key = `${t.chainId}-${String(t.address).toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(t);
  }
  return out;
}

async function resolveChainifyFn() {
  const mod = await import("@laotl5342/token-list-bridge-utils");
  const chainifyFn = mod.chainify ?? mod.default?.chainify;
  if (typeof chainifyFn !== "function") {
    throw new Error(
      "@laotl5342/token-list-bridge-utils.chainify is not a function. Run: yarn workspace @laotl5342/token-list-bridge-utils build",
    );
  }
  return chainifyFn;
}

// 与 Uniswap 官方 default-token-list 一致：EVM 先 chainify，再追加 solana
const mainnet = JSON.parse(readFileSync(join(__dirname, "tokens", "mainnet.json"), "utf8"));
const ropsten = JSON.parse(readFileSync(join(__dirname, "tokens", "ropsten.json"), "utf8"));
const rinkeby = JSON.parse(readFileSync(join(__dirname, "tokens", "rinkeby.json"), "utf8"));
const goerli = JSON.parse(readFileSync(join(__dirname, "tokens", "goerli.json"), "utf8"));
const kovan = JSON.parse(readFileSync(join(__dirname, "tokens", "kovan.json"), "utf8"));
const polygon = JSON.parse(readFileSync(join(__dirname, "tokens", "polygon.json"), "utf8"));
const mumbai = JSON.parse(readFileSync(join(__dirname, "tokens", "mumbai.json"), "utf8"));
const optimism = JSON.parse(readFileSync(join(__dirname, "tokens", "optimism.json"), "utf8"));
const celo = JSON.parse(readFileSync(join(__dirname, "tokens", "celo.json"), "utf8"));
const arbitrum = JSON.parse(readFileSync(join(__dirname, "tokens", "arbitrum.json"), "utf8"));
const bnb = JSON.parse(readFileSync(join(__dirname, "tokens", "bnb.json"), "utf8"));
const sepolia = JSON.parse(readFileSync(join(__dirname, "tokens", "sepolia.json"), "utf8"));
const avalanche = JSON.parse(readFileSync(join(__dirname, "tokens", "avalanche.json"), "utf8"));
const base = JSON.parse(readFileSync(join(__dirname, "tokens", "base.json"), "utf8"));
const blast = JSON.parse(readFileSync(join(__dirname, "tokens", "blast.json"), "utf8"));
const zksync = JSON.parse(readFileSync(join(__dirname, "tokens", "zksync.json"), "utf8"));
const worldchain = JSON.parse(readFileSync(join(__dirname, "tokens", "worldchain.json"), "utf8"));
const soneium = JSON.parse(readFileSync(join(__dirname, "tokens", "soneium.json"), "utf8"));
const zora = JSON.parse(readFileSync(join(__dirname, "tokens", "zora.json"), "utf8"));
const unichain = JSON.parse(readFileSync(join(__dirname, "tokens", "unichain.json"), "utf8"));
const xlayer = JSON.parse(readFileSync(join(__dirname, "tokens", "xlayer.json"), "utf8"));
const solana = JSON.parse(readFileSync(join(__dirname, "tokens", "solana.json"), "utf8"));

export default async function buildList() {
  const parsed = version.split(".");
  const listMeta = {
    name: "Uniswap Labs Default",
    timestamp: new Date().toISOString(),
    version: {
      major: +parsed[0],
      minor: +parsed[1],
      patch: +parsed[2],
    },
    tags: {},
    logoURI: "ipfs://QmNa8mQkrNKp1WEEeGjFezDmDeodkWRevGFN8JCV7b4Xir",
    keywords: ["uniswap", "default"],
  };

  const inputPath = process.env.INPUT_PATH?.trim();
  if (inputPath) {
    const isRepoRelative =
      inputPath.startsWith("./packages/") || inputPath.startsWith("packages/");
    const resolvedPath = isRepoRelative
      ? resolve(workspaceRoot, inputPath)
      : resolve(pkgDir, inputPath);
    if (existsSync(resolvedPath)) {
      console.error("INPUT_PATH: using token list from", resolvedPath);
      const list = JSON.parse(readFileSync(resolvedPath, "utf8"));
      if (!list.tokens || !Array.isArray(list.tokens)) {
        throw new Error("INPUT_PATH token list must have a 'tokens' array");
      }
      const evmTokens = list.tokens
        .filter((t) => t.chainId !== SOLANA_CHAIN_ID)
        .sort((t1, t2) => {
          if (t1.chainId === t2.chainId) {
            return t1.symbol.toLowerCase() < t2.symbol.toLowerCase() ? -1 : 1;
          }
          return t1.chainId < t2.chainId ? -1 : 1;
        });
      const l1List = { ...listMeta, tokens: evmTokens };
      const listWithBridgeInfo = { ...l1List, tokens: [...l1List.tokens] };
      listWithBridgeInfo.tokens.push(...solana);
      listWithBridgeInfo.tokens.sort((t1, t2) => {
        if (t1.chainId === t2.chainId) {
          return t1.symbol.toLowerCase() < t2.symbol.toLowerCase() ? -1 : 1;
        }
        return t1.chainId < t2.chainId ? -1 : 1;
      });
      listWithBridgeInfo.tokens = dedupeTokensByChainAndAddress(listWithBridgeInfo.tokens);
      return listWithBridgeInfo;
    }
    console.error("INPUT_PATH: file not found, building from tokens/*.json:", resolvedPath);
  }

  // Default: merge from src/tokens/*.json
  // EVM chains only for chainify (validates Ethereum addresses)
  const evmTokens = [
    ...mainnet,
    ...ropsten,
    ...goerli,
    ...kovan,
    ...rinkeby,
    ...polygon,
    ...mumbai,
    ...optimism,
    ...celo,
    ...arbitrum,
    ...bnb,
    ...sepolia,
    ...avalanche,
    ...base,
    ...blast,
    ...zksync,
    ...worldchain,
    ...soneium,
    ...zora,
    ...unichain,
    ...xlayer,
  ].sort((t1, t2) => {
    if (t1.chainId === t2.chainId) {
      return t1.symbol.toLowerCase() < t2.symbol.toLowerCase() ? -1 : 1;
    }
    return t1.chainId < t2.chainId ? -1 : 1;
  });

  const l1List = { ...listMeta, tokens: evmTokens };

  let listWithBridgeInfo;
  if (process.env.SKIP_CHAINIFY === "1" || process.env.SKIP_CHAINIFY === "true") {
    console.error("SKIP_CHAINIFY=1: skipping chainify (offline build).");
    listWithBridgeInfo = { ...l1List, tokens: [...l1List.tokens] };
  } else {
    try {
      const chainifyFn = await resolveChainifyFn();
      listWithBridgeInfo = await chainifyFn(l1List);
    } catch (err) {
      console.error("chainify failed (RPC timeout/revert), building without bridgeInfo:", err.message);
      listWithBridgeInfo = { ...l1List, tokens: [...l1List.tokens] };
    }
  }

  listWithBridgeInfo.tokens.push(...solana);

  listWithBridgeInfo.tokens.sort((t1, t2) => {
    if (t1.chainId === t2.chainId) {
      return t1.symbol.toLowerCase() < t2.symbol.toLowerCase() ? -1 : 1;
    }
    return t1.chainId < t2.chainId ? -1 : 1;
  });

  listWithBridgeInfo.tokens = dedupeTokensByChainAndAddress(listWithBridgeInfo.tokens);

  return listWithBridgeInfo;
}
