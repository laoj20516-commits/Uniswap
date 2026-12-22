import fs from 'node:fs';
import {integrationPreflight} from '../server/integration-preflight.mjs';
// Only an explicitly selected, reviewed PUBLIC config is opened; no environment defaults.
let report;
try{
 const args=process.argv.slice(2);
 if(args.length!==0&&(args.length!==2||args[0]!=='--public-config'))throw Error();
 const config=args.length?JSON.parse(fs.readFileSync(args[1],'utf8').replace(/^\uFEFF/,'')):undefined;
 report=integrationPreflight({config});
}catch{report={scope:'STRUCTURAL_ONLY',structuralChecksPassed:false,ownerKeyVaultReady:false,productionReady:false,blockers:['PUBLIC_CONFIG_INVALID_OR_UNREADABLE']};}
console.log(JSON.stringify(report,null,2));
process.exitCode=report.structuralChecksPassed?0:2;
