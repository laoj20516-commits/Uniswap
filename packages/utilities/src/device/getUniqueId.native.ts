import DeviceInfo from 'react-native-device-info'

export async function getUniqueId(): Promise<string> {
  const v = DeviceInfo.getUniqueId()
  if (typeof v === 'string') {
    return v
  }
  return await v
}
