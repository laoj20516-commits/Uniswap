// S06-03 diagnosis only: saturate every core so a single test sees full-suite-like contention.
// Usage: node work/s06/cpu-load.mjs <seconds>
import os from 'node:os';import {Worker} from 'node:worker_threads';
const seconds=Number(process.argv[2]??120),until=Date.now()+seconds*1000;
const workers=Array.from({length:os.cpus().length},()=>new Worker(`const until=${until};while(Date.now()<until){Math.sqrt(Math.random());}`,{eval:true}));
await Promise.all(workers.map(w=>new Promise(r=>w.on('exit',r))));
