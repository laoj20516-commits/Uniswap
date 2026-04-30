"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// script/utils/deploy-utils.ts
var import_child_process = require("child_process");
var util = __toESM(require("util"), 1);

// script/utils/prepareNetwork.ts
var dotenv = __toESM(require("dotenv"), 1);
var import_fs_extra = __toESM(require("fs-extra"), 1);
var import_fs = require("fs");
var import_module = require("module");
var path = __toESM(require("path"), 1);
var process2 = __toESM(require("process"), 1);
function findResolveRepoEnvDefaultsPath() {
  let dir = process2.cwd();
  for (let i = 0; i < 14; i++) {
    const p = path.join(dir, "scripts", "resolve-repo-env-defaults.cjs");
    if ((0, import_fs.existsSync)(p)) {
      return p;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}
var resolverPath = findResolveRepoEnvDefaultsPath();
if (!resolverPath) {
  throw new Error("[prepareNetwork] scripts/resolve-repo-env-defaults.cjs not found; run from monorepo.");
}
var cjsRequire = (0, import_module.createRequire)(resolverPath);
var { envDefaultsPathFrom } = cjsRequire(resolverPath);
dotenv.config({ path: envDefaultsPathFrom(process2.cwd()), override: false });
var PACKAGE_ROOT = process2.cwd();
var CHAIN_CONSTANTS_FILE_NAME = "chain.ts";
var SUBGRAPH_ENV_FILE_NAME = ".subgraph-env";
async function prepare(network, subgraphName) {
  try {
    console.log(`preparing config for ${network} ${subgraphName} subgraph`);
    const chainConstantsFilePath = path.join(PACKAGE_ROOT, "config", network, CHAIN_CONSTANTS_FILE_NAME);
    const subgraphEnvFilePath = path.join(PACKAGE_ROOT, "config", network, SUBGRAPH_ENV_FILE_NAME);
    const chainConstantsOutputPath = path.join(PACKAGE_ROOT, "src", "common", CHAIN_CONSTANTS_FILE_NAME);
    const subgraphEnvOutputPath = path.join(PACKAGE_ROOT, SUBGRAPH_ENV_FILE_NAME);
    console.log("chain constants path:", chainConstantsFilePath, " to:", chainConstantsOutputPath);
    import_fs_extra.default.copySync(chainConstantsFilePath, chainConstantsOutputPath);
    import_fs_extra.default.copySync(subgraphEnvFilePath, subgraphEnvOutputPath);
  } catch (error) {
    console.error(error);
  }
}

// script/utils/deploy-utils.ts
var exec = util.promisify(import_child_process.exec);
var build = async (network, subgraphType) => {
  console.log(`Building subgraph for ${network}`);
  console.log(`
 Copying constants & templates for ${network} 
`);
  await prepare(network, subgraphType);
  console.log(`
 Generating manifest for ${network} ${subgraphType} subgraph 
`);
  await exec(
    `cross-env mustache config/${network}/config.json ${subgraphType}-subgraph.template.yaml > ${subgraphType}-subgraph.yaml`
  );
  const { stdout, stderr } = await exec(`graph codegen ${subgraphType}-subgraph.yaml`);
  console.log(stdout);
  console.log(stderr);
};

// script/build-all.ts
var networks = [
  "arbitrum-one",
  "avalanche",
  "base",
  "blast-mainnet",
  "bsc",
  "celo",
  "ethereum",
  "matic",
  "optimism",
  "soneium-mainnet",
  "unichain-mainnet",
  "worldchain-mainnet",
  "zksync-era",
  "zora-mainnet"
];
async function buildAllNetworks() {
  console.log("Starting build for all networks...\n");
  for (const network of networks) {
    try {
      console.log(`
=== Building for ${network} ===`);
      await build(network, "v3");
      console.log(`\u2705 Successfully built for ${network}`);
    } catch (error) {
      console.error(`\u274C Failed to build for ${network}:`, error);
    }
  }
  console.log("\n=== Build process completed ===");
}
buildAllNetworks().catch(console.error);
