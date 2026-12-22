import http from 'node:http';
// Each call owns a new loopback connection. No idle pool survives synchronous ACL/file operations.
export function freshLocalRequest(input, options = {}) {
 const url = new URL(input);
 if (url.protocol !== 'http:' || url.hostname !== 'localhost' || !url.port || url.username || url.password) return Promise.reject(Error('仅允许 localhost 管理请求'));
 return new Promise((resolve, reject) => {
  const req = http.request({hostname:'127.0.0.1',port:url.port,path:url.pathname+url.search,
   method:options.method ?? 'GET',agent:false,signal:options.signal,
   headers:{...options.headers,host:url.host,connection:'close'}}, res => {
    if (res.statusCode >= 300 && res.statusCode < 400) {res.resume();reject(Error('管理端拒绝重定向'));return;}
    const chunks=[];let size=0;
    res.on('data', chunk => {size+=chunk.length;if(size>1024*1024){res.destroy(Error('管理响应超出上限'));return;}chunks.push(chunk);});
    res.on('error',reject);
    res.on('aborted',()=>reject(Error('管理响应未完整接收')));
    res.on('end',()=>{const text=Buffer.concat(chunks).toString('utf8');resolve({
     ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,
     headers:{getSetCookie:()=>res.headers['set-cookie']??[],get:name=>{const value=res.headers[name.toLowerCase()];return Array.isArray(value)?value.join(', '):value??null;}},
     json:async()=>JSON.parse(text),
    });});
   });
  req.on('error',reject);
  req.end(options.body);
 });
}
// A delegated local management client; never reads Chrome's cookie store or wallet keys.
export function createControlClient({origin,instance,cookieName,fetchImpl=freshLocalRequest}){
 if(!/^http:\/\/localhost:[1-9][0-9]{0,4}$/.test(origin)||!instance||cookieName!==`lw_session_${instance}`)throw Error('管理端必须绑定指定实例的 localhost 服务');
 let session=null;
 const bind=s=>{if(!s||s.instance!==instance||s.origin!==origin||s.cookieName!==cookieName||typeof s.token!=='string'||!/^[A-Za-z0-9_-]+$/.test(s.token)||typeof s.csrfToken!=='string')throw Error('管理会话与实例不匹配');session=s;};
 async function request(route,body,{authenticated=true}={}){
  if(authenticated&&!session)throw Error('请先连接浏览器授权会话或完成原凭据解锁');
  const response=await fetchImpl(origin+route,{method:body===undefined?'GET':'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(110000),headers:{connection:'close',...(body===undefined?{}:{'content-type':'application/json',origin}),...(authenticated?{cookie:`${cookieName}=${session.token}`,'x-csrf-token':session.csrfToken}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const out=await response.json();if(!response.ok)throw Error(out.error??'本机管理请求失败');
  return {out,response};
 }
 async function inspect(){const {out}=await request('/auth/session',undefined,{authenticated:!!session});if(out.instance!==instance||out.network!=='Nile')throw Error('目标服务不是指定 Nile 实例');return out;}
 async function login(route,body){
  const current=await inspect();const {out,response}=await request(route,body,{authenticated:false});
  const values=response.headers.getSetCookie?.()??[response.headers.get('set-cookie')??''];
  const cookie=values.map(v=>v.split(';')[0]).find(v=>v.startsWith(cookieName+'='));
  if(!cookie||!out.csrfToken)throw Error('服务未签发管理会话；钱包可能已在其他窗口解锁，请从该窗口授权连接');
  const next={instance,origin,cookieName,owner:current.owner,token:cookie.slice(cookieName.length+1),csrfToken:out.csrfToken};bind(next);return next;
 }
 return {bind,inspect,connect:code=>login('/local-wallet/control/connect',{code}),unlock:()=>login('/local-wallet/original-passkey/unlock',{}),
  async call(route,body){const current=await inspect();if(!current.authenticated)throw Error('管理会话已失效，请重新连接或授权解锁');if(current.owner!==session.owner)throw Error('服务 A 已变化，拒绝使用旧管理会话');return (await request(route,body)).out;},
 };
}
