/** Lab fixture — stands in for a verified Runner status() binding in unit tests. */
export async function status(deviceId) {
  return { ready: true, deviceId: deviceId || 'iphone-verified-lab' };
}
