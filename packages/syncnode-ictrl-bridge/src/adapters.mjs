// Mock adapter for offline tests. NOT an iCTRL API implementation.
export class MockIctrlAdapter {
  constructor({ deviceId='iphone-test', failAt=null, ready=true }={}) { Object.assign(this,{deviceId,failAt,ready}); this.calls=[]; }
  async status(deviceId) { return { ready:this.ready, deviceId:this.deviceId }; }
  async navigate({deviceId,step,taskId,planHash}) { this.calls.push({deviceId,step,taskId,planHash}); return {ok:step!==this.failAt,deviceId,step}; }
}
// Real adapter requires a separately verified iCTRL SDK or documented control API.
// No invented HTTP endpoints are used here.
export class RealIctrlAdapter {
  constructor({ status, navigate }) { if(typeof status!=='function'||typeof navigate!=='function') throw Error('VERIFIED_ICTRL_BINDINGS_REQUIRED'); this._status=status; this._navigate=navigate; }
  status(deviceId) { return this._status(deviceId); }
  navigate(task) { return this._navigate(task); }
}
