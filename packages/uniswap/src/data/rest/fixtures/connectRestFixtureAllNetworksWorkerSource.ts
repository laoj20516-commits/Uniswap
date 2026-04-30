/**
 * ES5-style script for `Blob` + `Worker` (no bundler entry). Parses wrapped `{ data }` off the main thread.
 * @internal
 */
export const CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER_SOURCE = [
  'self.addEventListener("message",function(e){',
  'var url=e.data;',
  'fetch(url).then(function(res){',
  'if(!res.ok){self.postMessage({ok:0,status:res.status});return Promise.reject({__handled:1});}',
  'return res.text();',
  '}).then(function(text){',
  'var parsed=JSON.parse(text);',
  'if(parsed==null||typeof parsed!=="object"||!("data" in parsed)){self.postMessage({ok:0,error:"missing_data"});return;}',
  'try{self.postMessage({ok:1,data:parsed.data});}catch(postErr){self.postMessage({ok:0,error:"postmessage:"+String(postErr&&postErr.message?postErr.message:postErr)});}',
  '}).catch(function(err){',
  'if(err&&err.__handled)return;',
  'self.postMessage({ok:0,error:String(err&&err.message?err.message:err)});',
  '});',
  '});',
].join('')
