import{it,expect,vi}from'vitest';import{context,signReviewed,subscribe,type Provider}from'../src/wallet';import{GENESIS}from'../src/core';import{OWNER,TO,transfer}from'./fixture';
function wallet(){const p:Provider={request:async()=>[OWNER],tronWeb:{defaultAddress:{hex:OWNER},trx:{getBlockByNumber:async()=>({blockID:GENESIS}),sign:vi.fn(async tx=>tx)}}};return p;}
it('wallet network must match the configured genesis, not a node host label',async()=>{const p=wallet();expect((await context(p)).account).toBe(OWNER);if(p.tronWeb)p.tronWeb.trx.getBlockByNumber=async()=>({blockID:'mainnet'});await expect(context(p)).rejects.toThrow(/网络不一致/);});
it('wallet context accepts a configured non-Nile genesis',async()=>{const other='ab'.repeat(32);const p=wallet();if(p.tronWeb)p.tronWeb.trx.getBlockByNumber=async()=>({blockID:other.toUpperCase()});expect((await context(p,other)).genesis).toBe(other);});
it('account switches before signing do not call wallet sign',async()=>{const p=wallet();await expect(signReviewed(p,transfer(),TO)).rejects.toThrow();if(p.tronWeb)expect(p.tronWeb.trx.sign).not.toHaveBeenCalled();});
it('account switches during signing invalidate returned signature; rejection requests only once',async()=>{const p=wallet();if(!p.tronWeb)throw Error('fixture');const web=p.tronWeb;web.trx.sign=vi.fn(async tx=>{web.defaultAddress.hex=TO;return tx;});await expect(signReviewed(p,transfer(),OWNER)).rejects.toThrow();expect(web.trx.sign).toHaveBeenCalledTimes(1);web.defaultAddress.hex=OWNER;web.trx.sign=vi.fn(async()=>{throw Error('rejected');});await expect(signReviewed(p,transfer(),OWNER)).rejects.toThrow(/rejected/);expect(web.trx.sign).toHaveBeenCalledTimes(1);});
it('subscriptions remove all listeners idempotently',()=>{const p=wallet();p.on=vi.fn();p.removeListener=vi.fn();const off=subscribe(p,()=>{});expect(p.on).toHaveBeenCalledTimes(4);off();off();expect(p.removeListener).toHaveBeenCalledTimes(4);});

it('should wait for tronWeb injected after authorization before reading the account',async()=>{
 const {connect}=await import('../src/wallet');const injected=wallet().tronWeb;const p:Provider={request:async()=>{setTimeout(()=>{p.tronWeb=injected;},200);return[OWNER];},tronWeb:false};
 expect((await connect(p)).account).toBe(OWNER);
});
it('should fail with a clear error when tronWeb never becomes ready',async()=>{
 const {waitReady}=await import('../src/wallet');const p=wallet();if(!p.tronWeb)throw Error('fixture');p.tronWeb.ready=false;
 await expect(waitReady(p,150)).rejects.toThrow(/未就绪/);await expect(waitReady({...p,tronWeb:false},150)).rejects.toThrow(/未就绪/);
});

it('TIP-6963 discovery accepts a declared provider and ignores malformed announcements',async()=>{
 const {discover}=await import('../src/wallet');const p=wallet(),events=new EventTarget();
 const testWindow={addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:(event:Event)=>{const result=events.dispatchEvent(event);if(event.type==='TIP6963:requestProvider'){events.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{info:null}}));events.dispatchEvent(new CustomEvent('TIP6963:announceProvider',{detail:{info:{name:'TronLink'},provider:p}}));}return result;}};
 vi.stubGlobal('window',testWindow);try{expect(await discover()).toBe(p);}finally{vi.unstubAllGlobals();}
});
