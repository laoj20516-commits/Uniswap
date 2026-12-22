const { execSync } = require("child_process");
const path = require("path");
const { loadEnvForChainify } = require("./load-env-for-chainify.cjs");

const pkgDir = path.join(__dirname, "..");

loadEnvForChainify();

const env = { ...process.env };
env.NODE_OPTIONS = (env.NODE_OPTIONS || "").trim().split(/\s+/).filter(Boolean).concat("--no-deprecation").join(" ");

const cwd = pkgDir;
execSync("npx tsx src/buildTokenList.ts", { stdio: "inherit", env, cwd });
