import {simulate, classifyPlatform} from './core.mjs';
const $=id=>document.getElementById(id);
$('browser-platform').textContent = '浏览器报告的平台 · ' + classifyPlatform({
  userAgent: navigator.userAgent, platform: navigator.userAgentData?.platform || navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
});
$('run').addEventListener('click',()=>{try{$('out').textContent=JSON.stringify(simulate($('scenario').value,$('wallet').value,$('network').value),null,2);}catch{$('out').textContent='输入无效，已停止。';}});

$('integration-refresh').addEventListener('click', async () => {
  const button = $('integration-refresh');
  const status = $('integration-status');
  button.disabled = true;
  status.textContent = '正在读取线上资料…';
  try {
    const paths = ['directory', 'syncnode', 'session'];
    const [directory, syncnode, session] = await Promise.all(paths.map(async path => {
      try { return await (await fetch('/api/v1/integration/' + path)).json(); }
      catch { return {status: 'unavailable'}; }
    }));
    $('integration-wallets').replaceChildren(...(directory.data || []).map(wallet => {
      const item = document.createElement('li');
      item.textContent = wallet.name + ' · ' + wallet.chains.join('、') + ' · 兼容性待验收';
      return item;
    }));
    const label = {live: '在线', stale: '上次成功记录', expired: '缓存已过期', unavailable: '暂不可用'};
    const summary = syncnode.data
      ? ' · V2.4 入口可访问 · V2.5 ' + syncnode.data.workflowVersion +
        ' · 广播 ' + (syncnode.data.broadcastEnabled ? '开启' : '关闭') : '';
    const sessionLabel = session.data ? ' · ' + session.data.relay + ' / ' + session.data.workflow +
      ' · 同步 ' + (session.data.synchronized ? '是' : '否') : '';
    status.textContent = '会话 ' + label[session.status] + sessionLabel + ' · WalletGuide ' + label[directory.status] + ' · SyncNode ' + label[syncnode.status] + summary;
  } finally {
    button.disabled = false;
  }
});
