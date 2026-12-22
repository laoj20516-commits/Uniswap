import{createInterface}from'node:readline/promises';import{runManualRestore}from'../src/nile-acceptance.js';
if(!process.argv.includes('--confirm-nile-manual-restore'))throw Error('Pass --confirm-nile-manual-restore: this spends Nile test TRX to restore the disposable account');
const relay=process.argv.includes('--relay-confirm');
if(relay)console.warn('--relay-confirm: the relay service will auto-generate CONFIRM <restore txID>; no human will confirm. Evidence records it as machine-generated.');
// Without relay, the CONFIRM <restore txID> answer must be typed by a person in a real terminal.
if(!relay&&!process.stdin.isTTY)throw Error('stdin is not an interactive terminal; manual restore needs a typed CONFIRM <restore txID> (or --relay-confirm)');
const askConfirmation=relay?undefined:async(prompt:string)=>{const rl=createInterface({input:process.stdin,output:process.stdout});try{return await rl.question(prompt);}finally{rl.close();}};
await runManualRestore({askConfirmation,relay});
