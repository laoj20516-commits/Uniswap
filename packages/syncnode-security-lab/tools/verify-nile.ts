import{createInterface}from'node:readline/promises';import{runNileAcceptance}from'../src/nile-acceptance.js';
if(!process.argv.includes('--confirm-nile-permission-test'))throw Error('Pass --confirm-nile-permission-test: this spends Nile test TRX on the disposable account');
const confirmTransparentChange=process.argv.includes('--confirm-transparent-permission-change');
const relay=process.argv.includes('--relay-confirm');
if(relay)console.warn('--relay-confirm: the relay service will auto-generate CONFIRM <txID>; no human will confirm. Evidence records it as machine-generated.');
// Without relay, the CONFIRM <txID> answer must be typed by a person in a real terminal.
const askConfirmation=!relay&&confirmTransparentChange&&process.stdin.isTTY?async(prompt:string)=>{const rl=createInterface({input:process.stdin,output:process.stdout});try{return await rl.question(prompt);}finally{rl.close();}}:undefined;
if(confirmTransparentChange&&!relay&&!askConfirmation)console.warn('stdin is not an interactive terminal and --relay-confirm not set; the transparent change will be skipped (BLOCK_ONLY)');
await runNileAcceptance({confirmPermission:true,confirmTransparentChange,askConfirmation,relay,skipUsdt:process.argv.includes('--skip-usdt'),disguisedOnly:process.argv.includes('--disguised-only'),previousRunResolved:(i=>i>=0?process.argv[i+1]:undefined)(process.argv.indexOf('--previous-run-resolved'))});
