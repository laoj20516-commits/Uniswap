import express from 'express';
import helmet from 'helmet';
import {timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {onlyKeys} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

// Phone compatibility probe for the Owner KeyVault origin. Loopback HTTP behind a TLS front (tailscale serve or funnel), so
// only the public Host and Origin are accepted. Under funnel the page is public: the API needs the per-start access token
// (carried in the link fragment, never in a request line), and each run saves at most one report.
// It never touches the Owner KeyVault, P or the V2.5 workflow ledger.
export function createProbeApp({probe,origin,accessToken,saveEvidence=null,maxSaved=40,now=Date.now}){
 const fixed=new URL(origin);if(fixed.protocol!=='https:'||fixed.origin!==origin)throw Error('An exact HTTPS origin is required');
 if(typeof accessToken!=='string'||!/^[A-Za-z0-9_-]{32,}$/.test(accessToken))throw Error('A random access token of at least 32 base64url characters is required');
 const expected=Buffer.from(accessToken),saved=new Set();
 const tokenOk=value=>{const got=Buffer.from(typeof value==='string'?value:'');return got.length===expected.length&&timingSafeEqual(got,expected);};
 const app=express();app.disable('x-powered-by');let window={count:0,until:0};
 app.use(helmet({contentSecurityPolicy:{directives:{connectSrc:["'self'"]}}}));
 app.use((req,res,next)=>req.get('host')===fixed.host?next():res.status(421).json({error:'Wrong host'}));
 app.use(express.json({limit:'32kb'}));
 app.use('/probe/api',(req,res,next)=>{
  res.set('cache-control','no-store');
  if(req.method!=='GET'&&req.get('origin')!==origin)return res.status(403).json({error:'Origin not allowed'});
  if(window.until<=now())window={count:0,until:now()+60000};
  if(++window.count>300)return res.status(429).json({error:'Request rate exceeded'});
  if(!tokenOk(req.get('x-probe-token')))return res.status(401).json({error:'Probe access token required; open the full link that was given to you'});
  next();
 });
 app.post('/probe/api/start',async(req,res)=>{onlyKeys(req.body,['environment']);res.json(await probe.start(req.body.environment));});
 app.post('/probe/api/:id/register',async(req,res)=>{onlyKeys(req.body,['response','prfAtCreate']);res.json(await probe.register(req.params.id,req.body));});
 app.post('/probe/api/:id/ceremony',async(req,res)=>{onlyKeys(req.body,['stage','name']);res.json(await probe.ceremony(req.params.id,req.body));});
 app.post('/probe/api/:id/assert',async(req,res)=>{onlyKeys(req.body,['response','prf']);res.json(await probe.assert(req.params.id,req.body));});
 app.post('/probe/api/:id/wallet',async(req,res)=>{onlyKeys(req.body,['signature']);res.json(await probe.wallet(req.params.id,req.body));});
 app.post('/probe/api/:id/finish',(req,res)=>{
  onlyKeys(req.body,[]);const report=probe.report(req.params.id);
  if(saved.has(report.runId))throw Object.assign(Error('This run already saved its report; start a new run to test again'),{code:'PROBE_ALREADY_SAVED'});
  if(saveEvidence&&saved.size>=maxSaved)throw Object.assign(Error('Report limit for this probe session reached; restart the probe'),{code:'PROBE_SAVE_LIMIT'});
  const file=saveEvidence?saveEvidence(report):null;if(file)saved.add(report.runId);
  res.json({report,saved:file?{fileName:file}:null});
 });
 app.use('/probe',express.static(fileURLToPath(new URL('../web/probe/',import.meta.url)),{index:'index.html',dotfiles:'deny'}));
 app.get('/',(_req,res)=>res.redirect('/probe/'));
 app.get('/favicon.ico',(_req,res)=>res.status(204).end());
 app.use((err,_req,res,_next)=>res.status(err.status===413?413:400).json({error:'Probe request rejected',code:typeof err.code==='string'?err.code:undefined,detail:err.status?undefined:String(err.message).slice(0,200)}));
 return app;
}
