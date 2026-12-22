import DeviceInfo from 'react-native-device-info';
export async function getUniqueId() {
    const v = DeviceInfo.getUniqueId();
    if (typeof v === 'string') {
        return v;
    }
    return await v;
}
//# sourceMappingURL=getUniqueId.native.js.map