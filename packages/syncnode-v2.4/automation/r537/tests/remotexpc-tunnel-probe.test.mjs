import test from 'node:test';
import assert from 'node:assert/strict';
import {probeRemoteXpcTunnel} from '../remotexpc-tunnel-probe.mjs';

test('probe fails without udid',async()=>{
 const out=await probeRemoteXpcTunnel({udid:''});
 assert.equal(out.ok,false);
 assert.equal(out.code,'UDID_REQUIRED');
});

test('probe reports registry unreachable',async()=>{
 const out=await probeRemoteXpcTunnel({
  udid:'ABC',
  registryPort:43000,
  fetchImpl:async()=>{throw Error('ECONNREFUSED');},
 });
 assert.equal(out.ready,false);
 assert.equal(out.code,'TUNNEL_REGISTRY_UNREACHABLE');
});

test('probe ready when UDID tunnel present',async()=>{
 const out=await probeRemoteXpcTunnel({
  udid:'UDID-1',
  fetchImpl:async(url)=>{
   if(String(url).endsWith('/tunnels')){
    return {ok:true,json:async()=>[{udid:'UDID-1'}]};
   }
   return {ok:true,json:async()=>({udid:'UDID-1',address:'fd00::1',rsdPort:12345})};
  },
 });
 assert.equal(out.ready,true);
 assert.equal(out.device.hasRsdPort,true);
});
