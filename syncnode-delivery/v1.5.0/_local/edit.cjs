const fs=require('fs'),w=__dirname,h=require('./original.json'),rev='r548-v1.5.0';
function edit(f,fn){
 let s=fs.readFileSync(f,'utf8');
 if(!fs.readFileSync(w+'/before/'+f).equals(Buffer.from(s)))throw Error(f);
 let out=fn(s.replaceAll('\r\n','\n'));
 fs.writeFileSync(f,s.includes('\r\n')?out.replaceAll('\n','\r\n'):out)
}
for(let f of Object.keys(h).filter(f=>f.endsWith('main.jsx')))edit(f,s=>s
.replace('function Account',`class WalletBoundary extends React.Component {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main role="alert">钱包界面加载失败。请检查钱包扩展后重试。
      <button onClick={() => this.setState({failed: false})}>重新加载钱包</button>
    </main>;
  }
}

function Account`)
.replace('void inspect();',"void inspect().catch(() => publish({state: 'inspection-error'}));")
.replace("const descriptions = {","const descriptions = {'inspection-error': '账户核对失败，请重新核对。', ")
.replace('snapshot?.adapter === adapter','snapshot && adapter && snapshot.adapter === adapter')
.replace("const handleError = error => { const label = connectionMessage(error); setProblem(label); record(label); };",`const handleError = React.useCallback(error => {
    const label = connectionMessage(error);
    setProblem(label);
    record(label);
  }, [record]);`)
.replace('root.render(<App projectId={projectId}/>);','root.render(<WalletBoundary><App projectId={projectId}/></WalletBoundary>);'))
edit('server/pwa-static.mjs',s=>s.replace('  if (useVite) {',`  app.get('/pwa/release.json', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ revision: 'r548-v1.5.0' });
  });
  // Serve the executor and its module graph from one tree even with a stale Vite build.
  const source = express.static(classic, { ...opts, cacheControl: false,
    setHeaders: res => res.set('Cache-Control', 'no-store') });
  app.use('/pwa', (req, res, next) => {
    if (/^\\/(?:$|index\\.html$|tronlink-migration-ready\\.html$|[^/]+\\.js$)/.test(req.path)) {
      return source(req, res, next);
    }
    next();
  });
  if (useVite) {`))
for(let f of Object.keys(h).filter(f=>f.startsWith('web/')))edit(f,s=>{
 s=s.replaceAll('r559.1-p01-r05-inv-override',rev).replaceAll('vue-shell-a2',rev)
 if(f.endsWith('device-binding-ui.js'))return s.replace('vaultOk: match && integrity','vaultOk: configured && match && integrity')
 if(f.endsWith('service-worker.js'))return s.replace('v58-', 'v59-')
 .replace(/r548-executor-(boot|page).js\?rev=[^']+/g,'r548-executor-$1.js?rev='+rev)
 .replace(/r548-(task-runner|diagnostics).js\?rev=[^']+/g,'r548-$1.js?rev=r556-disclosure-clarify')
 .replace('key !== CACHE',"key.startsWith('syncnode-device-pwa-') && key !== CACHE")
 .split('  event.respondWith')[0]+`  if (url.origin !== self.location.origin || !FILES.includes(url.pathname + url.search)) return;
  event.respondWith(fetch(event.request, {cache: 'no-store'}).catch(async () => {
    const fallback = await (await caches.open(CACHE)).match(event.request);
    return fallback || Response.error();
  }));
});
`
 if(f.endsWith('ready.html'))return s.replace('<button class="primary" id="btn-run"',`<section aria-label="当前请求">
    <p id="approval-live" role="status">历史记录不代表当前批准，请重新连接核验。</p>
    <details><summary>G3 / G4 / G5 当前状态</summary><p id="combined-state"></p></details>
    <button hidden id="reload-version" type="button" onclick="location.reload()">刷新版本</button>
  </section>
  <button class="primary" id="btn-run"`)
 if(f.endsWith('executor-boot.js'))return s.replace('var REV =', 'var REV = global.__executorBootRev =');
 if(!f.endsWith('executor-page.js'))return s
 return s.replace('window.__r548ModuleReady = true;',`import { approvalJournal, pendingValid } from './interaction.js?rev=r548-v1.5.0';
window.__r548ModuleReady = true;`)
 .replace('const fetchApi = createBrowserFetchApi(\'\');',`const journal = approvalJournal(message => paint('approval-live', message, 'muted'));
let auxiliaryBusy = false;
let expiryTimer;
function setPending(request) {
  clearTimeout(expiryTimer);
  pendingBinding = request;
  if (!request) {
    $('g3-commit-bind').disabled = true;
    return;
  }
  journal.note('HOLDER_APPROVAL_WAIT');
  if (pendingValid(request)) {
    expiryTimer = setTimeout(() => {
      if (pendingBinding !== request) return;
      setPending(null);
      journal.note('CLIENT_WAIT_ELAPSED');
      paint('g3-msg', '本地等待已结束，请刷新服务端状态。', 'muted');
    }, Number(request.expiresAt) - Date.now());
  }
}
function exclusive(id, action) {
  $(id)?.addEventListener('click', async () => {
    if (busy || auxiliaryBusy) return;
    auxiliaryBusy = true;
    try { await action(); }
    catch { journal.note('UNKNOWN'); }
    finally { auxiliaryBusy = false; }
  });
}
const fetchApi = createBrowserFetchApi('');
const releaseCheck = fetch('/pwa/release.json', {cache: 'no-store', signal: AbortSignal.timeout(8000)})
  .then(res => res.ok ? res.json() : null)
  .then(data => data?.revision === PWA_REV && window.__executorBootRev === PWA_REV)
  .catch(() => false);
void releaseCheck.then(ok => {
  if (!ok) {
    $('btn-run').disabled = true;
    $('reload-version').hidden = false;
    paint('approval-live', '版本冲突或无法核验，请联网刷新。', 'bad');
  }
});
const overview = $('combined-state');
const stages = ['g3-binding-status', 'g4-summary', 'g5-summary'].map($);
if (overview && stages.every(Boolean)) {
  const update = () => {
    overview.textContent = stages.map((el, i) => 'G' + (3+i) + ' · ' + (el.hidden ? '待核验' : el.textContent)).join(' / ');
  };
  const observer = new MutationObserver(update);
  stages.forEach(el => observer.observe(el, {attributes:true, childList:true, subtree:true}));
  update();
}`)
 .replace(/\$\('(g[345]-[^']+)'\)\?\.addEventListener\('click', async/g,"exclusive('$1', async")
 .replace('if (busy) return;',`if (!await releaseCheck || busy || auxiliaryBusy) return;
  if (pendingValid(pendingBinding)) return journal.note('HOLDER_APPROVAL_WAIT');
  setPending(null);
  journal.note('START');`)
 .replace("exclusive('g3-start-bind', async () => {", "$&\n  if (pendingValid(pendingBinding)) return journal.note('HOLDER_APPROVAL_WAIT');")
 .replace('    pendingBinding = {','    setPending({').replace('planHash: started.planHash,\n    };','planHash: started.planHash,\n    });')
 .replaceAll('  pendingBinding = null;', '  setPending(null);')
 .replace('const fail = describeAutoBindFailure(e);',`const fail = describeAutoBindFailure(e);
          if (e.serverRequestStillValid && e.started) setPending(e.started);
          journal.note(fail.code);`)
 .replace('const c = classifyProviderError(e);','journal.note(e.code);\n    const c = classifyProviderError(e);')
 .replace('const summary = summarizeDeviceBindingStatus(handoff, {\n      address: lastOwnerSession.address,','journal.note(handoff.turn);\n    $&')
 .replace("paint('status', `连接状态已改变",`flowGen++;
          lastOwnerSession = null;
          setPending(null);
          clearCandidateDeviceId();
          // Drop the entire previous account view and prevent launch replay.
          document.body.replaceChildren(document.createTextNode('账户或网络已变化，正在重新核验…'));
          location.replace(location.pathname + '?autorun=0');
          paint('status', \`连接状态已改变`)
})


