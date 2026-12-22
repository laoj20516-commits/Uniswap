import {object,ensure,hex,NILE,type Transaction} from './core';
interface WalletWeb {ready?:boolean;defaultAddress:{hex?:string|false;base58?:string|false};trx:{getBlockByNumber(n:number):Promise<unknown>;sign(tx:Transaction):Promise<unknown>}}
export interface Provider {request(args:{method:string}):Promise<unknown>;tronWeb:WalletWeb|false;on?(name:string,fn:()=>void):void;removeListener?(name:string,fn:()=>void):void}
function isProvider(value:unknown):value is Provider{if(!value||typeof value!=='object')return false;const p=object(value);return typeof p.request==='function'&&'tronWeb' in p;}
function provider(value:unknown):Provider|null{return isProvider(value)?value:null;}
export async function discover():Promise<Provider>{
 let found:Provider|null=null;const receive=(event:Event)=>{try{if(event instanceof CustomEvent){const d=object(event.detail);const info=object(d.info);if(info.name==='TronLink')found=provider(d.provider);}}catch{/* Ignore malformed announcements. */}};
 window.addEventListener('TIP6963:announceProvider',receive);window.dispatchEvent(new Event('TIP6963:requestProvider'));await new Promise(resolve=>setTimeout(resolve,400));window.removeEventListener('TIP6963:announceProvider',receive);
 if(!found){const w=window as Window & {tron?:unknown;tronLink?:unknown};found=provider(w.tron)??provider(w.tronLink);}
 ensure(found,'未检测到 TronLink，请使用安装扩展的浏览器');return found;
}
export async function context(p:Provider,genesis=NILE.genesis){ensure(p.tronWeb,'钱包尚未就绪');const web=p.tronWeb;const account=hex(web.defaultAddress.hex??web.defaultAddress.base58);const block=object(await web.trx.getBlockByNumber(0));ensure(String(block.blockID).toLowerCase()===genesis,'钱包与服务端配置的网络不一致');return{account,genesis};}
// TronLink can resolve eth_requestAccounts before window.tron.tronWeb is injected and bound to the account.
export async function waitReady(p:Provider,timeout=5000){const end=Date.now()+timeout;for(;;){const web=p.tronWeb;if(web&&web.ready!==false&&(web.defaultAddress.hex||web.defaultAddress.base58))return;ensure(Date.now()<end,'TronLink 授权后仍未就绪，请解锁钱包、切换到 Nile 后重试');await new Promise(resolve=>setTimeout(resolve,100));}}
export async function connect(p:Provider,genesis=NILE.genesis){const accounts=await p.request({method:'eth_requestAccounts'});await waitReady(p);const ctx=await context(p,genesis);if(Array.isArray(accounts)&&accounts.length)ensure(hex(accounts[0])===ctx.account,'连接结果与钱包账户不一致');return ctx;}
export function subscribe(p:Provider,invalidate:()=>void){const events=['accountsChanged','chainChanged','connect','disconnect'];for(const name of events)p.on?.(name,invalidate);let done=false;return()=>{if(done)return;done=true;for(const name of events)p.removeListener?.(name,invalidate);};}
export async function signReviewed(p:Provider,tx:Transaction,account:string,genesis=NILE.genesis){const before=await context(p,genesis);ensure(before.account===account,'签名前账户已切换');ensure(p.tronWeb,'钱包未就绪');const signed=await p.tronWeb.trx.sign(tx);const after=await context(p,genesis);ensure(after.account===account,'签名期间账户发生变化');return signed;}
