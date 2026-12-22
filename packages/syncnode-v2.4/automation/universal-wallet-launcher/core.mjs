export const wallets=Object.freeze(['TronLink','imToken','TokenPocket','Trust Wallet','IronWallet','Trezor Suite']);
export const scenarios=Object.freeze(['opened','missing','cancelled','timeout','unsupported','blocked']);
export function simulate(scenario,wallet='TronLink',network='Nile') {
 if (!scenarios.includes(scenario)) throw new Error('Invalid scenario');
 if (!wallets.includes(wallet)) throw new Error('Invalid wallet');
 if (!['Nile','Mainnet'].includes(network)) throw new Error('Invalid network');
 return Object.freeze({mode:'SIMULATION_ONLY',wallet,network,launch:scenario,compatibility:'UNVERIFIED',connection:'NOT_TESTED',authorization:'NOT_TESTED',realWalletOpened:false});
}
export function validateEvidence(r){
 if(!r || typeof r!=='object') return false;
 try {const expected=simulate(r.launch,r.wallet,r.network);return Object.keys(r).length===Object.keys(expected).length && Object.entries(expected).every(([k,v])=>Object.hasOwn(r,k)&&r[k]===v);} catch{return false;}
}

export function classifyPlatform({userAgent = '', platform = '', maxTouchPoints = 0} = {}) {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'iOS';
  if (/Android/i.test(userAgent) || platform === 'Android') return 'Android';
  if (/Windows/i.test(userAgent) || /^(Windows|Win32|Win64)$/.test(platform)) return 'Windows';
  return 'Unknown';
}
