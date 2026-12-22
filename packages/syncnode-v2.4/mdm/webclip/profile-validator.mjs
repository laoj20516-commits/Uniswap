import {webClipConfig} from './webclip-config.mjs';

function tokens(xml) {
  const found = [];
  const pattern = /<\/?[A-Za-z]+[^>]*>|[^<]+/g;
  for (const match of xml.matchAll(pattern)) {
    const token = match[0];
    if (token.startsWith('<')) found.push(token);
    else if (token.trim()) found.push(token);
  }
  return found;
}

function parseValue(stream) {
  const token = stream.shift();
  if (token === '<true/>') return true;
  if (token === '<false/>') return false;
  if (token === '<dict>') return parseDict(stream);
  if (token === '<array>') return parseArray(stream);
  if (token === '<string>') return takeText(stream, '</string>');
  if (token === '<integer>') return Number(takeText(stream, '</integer>'));
  if (token === '<data>') return Buffer.from(takeText(stream, '</data>').replaceAll(/\s/g, ''), 'base64');
  throw Error(`Unexpected plist token ${token}`);
}

function takeText(stream, closing) {
  let text = '';
  while (stream.length && stream[0] !== closing) text += stream.shift();
  if (stream.shift() !== closing) throw Error(`Plist value did not close at ${closing}`);
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
}

function parseDict(stream) {
  const result = {};
  while (stream[0] !== '</dict>') {
    if (stream.shift() !== '<key>') throw Error('Plist dict key is missing');
    const key = takeText(stream, '</key>');
    result[key] = parseValue(stream);
  }
  stream.shift();
  return result;
}

function parseArray(stream) {
  const result = [];
  while (stream[0] !== '</array>') result.push(parseValue(stream));
  stream.shift();
  return result;
}

export function parsePlist(xml) {
  const stream = tokens(xml);
  const start = stream.findIndex(token => token === '<plist version="1.0">' || token.startsWith('<plist '));
  if (start < 0 || stream[start + 1] !== '<dict>') throw Error('Web Clip profile is not a plist dictionary');
  stream.splice(0, start + 2);
  const dict = parseDict(stream);
  if (stream[0] !== '</plist>') throw Error('Web Clip profile plist did not close');
  return dict;
}

export function validateWebClipProfile(xml, config = webClipConfig, iconBytes) {
  const profile = parsePlist(xml);
  const payload = Array.isArray(profile.PayloadContent) ? profile.PayloadContent[0] : null;
  const problems = [];
  const expect = (condition, message) => { if (!condition) problems.push(message); };
  expect(profile.PayloadType === 'Configuration', 'profile PayloadType');
  expect(profile.PayloadVersion === 1, 'profile PayloadVersion');
  expect(profile.PayloadIdentifier === config.profileIdentifier, 'profile identifier');
  expect(profile.PayloadUUID === config.profileUUID, 'profile UUID');
  expect(profile.PayloadDisplayName === config.displayName, 'profile display name');
  expect(profile.PayloadRemovalDisallowed === false, 'profile removal must stay allowed');
  expect(profile.PayloadContent?.length === 1, 'profile must contain one payload');
  expect(payload?.PayloadType === 'com.apple.webClip.managed', 'payload type');
  expect(payload?.PayloadVersion === 1, 'payload version');
  expect(payload?.PayloadIdentifier === config.payloadIdentifier, 'payload identifier');
  expect(payload?.PayloadUUID === config.payloadUUID, 'payload UUID');
  expect(payload?.Label === config.label, 'label');
  expect(payload?.URL === config.url, 'url');
  expect(payload?.FullScreen === true, 'fullscreen');
  expect(payload?.IsRemovable === true, 'removable');
  expect(payload?.Precomposed === true, 'precomposed');
  expect(payload?.IgnoreManifestScope === false, 'manifest scope');
  expect(Buffer.isBuffer(payload?.Icon) && payload.Icon.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', 'icon png');
  if (iconBytes) expect(Buffer.isBuffer(payload?.Icon) && payload.Icon.equals(iconBytes), 'icon bytes');
  if (problems.length) throw Object.assign(Error(problems.join('; ')), {problems});
  return profile;
}
