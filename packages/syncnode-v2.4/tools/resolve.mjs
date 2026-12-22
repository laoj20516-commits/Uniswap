/**
 * Unified toolchain paths for syncnode-v2.4 (Data-Sync-Utils-/tools style).
 * Prefer packages/syncnode-v2.4/tools, then package root node_modules, then PATH.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const PACKAGE_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const TOOLS_ROOT=path.join(PACKAGE_ROOT,'tools');

const win=()=>process.platform==='win32';

function binName(name){
 return win()?`${name}.cmd`:name;
}

function firstExisting(candidates){
 for(const c of candidates){
  if(c&&fs.existsSync(c))return c;
 }
 return null;
}

/** Absolute tools + package .bin dirs (existing only). */
export function binDirs({packageRoot=PACKAGE_ROOT}={}){
 const tools=path.join(packageRoot,'tools','node_modules','.bin');
 const pkg=path.join(packageRoot,'node_modules','.bin');
 return [tools,pkg].filter(d=>fs.existsSync(d));
}

/**
 * Resolve a CLI bin under tools → package → bare name.
 * @param {string} name e.g. wallet-cli | tronlink
 * @param {{env?:NodeJS.ProcessEnv,packageRoot?:string,envKey?:string}} [opts]
 */
export function resolveToolsBin(name,{env=process.env,packageRoot=PACKAGE_ROOT,envKey=null}={}){
 if(envKey&&env[envKey]&&String(env[envKey]).trim()){
  return path.resolve(String(env[envKey]).trim());
 }
 const file=binName(name);
 const hit=firstExisting([
  path.join(packageRoot,'tools','node_modules','.bin',file),
  path.join(packageRoot,'node_modules','.bin',file),
 ]);
 return hit||name;
}

export function hasToolsBin(name,{env=process.env,packageRoot=PACKAGE_ROOT,envKey=null}={}){
 const cleared={...env};
 if(envKey)delete cleared[envKey];
 const bin=resolveToolsBin(name,{env:cleared,packageRoot,envKey:null});
 return path.isAbsolute(bin)&&fs.existsSync(bin);
}

export function resolveWalletCliBin(opts={}){
 return resolveToolsBin('wallet-cli',{...opts,envKey:'V25_WALLET_CLI_BIN'});
}

export function resolveTronlinkCliBin(opts={}){
 return resolveToolsBin('tronlink',{...opts,envKey:'V25_TRONLINK_CLI_BIN'});
}

export function hasLocalWalletCliBin(opts={}){
 return hasToolsBin('wallet-cli',{...opts,envKey:'V25_WALLET_CLI_BIN'});
}

export function hasLocalTronlinkCliBin(opts={}){
 return hasToolsBin('tronlink',{...opts,envKey:'V25_TRONLINK_CLI_BIN'});
}

/**
 * Node install directory used by stack / Appium launchers.
 * Upstream wallet-cli engines: >=22.23.4 <23 || >=24.22.1 <25 || >=26.12.1
 * Prefer tools/node → node-v24.22.1 → legacy 22.13.1 → PATH.
 */
export function resolveNodeDir({env=process.env,packageRoot=PACKAGE_ROOT}={}){
 if(env.SYNCNODE_NODE_DIR&&String(env.SYNCNODE_NODE_DIR).trim()){
  return path.resolve(String(env.SYNCNODE_NODE_DIR).trim());
 }
 const toolsNode=path.join(packageRoot,'tools','node');
 const toolsNodeExe=path.join(toolsNode,win()?'node.exe':'bin/node');
 if(fs.existsSync(toolsNodeExe))return toolsNode;
 const preferred=[
  'D:\\tools\\node-v24.22.1-win-x64',
  'D:\\tools\\node-v22.23.4-win-x64',
  'D:\\tools\\node-v22.13.1-win-x64',
 ];
 for(const dir of preferred){
  if(fs.existsSync(path.join(dir,win()?'node.exe':'bin/node')))return dir;
 }
 return null;
}

export function resolveNodeExe(opts={}){
 const dir=resolveNodeDir(opts);
 if(!dir)return 'node';
 const exe=path.join(dir,win()?'node.exe':'bin/node');
 return fs.existsSync(exe)?exe:'node';
}

export function toolsStatus({env=process.env,packageRoot=PACKAGE_ROOT}={}){
 return {
  packageRoot,
  toolsRoot:path.join(packageRoot,'tools'),
  walletCli:resolveWalletCliBin({env,packageRoot}),
  walletCliLocal:hasLocalWalletCliBin({env,packageRoot}),
  tronlinkCli:resolveTronlinkCliBin({env,packageRoot}),
  tronlinkCliLocal:hasLocalTronlinkCliBin({env,packageRoot}),
  nodeDir:resolveNodeDir({env,packageRoot}),
  nodeExe:resolveNodeExe({env,packageRoot}),
  binDirs:binDirs({packageRoot}),
 };
}
