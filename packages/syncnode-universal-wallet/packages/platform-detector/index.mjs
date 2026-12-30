/**
 * M01 / M02. Heuristic platform and browser labels from public page signals.
 * A label is not a device attestation, and it never proves a wallet app is installed.
 */

const PLATFORMS = Object.freeze(['ios', 'android', 'windows', 'macos', 'linux', 'unknown']);
const BROWSERS = Object.freeze(['safari', 'chrome', 'edge', 'firefox', 'webview', 'unknown']);

function text(value) {
  return typeof value === 'string' ? value : '';
}

export function detectPlatform(input = {}) {
  const ua = text(input.userAgent);
  const platform = text(input.platform);
  const touch = Number.isFinite(input.maxTouchPoints) ? input.maxTouchPoints : 0;
  const ipadOs = platform === 'MacIntel' && touch > 1;
  let id = 'unknown';
  if (/iPhone|iPod/.test(ua) || /iPad/.test(ua) || ipadOs) id = 'ios';
  else if (/Android/.test(ua)) id = 'android';
  else if (/Windows/.test(ua) || /Win/.test(platform)) id = 'windows';
  else if (/Mac OS X|Macintosh/.test(ua) || /Mac/.test(platform)) id = 'macos';
  else if (/Linux/.test(ua) || /Linux/.test(platform)) id = 'linux';
  return Object.freeze({
    id: PLATFORMS.includes(id) ? id : 'unknown',
    evidence: 'USER_AGENT_HEURISTIC',
    installedAppsEnumerated: false,
    standalone: input.standalone === true,
  });
}

export function detectBrowser(input = {}) {
  const ua = text(input.userAgent);
  const platform = detectPlatform(input);
  let id = 'unknown';
  // iOS browsers all use WebKit. CriOS/FxiOS/EdgiOS are not desktop Chromium.
  if (platform.id === 'ios') {
    if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) id = 'webview';
    else if (/Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) id = 'safari';
    else id = 'webview';
  } else if (/Edg\//.test(ua)) id = 'edge';
  else if (/Firefox\//.test(ua)) id = 'firefox';
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) id = 'chrome';
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) id = 'safari';
  const wkWebView = platform.id === 'ios' && id === 'webview';
  return Object.freeze({
    id: BROWSERS.includes(id) ? id : 'unknown',
    engine: platform.id === 'ios' || id === 'safari' ? 'webkit' : id === 'firefox' ? 'gecko' : id === 'unknown' ? 'unknown' : 'chromium',
    wkWebViewHeuristic: wkWebView,
    evidence: 'USER_AGENT_HEURISTIC',
  });
}

export function describeHost(input = {}) {
  const platform = detectPlatform(input);
  const browser = detectBrowser(input);
  return Object.freeze({
    platform,
    browser,
    iosInstalledAppScan: 'UNSUPPORTED',
    note: 'Safari and WKWebView cannot enumerate installed apps. Catalog entries are not installation proof.',
  });
}
