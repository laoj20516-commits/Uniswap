import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{it,expect}from'vitest';
import{parseNetwork,loadNetwork}from'../src/network';import{NILE}from'../src/core';
const MAINNET_HOST='https://api.trongrid.io',MAINNET_GENESIS='00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc';
const withEnv=(text:string)=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'net-lab-'));fs.writeFileSync(path.join(root,'.env'),text);return root;};

it('should default to the Nile testnet when no network keys are set',()=>{
 expect(parseNetwork({})).toEqual(NILE);
 expect(loadNetwork(fs.mkdtempSync(path.join(os.tmpdir(),'net-lab-')))).toEqual(NILE);
});
it('should keep the Nile network without the mainnet opt-in',()=>{
 expect(parseNetwork({TRON_HOST:NILE.host,TRON_GENESIS:NILE.genesis.toUpperCase()}).name).toBe('NILE');
});
it('should refuse a non-Nile host or genesis unless mainnet is explicitly allowed',()=>{
 expect(()=>parseNetwork({TRON_HOST:MAINNET_HOST,TRON_GENESIS:MAINNET_GENESIS})).toThrow('TRON_ALLOW_MAINNET=true');
 expect(()=>parseNetwork({TRON_HOST:MAINNET_HOST,TRON_GENESIS:MAINNET_GENESIS,TRON_ALLOW_MAINNET:'false'})).toThrow('TRON_ALLOW_MAINNET=true');
});
it('should mark a real-asset network as mainnet once opted in',()=>{
 const net=parseNetwork({TRON_HOST:MAINNET_HOST,TRON_GENESIS:MAINNET_GENESIS,TRON_CHAIN_ID:'0x2b6653dc',TRON_FAUCET:'',TRON_ALLOW_MAINNET:'true'});
 expect(net).toMatchObject({name:'CUSTOM',host:MAINNET_HOST,genesis:MAINNET_GENESIS,mainnet:true,faucet:''});
});
it('should reject malformed host, genesis, chain id or opt-in values',()=>{
 expect(()=>parseNetwork({TRON_HOST:'http://api.trongrid.io',TRON_ALLOW_MAINNET:'true'})).toThrow('TRON_HOST');
 expect(()=>parseNetwork({TRON_GENESIS:'zz',TRON_ALLOW_MAINNET:'true'})).toThrow('TRON_GENESIS');
 expect(()=>parseNetwork({TRON_HOST:MAINNET_HOST,TRON_GENESIS:MAINNET_GENESIS,TRON_CHAIN_ID:'123',TRON_ALLOW_MAINNET:'true'})).toThrow('TRON_CHAIN_ID');
 expect(()=>parseNetwork({TRON_ALLOW_MAINNET:'yes'})).toThrow('TRON_ALLOW_MAINNET in .env must be true or false');
});
it('should read the network only from the .env file',()=>{
 expect(loadNetwork(withEnv('TRON_HOST=https://api.trongrid.io\nTRON_GENESIS='+MAINNET_GENESIS+'\nTRON_ALLOW_MAINNET=true\n')).mainnet).toBe(true);
});
