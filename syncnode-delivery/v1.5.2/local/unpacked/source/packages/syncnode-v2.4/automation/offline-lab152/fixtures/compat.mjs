import {catalog,fixture,diagnose} from './core.mjs';
export function matrix(now=1000){return catalog.flatMap(wallet=>['Mainnet','Nile'].flatMap(network=>['approved','unsupported_network','rejected','pending'].map(response=>({wallet:wallet.name,network,response,...diagnose(fixture(network,response,now),now),live:'NOT_VERIFIED'}))));}
export function summary(rows=matrix()){return {total:rows.length,connected:rows.filter(r=>r.status==='SIMULATED_CONNECTED').length,rejected:rows.filter(r=>r.status==='REJECT').length,waiting:rows.filter(r=>r.status==='WAITING').length,liveVerified:0};}
