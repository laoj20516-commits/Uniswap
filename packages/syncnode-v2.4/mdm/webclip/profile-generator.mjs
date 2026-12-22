import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {webClipConfig} from './webclip-config.mjs';

const iconPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'icon.png');
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function assertWebClipConfig(config) {
  const page = new URL(config.url);
  if (page.protocol !== 'https:' || `${page.origin}${page.pathname}` !== config.url || page.pathname !== '/pwa/' || page.search || page.hash) {
    throw Error('Web Clip URL must be the exact HTTPS /pwa/ origin');
  }
  if (config.payloadType !== 'com.apple.webClip.managed') throw Error('Web Clip payload type is fixed');
  if (config.label !== 'SyncNodeDevice' || config.fullScreen !== true || config.isRemovable !== true || config.precomposed !== true || config.ignoreManifestScope !== false) {
    throw Error('Web Clip display settings do not match the frozen profile');
  }
  if (config.removalDisallowed !== false || config.payloadVersion !== 1) throw Error('Web Clip profile must stay removable at version 1');
  if (!uuidPattern.test(config.profileUUID) || !uuidPattern.test(config.payloadUUID) || config.profileUUID === config.payloadUUID) {
    throw Error('Web Clip profile and payload need distinct UUIDs');
  }
}

function xmlEscape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function keyValue(key, value) {
  return `<key>${xmlEscape(key)}</key>\n${value}`;
}

function textValue(value) {
  return `<string>${xmlEscape(value)}</string>`;
}

function boolValue(value) {
  return value ? '<true/>' : '<false/>';
}

function dataValue(bytes) {
  const encoded = Buffer.from(bytes).toString('base64');
  const lines = encoded.match(/.{1,64}/g) ?? [];
  return `<data>\n${lines.join('\n')}\n</data>`;
}

export function buildWebClipProfile(config = webClipConfig, iconBytes = readFileSync(iconPath)) {
  assertWebClipConfig(config);
  if (!Buffer.isBuffer(iconBytes) || iconBytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw Error('Web Clip icon must be a PNG');
  const payload = [
    keyValue('PayloadType', textValue(config.payloadType)),
    keyValue('PayloadVersion', `<integer>${config.payloadVersion}</integer>`),
    keyValue('PayloadIdentifier', textValue(config.payloadIdentifier)),
    keyValue('PayloadUUID', textValue(config.payloadUUID)),
    keyValue('PayloadDisplayName', textValue(config.displayName)),
    keyValue('Label', textValue(config.label)),
    keyValue('URL', textValue(config.url)),
    keyValue('Icon', dataValue(iconBytes)),
    keyValue('FullScreen', boolValue(config.fullScreen)),
    keyValue('IsRemovable', boolValue(config.isRemovable)),
    keyValue('Precomposed', boolValue(config.precomposed)),
    keyValue('IgnoreManifestScope', boolValue(config.ignoreManifestScope)),
  ].join('\n');
  const profile = [
    keyValue('PayloadContent', `<array>\n<dict>\n${payload}\n</dict>\n</array>`),
    keyValue('PayloadDisplayName', textValue(config.displayName)),
    keyValue('PayloadDescription', textValue(config.description)),
    keyValue('PayloadIdentifier', textValue(config.profileIdentifier)),
    keyValue('PayloadOrganization', textValue(config.organization)),
    keyValue('PayloadRemovalDisallowed', boolValue(config.removalDisallowed)),
    keyValue('PayloadType', textValue('Configuration')),
    keyValue('PayloadUUID', textValue(config.profileUUID)),
    keyValue('PayloadVersion', `<integer>${config.payloadVersion}</integer>`),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${profile}\n</dict>\n</plist>\n`;
}

export function readWebClipProfile() {
  return buildWebClipProfile();
}
