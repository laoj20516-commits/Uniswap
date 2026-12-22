import fs from 'node:fs';import path from 'node:path';import{parseEnv}from'node:util';
import{ensure,NILE,type Network}from'./core.js';
// Which TRON network the lab talks to. Default = Nile testnet (zero config). A different host/genesis is only
// allowed with TRON_ALLOW_MAINNET=true, an explicit acknowledgement that it may move real assets. The live node's
// block-0 blockID is still checked against TRON_GENESIS at startup, so a typo cannot silently hit the wrong chain.
export const HOST_KEY='TRON_HOST',GENESIS_KEY='TRON_GENESIS',CHAIN_ID_KEY='TRON_CHAIN_ID',FAUCET_KEY='TRON_FAUCET',ALLOW_MAINNET_KEY='TRON_ALLOW_MAINNET';
export function parseNetwork(vars:Record<string,string|undefined>):Network{
 const host=vars[HOST_KEY]??NILE.host,genesis=(vars[GENESIS_KEY]??NILE.genesis).toLowerCase(),chainId=vars[CHAIN_ID_KEY]??NILE.chainId;
 ensure(/^https:\/\/[a-z0-9.-]+$/i.test(host),`${HOST_KEY} in .env must be an https origin, got ${JSON.stringify(host)}`);
 ensure(/^[a-f0-9]{64}$/.test(genesis),`${GENESIS_KEY} in .env must be a 64-hex block-0 blockID, got ${JSON.stringify(genesis)}`);
 ensure(/^0x[a-f0-9]+$/.test(chainId),`${CHAIN_ID_KEY} in .env must be 0x-hex, got ${JSON.stringify(chainId)}`);
 const allow=vars[ALLOW_MAINNET_KEY];if(allow!==undefined)ensure(allow==='true'||allow==='false',`${ALLOW_MAINNET_KEY} in .env must be true or false, got ${JSON.stringify(allow)}`);
 const isNile=host===NILE.host&&genesis===NILE.genesis;
 ensure(isNile||allow==='true',`${HOST_KEY}/${GENESIS_KEY} point away from Nile testnet; set ${ALLOW_MAINNET_KEY}=true to allow a real-asset network (default is Nile).`);
 return{name:isNile?'NILE':'CUSTOM',host,genesis,chainId,mainnet:!isNile,faucet:isNile?NILE.faucet:(vars[FAUCET_KEY]??'')};
}
// Only <root>/.env is read, so a leftover shell variable cannot repoint the lab at another chain.
export function loadNetwork(root:string):Network{
 const file=path.join(root,'.env');
 return parseNetwork(fs.existsSync(file)?parseEnv(fs.readFileSync(file,'utf8')):{});
}
