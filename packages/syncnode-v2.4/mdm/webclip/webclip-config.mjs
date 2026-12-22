// Home-screen entry only. Installing this profile does not create a Passkey or enroll a device.
export const webClipConfig = {
  label: 'SyncNodeDevice',
  url: 'https://syncnode.tail99c1b6.ts.net:8443/pwa/',
  fullScreen: true,
  isRemovable: true,
  precomposed: true,
  ignoreManifestScope: false,
  payloadType: 'com.apple.webClip.managed',
  profileIdentifier: 'org.syncnode.device.webclip',
  payloadIdentifier: 'org.syncnode.device.webclip.webclip',
  profileUUID: '6f0c1a2e-7b34-4d5a-9e11-2c8a4b6d0e17',
  payloadUUID: '9a4e2c71-5d08-4f6b-b3a2-71e0c9d84f25',
  payloadVersion: 1,
  displayName: 'SyncNodeDevice',
  description: '只在主屏幕添加 SyncNodeDevice 图标，并全屏打开现有网页。不创建 Passkey，不登记设备，不加入 MDM。',
  organization: 'SyncNode',
  removalDisallowed: false,
};
