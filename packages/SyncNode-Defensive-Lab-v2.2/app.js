const headers = {'X-Lab-Token': document.querySelector('meta[name=lab-token]').content};
const byId = id => document.getElementById(id);
let status;
let busy = false;
// Routes stay absolute; requests resolve against the page so the dashboard also works under a mount path.
const relative = path => path.replace(/^\//, '');

async function request(path, method = 'GET') {
  const response = await fetch(relative(path), {method, headers, cache: 'no-store'});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '请求失败');
  return result;
}

function save(data, filename) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveJson(data, name) {
  save(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}), name);
}

function displayRows(target, items) {
  byId(target).replaceChildren(...items.map(values => {
    const row = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value ?? '';
      row.append(cell);
    }
    return row;
  }));
}

function renderRbp() {
  const {active, last, approval, policy, events} = status;
  byId('rbp-status').textContent = active ? '运行中 · ' + active.selection
    : last ? '最近结果 · ' + last.status + ' · ' + last.run_id : '尚未运行';
  byId('approval').textContent = approval
    ? '已批准 ' + approval.selection + ' · 策略 v' + approval.policy_version
    : '等待审批 · 策略 v' + policy.version;
  byId('run').disabled = busy || !!active || approval?.selection !== byId('experiment').value;
  byId('approve').disabled = busy || !!active;
  byId('change-policy').disabled = busy || !!active;
  const versions = byId('policy-version');
  const selected = versions.value;
  const prior = status.policy_versions.filter(version => version < policy.version);
  versions.replaceChildren(...prior.map(version => new Option('v' + version, version)));
  if (prior.includes(Number(selected))) versions.value = selected;
  versions.disabled = busy || !!active || !prior.length;
  byId('rollback-policy').disabled = versions.disabled;
  byId('evidence').disabled = busy || !last || !!last.reason;
  const module = byId('module').value;
  const rule = policy.rules[module];
  byId('policy-state').textContent = [rule.enabled ? '启用' : '停用', rule.severity,
    rule.threshold === undefined ? '' : '阈值 ' + rule.threshold + ' 秒'].filter(Boolean).join(' · ');
  for (const option of byId('setting').options) {
    option.disabled = ['3', '5'].includes(option.value) && module !== 'M01';
  }
  if (byId('setting').selectedOptions[0]?.disabled) byId('setting').value = 'default';
  byId('metrics').textContent = last?.counts
    ? Object.entries({...last.counts, REJECT: last.rejected}).map(([key, value]) => key + ' ' + value).join(' · ') : '等待结果';
  displayRows('v22-rows', events.filter(event => event.topic === 'detected').map(({data}) =>
    [data.case, data.module, data.sample === 'control' ? '对照' : '异常',
     data.decision, data.classification, data.observation_sequence]));
}

async function refreshRbp() {
  try {
    status = await request('/api/v22/status');
    renderRbp();
  } catch (error) {
    byId('rbp-status').textContent = '本地服务不可用';
  }
}

async function action(callback) {
  if (busy) return;
  busy = true;
  if (status) renderRbp();
  try {
    await callback();
    byId('rbp-message').textContent = '操作已受理';
  } catch (error) {
    byId('rbp-message').textContent = error.message;
  } finally {
    busy = false;
    await refreshRbp();
  }
}

async function refreshB01() {
  try {
    const [s, b, r, m] = await Promise.all(['/api/status', '/api/b01/status',
      '/api/lab/results', '/api/b01/monitors'].map(path => request(path)));
    byId('monitors').textContent = JSON.stringify(m, null, 2);
    const summary = b.last_run?.summary;
    byId('state').textContent = JSON.stringify({status: s.status, wallet: s.wallet,
      docker: s.result, b01: summary ? (summary.failed ? 'FAIL' : 'PASS') : 'NOT_RUN',
      physical_ios: 'NOT_TESTED'}, null, 2);
    displayRows('rows', (b.last_run?.records || r.records || []).map(row =>
      [row.module || row.rule, row.scenario, row.case, row.decision, row.status]));
  } catch (error) {
    byId('msg').textContent = error.message;
  }
}

for (let i = 1; i <= 10; i++) {
  const n = String(i).padStart(2, '0');
  byId('experiment').add(new Option('R' + n, 'R' + n));
  byId('module').add(new Option('M' + n, 'M' + n));
}
for (const id of ['experiment', 'module']) {
  byId(id).addEventListener('change', () => { if (status) renderRbp(); });
}
for (const id of ['approve', 'run']) {
  byId(id).addEventListener('click', () => action(() =>
    request('/api/v22/' + id + '/' + byId('experiment').value, 'POST')));
}
byId('change-policy').addEventListener('click', () => action(() =>
  request('/api/v22/policy/' + byId('module').value + '/' + byId('setting').value, 'POST')));
byId('rollback-policy').addEventListener('click', () => action(() =>
  request('/api/v22/policy/rollback/' + byId('policy-version').value, 'POST')));
byId('evidence').addEventListener('click', () => action(async () => {
  const run = status.last.run_id;
  saveJson(await request('/api/v22/evidence/' + run), run + '.json');
}));
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', async () => {
  try {
    await request(button.dataset.action, 'POST');
    if (button.dataset.action === '/api/b01/pdf') {
      const pdf = await fetch(relative('/api/download/pdf'), {headers});
      if (!pdf.ok) throw new Error('PDF 下载失败');
      save(await pdf.blob(), 'SyncNode-B01-v1.0.pdf');
    }
    byId('msg').textContent = '操作已受理';
    await refreshB01();
  } catch (error) {
    byId('msg').textContent = error.message;
  }
}));
byId('download').addEventListener('click', async () => {
  try {
    saveJson(await request('/api/report'), 'lab-report.json');
  } catch (error) {
    byId('msg').textContent = error.message;
  }
});
refreshRbp();
refreshB01();
setInterval(refreshRbp, 1000);
setInterval(refreshB01, 3000);

