import { createWorkflow } from './workflow.mjs';
import { MockIctrlAdapter } from './adapters.mjs';
const w=createWorkflow({adapter:new MockIctrlAdapter()});
const result=await w.start({owner:'TEST_OWNER',deviceId:'iphone-test',nonce:'smoke-1',approved:true,expiresAt:Date.now()+60000});
console.log(JSON.stringify(result,null,2));
if(result.state!=='AWAITING_HOLDER_OFFICIAL_CONFIRMATION')process.exitCode=1;
