import http from 'node:http';
import {createIntegration} from './integration.mjs';
import {readFile} from 'node:fs/promises';
import {wallets,scenarios} from './core.mjs';
const files={'/':'index.html','/index.html':'index.html','/app.mjs':'app.mjs','/core.mjs':'core.mjs','/style.css':'style.css'};
export function createServer(integration = createIntegration()){const server=http.createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
 const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'self'",'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'};
 const send=(status,type,body)=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(body)};
 if(req.method!=='GET'){res.setHeader('Allow','GET');return send(405,'text/plain','Method not allowed');}
 if(req.url==='/api/v1/capabilities')return send(200,'application/json',JSON.stringify({version:4,mode:'SIMULATION_ONLY',wallets,scenarios,liveSdk:false,realLaunch:false,productionReady:false}));
 const route = req.url.match(/^\/api\/v1\/integration\/(directory|syncnode|session)$/)?.[1];
 if(route){
  const read = integration[route];
  const result = await read();
  return send(result.data===null?503:200,'application/json',JSON.stringify(result));
 }
 if(req.url==='/health')return send(200,'application/json','{"status":"ok","mode":"SIMULATION_ONLY"}');
 if(!Object.hasOwn(files,req.url))return send(404,'text/plain','Not found');
 const f=files[req.url];try{send(200,f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css':'text/javascript',await readFile(new URL(f,import.meta.url)));}catch{send(500,'text/plain','Unavailable');}
});server.keepAliveTimeout=2000;return server;}
