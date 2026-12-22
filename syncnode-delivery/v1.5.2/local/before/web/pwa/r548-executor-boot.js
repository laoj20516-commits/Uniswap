/**
 * Classic (non-module) boot shell for R5.48 executor.
 * Helmet CSP: script-src 'self' — this file may run; inline scripts may not.
 * Paints READY immediately; does not wait for API / Provider / ES modules.
 */
(function r548ExecutorBoot(global) {
  var TARGET_WALLET_A = null;
  var REV = global.__executorBootRev = 'r548-v1.5.1';
  global.__r548BootShell = true;
  global.__r548Gen = (global.__r548Gen || 0) + 1;
  global.__r548UiGen = global.__r548Gen;
  global.__r548PageReady = true;
  global.__r548ModuleReady = false;
  global.__r548TargetWalletA = TARGET_WALLET_A;

  function $(id) {
    return global.document.getElementById(id);
  }

  function paint(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls) el.className = cls;
  }

  // Immediate READY — never wait for Windows / Provider.
  paint('wallet-a', '连接手机钱包后自动绑定本次账户', 'mono');
  paint('health', '后端 / Provider：后台检测中（不阻塞 READY）', 'muted');
  paint(
    'status',
    'READY · 从首页授权入口进入将自动继续；直接打开本页可点击蓝色按钮开始。',
    'ok',
  );

  var out = $('out');
  // This handler must work even when ES module imports fail.
  var diagnosticButton = $('r548-run-diagnostics');
  if (diagnosticButton) diagnosticButton.addEventListener('click', function () {
    if (global.__r548ModuleReady) return;
    var output = $('r548-diagnostics-output');
    if (!output) return;
    output.hidden = false;
    output.textContent = JSON.stringify({
      shellReady: true,
      moduleReady: false,
      rev: REV,
      providerInjected: Boolean(global.tron || global.tronLink || global.tronWeb),
      error: 'MODULE_NOT_READY',
      note: '启动壳层已运行，模块未就绪；此检查不会连接或签名。'
    }, null, 2);
  });
  if (out) {
    out.textContent = JSON.stringify({
      shell: 'r548-executor-boot',
      rev: REV,
      ready: true,
      targetWalletA: TARGET_WALLET_A,
      note: 'ES module controller loading…',
    }, null, 2);
  }

  var moduleUrl = '/pwa/r548-executor-page.js?rev=' + REV;
  var s = global.document.createElement('script');
  s.type = 'module';
  s.src = moduleUrl;
  s.dataset.r548 = 'executor-page';
  s.onerror = function () {
    paint('status', '控制器模块加载失败（' + moduleUrl + '）。请强制刷新或点「检查连接与脚本」。', 'bad');
    if (out) out.textContent = JSON.stringify({ error: 'MODULE_LOAD_FAILED', moduleUrl: moduleUrl }, null, 2);
  };
  global.document.head.appendChild(s);

  global.setTimeout(function () {
    if (global.__r548ModuleReady) return;
    paint(
      'status',
      'READY（壳层）· 控制器 12s 未就绪。请点「检查连接与脚本」。',
      'bad',
    );
  }, 12000);
}(typeof window !== 'undefined' ? window : globalThis));
