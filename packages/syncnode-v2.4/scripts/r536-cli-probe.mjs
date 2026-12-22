/**
 * Smoke both package-local CLIs (no broadcast, no KeyVault).
 * Usage: node scripts/r536-cli-probe.mjs [--address T...]
 */
import {createWalletCliAdapter,resolveWalletCliBin,hasLocalWalletCliBin} from '../automation/r535/src/wallet-cli-adapter.mjs';
import {createTronlinkCliAdapter,resolveTronlinkCliBin,hasLocalTronlinkCliBin} from '../automation/r535/src/tronlink-cli-adapter.mjs';

function arg(name){
 const i=process.argv.indexOf(name);
 return i>=0?process.argv[i+1]:null;
}

const address=arg('--address');
const out={
 walletCli:{localBin:hasLocalWalletCliBin(),bin:resolveWalletCliBin()},
 tronlinkCli:{localBin:hasLocalTronlinkCliBin(),bin:resolveTronlinkCliBin()},
};

try{
 const w=createWalletCliAdapter({network:'nile'});
 out.walletCli.probe=await w.probe();
 if(address)out.walletCli.permissionShow=await w.permissionShow(address);
}catch(e){
 out.walletCli.error={code:e.code||null,message:String(e.message||e).slice(0,200)};
}

try{
 const t=createTronlinkCliAdapter({network:'nile'});
 out.tronlinkCli.probe=await t.probe();
 if(address)out.tronlinkCli.balance=await t.balance(address);
}catch(e){
 out.tronlinkCli.error={code:e.code||null,message:String(e.message||e).slice(0,200)};
}

console.log(JSON.stringify(out,null,2));
const ok=out.walletCli.probe?.installed&&out.tronlinkCli.probe?.installed;
process.exit(ok?0:1);
