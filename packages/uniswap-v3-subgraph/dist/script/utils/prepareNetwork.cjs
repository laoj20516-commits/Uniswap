"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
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
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// script/utils/prepareNetwork.ts
var prepareNetwork_exports = {};
__export(prepareNetwork_exports, {
  NETWORK: () => NETWORK,
  SUBGRAPH_TYPE: () => SUBGRAPH_TYPE,
  getAlchemyDeploymentParams: () => getAlchemyDeploymentParams,
  getSubgraphName: () => getSubgraphName,
  prepare: () => prepare,
  validateNetwork: () => validateNetwork,
  validateSubgraphType: () => validateSubgraphType
});
module.exports = __toCommonJS(prepareNetwork_exports);
var dotenv = __toESM(require("dotenv"), 1);
var import_fs_extra = __toESM(require("fs-extra"), 1);
var import_fs = require("fs");
var import_module = require("module");
var path = __toESM(require("path"), 1);
var process = __toESM(require("process"), 1);
function findResolveRepoEnvDefaultsPath() {
  let dir = process.cwd();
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
dotenv.config({ path: envDefaultsPathFrom(process.cwd()), override: false });
var PACKAGE_ROOT = process.cwd();
var NETWORK = /* @__PURE__ */ ((NETWORK2) => {
  NETWORK2["ARBITRUM"] = "arbitrum-one";
  NETWORK2["AVALANCHE"] = "avalanche";
  NETWORK2["BASE"] = "base";
  NETWORK2["BLAST"] = "blast-mainnet";
  NETWORK2["BSC"] = "bsc";
  NETWORK2["CELO"] = "celo";
  NETWORK2["ETHEREUM"] = "ethereum";
  NETWORK2["MATIC"] = "matic";
  NETWORK2["OPTIMISM"] = "optimism";
  NETWORK2["SONEIUM"] = "soneium-mainnet";
  NETWORK2["UNICHAIN"] = "unichain-mainnet";
  NETWORK2["WORLDCHAIN"] = "worldchain-mainnet";
  NETWORK2["ZKSYNC_ERA"] = "zksync-era";
  NETWORK2["ZORA"] = "zora-mainnet";
  return NETWORK2;
})(NETWORK || {});
var SUBGRAPH_TYPE = /* @__PURE__ */ ((SUBGRAPH_TYPE2) => {
  SUBGRAPH_TYPE2["V3_TOKENS"] = "v3-tokens";
  SUBGRAPH_TYPE2["V3"] = "v3";
  return SUBGRAPH_TYPE2;
})(SUBGRAPH_TYPE || {});
var CHAIN_CONSTANTS_FILE_NAME = "chain.ts";
var SUBGRAPH_ENV_FILE_NAME = ".subgraph-env";
function validateNetwork(network) {
  if (!network) {
    console.error("no network parameter passed");
    process.exit(-1);
  }
  if (!Object.values(NETWORK).map((n) => n.toString()).includes(network)) {
    console.error("invalid network parameter passed, pass either: ", ...Object.values(NETWORK));
    process.exit(-1);
  }
}
function validateSubgraphType(subgraphType) {
  if (!subgraphType) {
    console.error("no subgraph name parameter passed");
    process.exit(-1);
  }
  if (!Object.values(SUBGRAPH_TYPE).map((n) => n.toString()).includes(subgraphType)) {
    console.error("invalid subgraph name parameter passed, pass either: ", ...Object.values(SUBGRAPH_TYPE));
    process.exit(-1);
  }
}
function getSubgraphName(subgraphType) {
  dotenv.config({ path: ".subgraph-env" });
  if (subgraphType === "v3-tokens" /* V3_TOKENS */) {
    if (!process.env.V3_TOKEN_SUBGRAPH_NAME) {
      throw new Error("V3_TOKEN_SUBGRAPH_NAME must be set");
    }
    return process.env.V3_TOKEN_SUBGRAPH_NAME;
  }
  if (!process.env.V3_SUBGRAPH_NAME) {
    throw new Error("V3_SUBGRAPH_NAME must be set");
  }
  return process.env.V3_SUBGRAPH_NAME;
}
function getAlchemyDeploymentParams() {
  if (!process.env.ALCHEMY_DEPLOY_URL || !process.env.ALCHEMY_IPFS_URL || !process.env.ALCHEMY_DEPLOY_KEY) {
    throw new Error("ALCHEMY_DEPLOY_URL, ALCHEMY_IPFS_URL, and ALCHEMY_DEPLOY_KEY must be set");
  }
  return {
    node: process.env.ALCHEMY_DEPLOY_URL,
    ipfs: process.env.ALCHEMY_IPFS_URL,
    deployKey: process.env.ALCHEMY_DEPLOY_KEY
  };
}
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
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  NETWORK,
  SUBGRAPH_TYPE,
  getAlchemyDeploymentParams,
  getSubgraphName,
  prepare,
  validateNetwork,
  validateSubgraphType
});
