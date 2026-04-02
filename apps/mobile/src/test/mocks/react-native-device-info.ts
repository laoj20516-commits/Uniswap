const DeviceInfo = {
  getUniqueId: jest.fn(() => 'test-device-id'),
  getVersion: jest.fn(() => '1.0.0'),
  getBuildNumber: jest.fn(() => '1'),
  getSystemName: jest.fn(() => 'iOS'),
  getSystemVersion: jest.fn(() => '18.0'),
  getModel: jest.fn(() => 'iPhone'),
  getBundleId: jest.fn(() => 'org.test.app'),
  hasNotch: jest.fn(() => false),
  isEmulator: jest.fn(async () => false),
  isTablet: jest.fn(() => false),
}

export default DeviceInfo
