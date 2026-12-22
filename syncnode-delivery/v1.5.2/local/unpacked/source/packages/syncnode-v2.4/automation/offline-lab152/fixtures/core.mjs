export const networks = Object.freeze({Mainnet:'tron:0x2b6653dc',Nile:'tron:0xcd8690dc'});
export const catalog = Object.freeze([
 ['TronLink','官方适配器；浏览器及钱包内置浏览器'],['imToken','官方声明支持 TRON WalletConnect；当前 iOS 扫码兼容性未验证'],['TokenPocket','官方适配器'],['OKX Wallet','官方适配器'],['Bitget Wallet','官方适配器'],['Bybit Wallet','官方适配器'],['Trust Wallet','上游发布记录：注入式提供者'],['GateWallet','官方适配器'],['OneKey','上游发布记录'],['FoxWallet','上游发布记录'],['Binance Wallet','上游发布记录'],['Backpack','上游发布记录'],['Guarda','上游发布记录'],['TomoWallet','上游发布记录'],['MetaMask TRON','上游发布记录']
].map(([name,evidence])=>Object.freeze({name,evidence,qr:'NOT_VERIFIED',source:'TRON docs / adapter releases'})));
export function diagnose(f, now=Date.now()/1000){
 if (!f || f.synthetic!==true) return {status:'REJECT',reason:'SYNTHETIC_ONLY'};
 if (!Object.values(networks).includes(f.network)) return {status:'REJECT',reason:'UNKNOWN_NETWORK'};
 if(f.response==='unsupported_network') return {status:'REJECT',reason:'WALLET_NETWORK_UNSUPPORTED'};
 if(f.response==='rejected') return {status:'REJECT',reason:'USER_REJECTED'};
 if(f.response!=='approved') return {status:'WAITING',reason:'NO_APPROVAL'};
 if(!Number.isFinite(f.expiry)||f.expiry<=now) return {status:'REJECT',reason:'EXPIRED'};
 if(f.approvedNetwork!==f.network) return {status:'REJECT',reason:'NETWORK_MISMATCH'};
 if(!Array.isArray(f.methods)||!f.methods.every(x=>typeof x==='string')||!Array.isArray(f.events)||!f.events.every(x=>typeof x==='string')) return {status:'REJECT',reason:'INVALID_METADATA'};
 return {status:'SIMULATED_CONNECTED',reason:'FIXTURE_ONLY',methods:[...new Set(f.methods)],events:[...new Set(f.events)],broadcast:false,signing:false};
}
export function fixture(network='Mainnet',response='approved',now=Date.now()/1000){return {synthetic:true,network:networks[network],approvedNetwork:networks[network],response,expiry:now+300,methods:['tron_signMessage','tron_signTransaction'],events:[]};}
