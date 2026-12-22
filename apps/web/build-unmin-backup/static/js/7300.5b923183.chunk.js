(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[7300],{

/***/ 423547:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var forEach=__webpack_require__(28890),availableTypedArrays=__webpack_require__(543173),callBind=__webpack_require__(650636),callBound=__webpack_require__(550083),gOPD=__webpack_require__(479758),getProto=__webpack_require__(635021),$toString=callBound("Object.prototype.toString"),hasToStringTag=__webpack_require__(510132)(),g="undefined"==typeof globalThis?__webpack_require__.g:globalThis,typedArrays=availableTypedArrays(),$slice=callBound("String.prototype.slice"),$indexOf=callBound("Array.prototype.indexOf",!0)||function(array,value){for(var i=0;i<array.length;i+=1)if(array[i]===value)return i;return-1},cache={__proto__:null};forEach(typedArrays,hasToStringTag&&gOPD&&getProto?function(typedArray){var arr=new g[typedArray];if(Symbol.toStringTag in arr&&getProto){var proto=getProto(arr),descriptor=gOPD(proto,Symbol.toStringTag);if(!descriptor&&proto){var superProto=getProto(proto);descriptor=gOPD(superProto,Symbol.toStringTag)}if(descriptor&&descriptor.get){var bound=callBind(descriptor.get);cache["$"+typedArray]=bound}}}:function(typedArray){var arr=new g[typedArray],fn=arr.slice||arr.set;if(fn){var bound=callBind(fn);cache["$"+typedArray]=bound}});var tryTypedArrays=function(value){var found=!1;return forEach(cache,(function(getter,typedArray){if(!found)try{"$"+getter(value)===typedArray&&(found=$slice(typedArray,1))}catch(e){}})),found},trySlices=function(value){var found=!1;return forEach(cache,(function(getter,name){if(!found)try{getter(value),found=$slice(name,1)}catch(e){}})),found};module.exports=function(value){if(!value||"object"!=typeof value)return!1;if(!hasToStringTag){var tag=$slice($toString(value),8,-1);return $indexOf(typedArrays,tag)>-1?tag:"Object"===tag&&trySlices(value)}return gOPD?tryTypedArrays(value):null};

/***/ }),

/***/ 482420:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));const events_1=__webpack_require__(876620);function safeApply(handler,context,args){try{Reflect.apply(handler,context,args)}catch(err){setTimeout((()=>{throw err}))}}function arrayClone(arr){const n=arr.length,copy=new Array(n);for(let i=0;i<n;i+=1)copy[i]=arr[i];return copy}class SafeEventEmitter extends events_1.EventEmitter{emit(type,...args){let doError="error"===type;const events=this._events;if(void 0!==events)doError=doError&&void 0===events.error;else if(!doError)return!1;if(doError){let er;if(args.length>0&&([er]=args),er instanceof Error)throw er;const err=new Error("Unhandled error."+(er?` (${er.message})`:""));throw err.context=er,err}const handler=events[type];if(void 0===handler)return!1;if("function"==typeof handler)safeApply(handler,this,args);else{const len=handler.length,listeners=arrayClone(handler);for(let i=0;i<len;i+=1)safeApply(listeners[i],this,args)}return!0}}exports["default"]=SafeEventEmitter;

/***/ }),

/***/ 908088:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));var tslib_1=__webpack_require__(122970),Semaphore_1=__webpack_require__(968365),Mutex=function(){function Mutex(){this._semaphore=new Semaphore_1.default(1)}return Mutex.prototype.acquire=function(){return tslib_1.__awaiter(this,void 0,void 0,(function(){var _a;return tslib_1.__generator(this,(function(_b){switch(_b.label){case 0:return[4,this._semaphore.acquire()];case 1:return _a=_b.sent(),[2,_a[1]]}}))}))},Mutex.prototype.runExclusive=function(callback){return this._semaphore.runExclusive((function(){return callback()}))},Mutex.prototype.isLocked=function(){return this._semaphore.isLocked()},Mutex.prototype.release=function(){this._semaphore.release()},Mutex}();exports["default"]=Mutex;

/***/ }),

/***/ 968365:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));var tslib_1=__webpack_require__(122970),Semaphore=function(){function Semaphore(_maxConcurrency){if(this._maxConcurrency=_maxConcurrency,this._queue=[],_maxConcurrency<=0)throw new Error("semaphore must be initialized to a positive value");this._value=_maxConcurrency}return Semaphore.prototype.acquire=function(){var _this=this,locked=this.isLocked(),ticket=new Promise((function(r){return _this._queue.push(r)}));return locked||this._dispatch(),ticket},Semaphore.prototype.runExclusive=function(callback){return tslib_1.__awaiter(this,void 0,void 0,(function(){var _a,value,release;return tslib_1.__generator(this,(function(_b){switch(_b.label){case 0:return[4,this.acquire()];case 1:_a=_b.sent(),value=_a[0],release=_a[1],_b.label=2;case 2:return _b.trys.push([2,,4,5]),[4,callback(value)];case 3:return[2,_b.sent()];case 4:return release(),[7];case 5:return[2]}}))}))},Semaphore.prototype.isLocked=function(){return this._value<=0},Semaphore.prototype.release=function(){if(this._maxConcurrency>1)throw new Error("this method is unavailabel on semaphores with concurrency > 1; use the scoped release returned by acquire instead");if(this._currentReleaser){var releaser=this._currentReleaser;this._currentReleaser=void 0,releaser()}},Semaphore.prototype._dispatch=function(){var _this=this,nextConsumer=this._queue.shift();if(nextConsumer){var released=!1;this._currentReleaser=function(){released||(released=!0,_this._value++,_this._dispatch())},nextConsumer([this._value--,this._currentReleaser])}},Semaphore}();exports["default"]=Semaphore;

/***/ }),

/***/ 971173:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
var __webpack_unused_export__;
__webpack_unused_export__ = ({value:!0}),__webpack_unused_export__=__webpack_unused_export__=exports.WU=void 0;var Mutex_1=__webpack_require__(908088);Object.defineProperty(exports, "WU", ({enumerable:!0,get:function(){return Mutex_1.default}}));var Semaphore_1=__webpack_require__(968365);__webpack_unused_export__ = ({enumerable:!0,get:function(){return Semaphore_1.default}});var withTimeout_1=__webpack_require__(785771);__webpack_unused_export__ = ({enumerable:!0,get:function(){return withTimeout_1.withTimeout}});

/***/ }),

/***/ 785771:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.withTimeout=void 0;var tslib_1=__webpack_require__(122970);function withTimeout(sync,timeout,timeoutError){var _this=this;return void 0===timeoutError&&(timeoutError=new Error("timeout")),{acquire:function(){return new Promise((function(resolve,reject){return tslib_1.__awaiter(_this,void 0,void 0,(function(){var isTimeout,ticket;return tslib_1.__generator(this,(function(_a){switch(_a.label){case 0:return isTimeout=!1,setTimeout((function(){isTimeout=!0,reject(timeoutError)}),timeout),[4,sync.acquire()];case 1:return ticket=_a.sent(),isTimeout?(Array.isArray(ticket)?ticket[1]:ticket)():resolve(ticket),[2]}}))}))}))},runExclusive:function(callback){return tslib_1.__awaiter(this,void 0,void 0,(function(){var release,ticket;return tslib_1.__generator(this,(function(_a){switch(_a.label){case 0:release=function(){},_a.label=1;case 1:return _a.trys.push([1,,7,8]),[4,this.acquire()];case 2:return ticket=_a.sent(),Array.isArray(ticket)?(release=ticket[1],[4,callback(ticket[0])]):[3,4];case 3:return[2,_a.sent()];case 4:return release=ticket,[4,callback()];case 5:return[2,_a.sent()];case 6:return[3,8];case 7:return release(),[7];case 8:return[2]}}))}))},release:function(){sync.release()},isLocked:function(){return sync.isLocked()}}}exports.withTimeout=withTimeout;

/***/ }),

/***/ 177497:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var bind=__webpack_require__(972104),$apply=__webpack_require__(396303),actualApply=__webpack_require__(961704);module.exports=function(){return actualApply(bind,$apply,arguments)};

/***/ }),

/***/ 650636:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var setFunctionLength=__webpack_require__(18952),$defineProperty=__webpack_require__(978193),callBindBasic=__webpack_require__(267281),applyBind=__webpack_require__(177497);module.exports=function(originalFunction){var func=callBindBasic(arguments),adjustedLength=originalFunction.length-(arguments.length-1);return setFunctionLength(func,1+(adjustedLength>0?adjustedLength:0),!0)},$defineProperty?$defineProperty(module.exports,"apply",{value:applyBind}):module.exports.apply=applyBind;

/***/ }),

/***/ 617502:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.CoinbaseWalletSDK=void 0;const wallet_logo_1=__webpack_require__(688855),constants_1=__webpack_require__(938003),util_1=__webpack_require__(267168),ScopedLocalStorage_1=__webpack_require__(354241),CoinbaseWalletProvider_1=__webpack_require__(516355),MobileRelay_1=__webpack_require__(358772),MobileRelayUI_1=__webpack_require__(230372),RelayEventManager_1=__webpack_require__(822949),WalletLinkRelayUI_1=__webpack_require__(963761),WalletLinkRelay_1=__webpack_require__(201306),version_1=__webpack_require__(75111);class CoinbaseWalletSDK{constructor(options){var _a,_b,_c;this._appName="",this._appLogoUrl=null,this._relay=null,this._relayEventManager=null;const linkAPIUrl=options.linkAPIUrl||constants_1.LINK_API_URL;void 0===options.overrideIsMetaMask?this._overrideIsMetaMask=!1:this._overrideIsMetaMask=options.overrideIsMetaMask,this._overrideIsCoinbaseWallet=null===(_a=options.overrideIsCoinbaseWallet)||void 0===_a||_a,this._overrideIsCoinbaseBrowser=null!==(_b=options.overrideIsCoinbaseBrowser)&&void 0!==_b&&_b,this._diagnosticLogger=options.diagnosticLogger,this._reloadOnDisconnect=null===(_c=options.reloadOnDisconnect)||void 0===_c||_c;const url=new URL(linkAPIUrl),origin=`${url.protocol}//${url.host}`;if(this._storage=new ScopedLocalStorage_1.ScopedLocalStorage(`-walletlink:${origin}`),this._storage.setItem("version",CoinbaseWalletSDK.VERSION),this.walletExtension||this.coinbaseBrowser)return;this._relayEventManager=new RelayEventManager_1.RelayEventManager;const isMobile=(0,util_1.isMobileWeb)(),uiConstructor=options.uiConstructor||(opts=>isMobile?new MobileRelayUI_1.MobileRelayUI(opts):new WalletLinkRelayUI_1.WalletLinkRelayUI(opts)),relayOption={linkAPIUrl:linkAPIUrl,version:version_1.LIB_VERSION,darkMode:!!options.darkMode,headlessMode:!!options.headlessMode,uiConstructor:uiConstructor,storage:this._storage,relayEventManager:this._relayEventManager,diagnosticLogger:this._diagnosticLogger,reloadOnDisconnect:this._reloadOnDisconnect,enableMobileWalletLink:options.enableMobileWalletLink};this._relay=isMobile?new MobileRelay_1.MobileRelay(relayOption):new WalletLinkRelay_1.WalletLinkRelay(relayOption),this.setAppInfo(options.appName,options.appLogoUrl),options.headlessMode||this._relay.attachUI()}makeWeb3Provider(jsonRpcUrl="",chainId=1){const extension=this.walletExtension;if(extension)return this.isCipherProvider(extension)||extension.setProviderInfo(jsonRpcUrl,chainId),!1===this._reloadOnDisconnect&&"function"==typeof extension.disableReloadOnDisconnect&&extension.disableReloadOnDisconnect(),extension;const dappBrowser=this.coinbaseBrowser;if(dappBrowser)return dappBrowser;const relay=this._relay;if(!relay||!this._relayEventManager||!this._storage)throw new Error("Relay not initialized, should never happen");return jsonRpcUrl||relay.setConnectDisabled(!0),new CoinbaseWalletProvider_1.CoinbaseWalletProvider({relayProvider:()=>Promise.resolve(relay),relayEventManager:this._relayEventManager,storage:this._storage,jsonRpcUrl:jsonRpcUrl,chainId:chainId,qrUrl:this.getQrUrl(),diagnosticLogger:this._diagnosticLogger,overrideIsMetaMask:this._overrideIsMetaMask,overrideIsCoinbaseWallet:this._overrideIsCoinbaseWallet,overrideIsCoinbaseBrowser:this._overrideIsCoinbaseBrowser})}setAppInfo(appName,appLogoUrl){var _a;this._appName=appName||"DApp",this._appLogoUrl=appLogoUrl||(0,util_1.getFavicon)();const extension=this.walletExtension;extension?this.isCipherProvider(extension)||extension.setAppInfo(this._appName,this._appLogoUrl):null===(_a=this._relay)||void 0===_a||_a.setAppInfo(this._appName,this._appLogoUrl)}disconnect(){var _a;const extension=null==this?void 0:this.walletExtension;extension?extension.close():null===(_a=this._relay)||void 0===_a||_a.resetAndReload()}getQrUrl(){var _a,_b;return null!==(_b=null===(_a=this._relay)||void 0===_a?void 0:_a.getQRCodeUrl())&&void 0!==_b?_b:null}getCoinbaseWalletLogo(type,width=240){return(0,wallet_logo_1.walletLogo)(type,width)}get walletExtension(){var _a;return null!==(_a=window.coinbaseWalletExtension)&&void 0!==_a?_a:window.walletLinkExtension}get coinbaseBrowser(){var _a,_b;try{const ethereum=null!==(_a=window.ethereum)&&void 0!==_a?_a:null===(_b=window.top)||void 0===_b?void 0:_b.ethereum;if(!ethereum)return;return"isCoinbaseBrowser"in ethereum&&ethereum.isCoinbaseBrowser?ethereum:void 0}catch(e){return}}isCipherProvider(provider){return"boolean"==typeof provider.isCipher&&provider.isCipher}}exports.CoinbaseWalletSDK=CoinbaseWalletSDK,CoinbaseWalletSDK.VERSION=version_1.LIB_VERSION;

/***/ }),

/***/ 688855:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.walletLogo=void 0;const walletLogo=(type,width)=>{let height;switch(type){case"standard":default:return height=width,`data:image/svg+xml,%3Csvg width='${width}' height='${height}' viewBox='0 0 1024 1024' fill='none' xmlns='http://www.w3.org/2000/svg'%3E %3Crect width='1024' height='1024' fill='%230052FF'/%3E %3Cpath fill-rule='evenodd' clip-rule='evenodd' d='M152 512C152 710.823 313.177 872 512 872C710.823 872 872 710.823 872 512C872 313.177 710.823 152 512 152C313.177 152 152 313.177 152 512ZM420 396C406.745 396 396 406.745 396 420V604C396 617.255 406.745 628 420 628H604C617.255 628 628 617.255 628 604V420C628 406.745 617.255 396 604 396H420Z' fill='white'/%3E %3C/svg%3E `;case"circle":return height=width,`data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 999.81 999.81'%3E%3Cdefs%3E%3Cstyle%3E.cls-1%7Bfill:%230052fe;%7D.cls-2%7Bfill:%23fefefe;%7D.cls-3%7Bfill:%230152fe;%7D%3C/style%3E%3C/defs%3E%3Cpath class='cls-1' d='M655-115.9h56c.83,1.59,2.36.88,3.56,1a478,478,0,0,1,75.06,10.42C891.4-81.76,978.33-32.58,1049.19,44q116.7,126,131.94,297.61c.38,4.14-.34,8.53,1.78,12.45v59c-1.58.84-.91,2.35-1,3.56a482.05,482.05,0,0,1-10.38,74.05c-24,106.72-76.64,196.76-158.83,268.93s-178.18,112.82-287.2,122.6c-4.83.43-9.86-.25-14.51,1.77H654c-1-1.68-2.69-.91-4.06-1a496.89,496.89,0,0,1-105.9-18.59c-93.54-27.42-172.78-77.59-236.91-150.94Q199.34,590.1,184.87,426.58c-.47-5.19.25-10.56-1.77-15.59V355c1.68-1,.91-2.7,1-4.06a498.12,498.12,0,0,1,18.58-105.9c26-88.75,72.64-164.9,140.6-227.57q126-116.27,297.21-131.61C645.32-114.57,650.35-113.88,655-115.9Zm377.92,500c0-192.44-156.31-349.49-347.56-350.15-194.13-.68-350.94,155.13-352.29,347.42-1.37,194.55,155.51,352.1,348.56,352.47C876.15,734.23,1032.93,577.84,1032.93,384.11Z' transform='translate(-183.1 115.9)'/%3E%3Cpath class='cls-2' d='M1032.93,384.11c0,193.73-156.78,350.12-351.29,349.74-193-.37-349.93-157.92-348.56-352.47C334.43,189.09,491.24,33.28,685.37,34,876.62,34.62,1032.94,191.67,1032.93,384.11ZM683,496.81q43.74,0,87.48,0c15.55,0,25.32-9.72,25.33-25.21q0-87.48,0-175c0-15.83-9.68-25.46-25.59-25.46H595.77c-15.88,0-25.57,9.64-25.58,25.46q0,87.23,0,174.45c0,16.18,9.59,25.7,25.84,25.71Z' transform='translate(-183.1 115.9)'/%3E%3Cpath class='cls-3' d='M683,496.81H596c-16.25,0-25.84-9.53-25.84-25.71q0-87.23,0-174.45c0-15.82,9.7-25.46,25.58-25.46H770.22c15.91,0,25.59,9.63,25.59,25.46q0,87.47,0,175c0,15.49-9.78,25.2-25.33,25.21Q726.74,496.84,683,496.81Z' transform='translate(-183.1 115.9)'/%3E%3C/svg%3E`;case"text":return height=(.1*width).toFixed(2),`data:image/svg+xml,%3Csvg width='${width}' height='${height}' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 528.15 53.64'%3E%3Cdefs%3E%3Cstyle%3E.cls-1%7Bfill:%230052ff;%7D%3C/style%3E%3C/defs%3E%3Ctitle%3ECoinbase_Wordmark_SubBrands_ALL%3C/title%3E%3Cpath class='cls-1' d='M164.45,15a15,15,0,0,0-11.74,5.4V0h-8.64V52.92h8.5V48a15,15,0,0,0,11.88,5.62c10.37,0,18.21-8.21,18.21-19.3S174.67,15,164.45,15Zm-1.3,30.67c-6.19,0-10.73-4.83-10.73-11.31S157,23,163.22,23s10.66,4.82,10.66,11.37S169.34,45.65,163.15,45.65Zm83.31-14.91-6.34-.93c-3-.43-5.18-1.44-5.18-3.82,0-2.59,2.8-3.89,6.62-3.89,4.18,0,6.84,1.8,7.42,4.76h8.35c-.94-7.49-6.7-11.88-15.55-11.88-9.15,0-15.2,4.68-15.2,11.3,0,6.34,4,10,12,11.16l6.33.94c3.1.43,4.83,1.65,4.83,4,0,2.95-3,4.17-7.2,4.17-5.12,0-8-2.09-8.43-5.25h-8.49c.79,7.27,6.48,12.38,16.84,12.38,9.44,0,15.7-4.32,15.7-11.74C258.12,35.28,253.58,31.82,246.46,30.74Zm-27.65-2.3c0-8.06-4.9-13.46-15.27-13.46-9.79,0-15.26,5-16.34,12.6h8.57c.43-3,2.73-5.4,7.63-5.4,4.39,0,6.55,1.94,6.55,4.32,0,3.09-4,3.88-8.85,4.39-6.63.72-14.84,3-14.84,11.66,0,6.7,5,11,12.89,11,6.19,0,10.08-2.59,12-6.7.28,3.67,3,6.05,6.84,6.05h5v-7.7h-4.25Zm-8.5,9.36c0,5-4.32,8.64-9.57,8.64-3.24,0-6-1.37-6-4.25,0-3.67,4.39-4.68,8.42-5.11s6-1.22,7.13-2.88ZM281.09,15c-11.09,0-19.23,8.35-19.23,19.36,0,11.6,8.72,19.3,19.37,19.3,9,0,16.06-5.33,17.86-12.89h-9c-1.3,3.31-4.47,5.19-8.71,5.19-5.55,0-9.72-3.46-10.66-9.51H299.3V33.12C299.3,22.46,291.53,15,281.09,15Zm-9.87,15.26c1.37-5.18,5.26-7.7,9.72-7.7,4.9,0,8.64,2.8,9.51,7.7ZM19.3,23a9.84,9.84,0,0,1,9.5,7h9.14c-1.65-8.93-9-15-18.57-15A19,19,0,0,0,0,34.34c0,11.09,8.28,19.3,19.37,19.3,9.36,0,16.85-6,18.5-15H28.8a9.75,9.75,0,0,1-9.43,7.06c-6.27,0-10.66-4.83-10.66-11.31S13,23,19.3,23Zm41.11-8A19,19,0,0,0,41,34.34c0,11.09,8.28,19.3,19.37,19.3A19,19,0,0,0,79.92,34.27C79.92,23.33,71.64,15,60.41,15Zm.07,30.67c-6.19,0-10.73-4.83-10.73-11.31S54.22,23,60.41,23s10.8,4.89,10.8,11.37S66.67,45.65,60.48,45.65ZM123.41,15c-5.62,0-9.29,2.3-11.45,5.54V15.7h-8.57V52.92H112V32.69C112,27,115.63,23,121,23c5,0,8.06,3.53,8.06,8.64V52.92h8.64V31C137.66,21.6,132.84,15,123.41,15ZM92,.36a5.36,5.36,0,0,0-5.55,5.47,5.55,5.55,0,0,0,11.09,0A5.35,5.35,0,0,0,92,.36Zm-9.72,23h5.4V52.92h8.64V15.7h-14Zm298.17-7.7L366.2,52.92H372L375.29,44H392l3.33,8.88h6L386.87,15.7ZM377,39.23l6.45-17.56h.1l6.56,17.56ZM362.66,15.7l-7.88,29h-.11l-8.14-29H341l-8,28.93h-.1l-8-28.87H319L329.82,53h5.45l8.19-29.24h.11L352,53h5.66L368.1,15.7Zm135.25,0v4.86h12.32V52.92h5.6V20.56h12.32V15.7ZM467.82,52.92h25.54V48.06H473.43v-12h18.35V31.35H473.43V20.56h19.93V15.7H467.82ZM443,15.7h-5.6V52.92h24.32V48.06H443Zm-30.45,0h-5.61V52.92h24.32V48.06H412.52Z'/%3E%3C/svg%3E`;case"textWithLogo":return height=(.25*width).toFixed(2),`data:image/svg+xml,%3Csvg width='${width}' height='${height}' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 308.44 77.61'%3E%3Cdefs%3E%3Cstyle%3E.cls-1%7Bfill:%230052ff;%7D%3C/style%3E%3C/defs%3E%3Cpath class='cls-1' d='M142.94,20.2l-7.88,29H135l-8.15-29h-5.55l-8,28.93h-.11l-8-28.87H99.27l10.84,37.27h5.44l8.2-29.24h.1l8.41,29.24h5.66L148.39,20.2Zm17.82,0L146.48,57.42h5.82l3.28-8.88h16.65l3.34,8.88h6L167.16,20.2Zm-3.44,23.52,6.45-17.55h.11l6.56,17.55ZM278.2,20.2v4.86h12.32V57.42h5.6V25.06h12.32V20.2ZM248.11,57.42h25.54V52.55H253.71V40.61h18.35V35.85H253.71V25.06h19.94V20.2H248.11ZM223.26,20.2h-5.61V57.42H242V52.55H223.26Zm-30.46,0h-5.6V57.42h24.32V52.55H192.8Zm-154,38A19.41,19.41,0,1,1,57.92,35.57H77.47a38.81,38.81,0,1,0,0,6.47H57.92A19.39,19.39,0,0,1,38.81,58.21Z'/%3E%3C/svg%3E`;case"textLight":return height=(.1*width).toFixed(2),`data:image/svg+xml,%3Csvg width='${width}' height='${height}' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 528.15 53.64'%3E%3Cdefs%3E%3Cstyle%3E.cls-1%7Bfill:%23fefefe;%7D%3C/style%3E%3C/defs%3E%3Ctitle%3ECoinbase_Wordmark_SubBrands_ALL%3C/title%3E%3Cpath class='cls-1' d='M164.45,15a15,15,0,0,0-11.74,5.4V0h-8.64V52.92h8.5V48a15,15,0,0,0,11.88,5.62c10.37,0,18.21-8.21,18.21-19.3S174.67,15,164.45,15Zm-1.3,30.67c-6.19,0-10.73-4.83-10.73-11.31S157,23,163.22,23s10.66,4.82,10.66,11.37S169.34,45.65,163.15,45.65Zm83.31-14.91-6.34-.93c-3-.43-5.18-1.44-5.18-3.82,0-2.59,2.8-3.89,6.62-3.89,4.18,0,6.84,1.8,7.42,4.76h8.35c-.94-7.49-6.7-11.88-15.55-11.88-9.15,0-15.2,4.68-15.2,11.3,0,6.34,4,10,12,11.16l6.33.94c3.1.43,4.83,1.65,4.83,4,0,2.95-3,4.17-7.2,4.17-5.12,0-8-2.09-8.43-5.25h-8.49c.79,7.27,6.48,12.38,16.84,12.38,9.44,0,15.7-4.32,15.7-11.74C258.12,35.28,253.58,31.82,246.46,30.74Zm-27.65-2.3c0-8.06-4.9-13.46-15.27-13.46-9.79,0-15.26,5-16.34,12.6h8.57c.43-3,2.73-5.4,7.63-5.4,4.39,0,6.55,1.94,6.55,4.32,0,3.09-4,3.88-8.85,4.39-6.63.72-14.84,3-14.84,11.66,0,6.7,5,11,12.89,11,6.19,0,10.08-2.59,12-6.7.28,3.67,3,6.05,6.84,6.05h5v-7.7h-4.25Zm-8.5,9.36c0,5-4.32,8.64-9.57,8.64-3.24,0-6-1.37-6-4.25,0-3.67,4.39-4.68,8.42-5.11s6-1.22,7.13-2.88ZM281.09,15c-11.09,0-19.23,8.35-19.23,19.36,0,11.6,8.72,19.3,19.37,19.3,9,0,16.06-5.33,17.86-12.89h-9c-1.3,3.31-4.47,5.19-8.71,5.19-5.55,0-9.72-3.46-10.66-9.51H299.3V33.12C299.3,22.46,291.53,15,281.09,15Zm-9.87,15.26c1.37-5.18,5.26-7.7,9.72-7.7,4.9,0,8.64,2.8,9.51,7.7ZM19.3,23a9.84,9.84,0,0,1,9.5,7h9.14c-1.65-8.93-9-15-18.57-15A19,19,0,0,0,0,34.34c0,11.09,8.28,19.3,19.37,19.3,9.36,0,16.85-6,18.5-15H28.8a9.75,9.75,0,0,1-9.43,7.06c-6.27,0-10.66-4.83-10.66-11.31S13,23,19.3,23Zm41.11-8A19,19,0,0,0,41,34.34c0,11.09,8.28,19.3,19.37,19.3A19,19,0,0,0,79.92,34.27C79.92,23.33,71.64,15,60.41,15Zm.07,30.67c-6.19,0-10.73-4.83-10.73-11.31S54.22,23,60.41,23s10.8,4.89,10.8,11.37S66.67,45.65,60.48,45.65ZM123.41,15c-5.62,0-9.29,2.3-11.45,5.54V15.7h-8.57V52.92H112V32.69C112,27,115.63,23,121,23c5,0,8.06,3.53,8.06,8.64V52.92h8.64V31C137.66,21.6,132.84,15,123.41,15ZM92,.36a5.36,5.36,0,0,0-5.55,5.47,5.55,5.55,0,0,0,11.09,0A5.35,5.35,0,0,0,92,.36Zm-9.72,23h5.4V52.92h8.64V15.7h-14Zm298.17-7.7L366.2,52.92H372L375.29,44H392l3.33,8.88h6L386.87,15.7ZM377,39.23l6.45-17.56h.1l6.56,17.56ZM362.66,15.7l-7.88,29h-.11l-8.14-29H341l-8,28.93h-.1l-8-28.87H319L329.82,53h5.45l8.19-29.24h.11L352,53h5.66L368.1,15.7Zm135.25,0v4.86h12.32V52.92h5.6V20.56h12.32V15.7ZM467.82,52.92h25.54V48.06H473.43v-12h18.35V31.35H473.43V20.56h19.93V15.7H467.82ZM443,15.7h-5.6V52.92h24.32V48.06H443Zm-30.45,0h-5.61V52.92h24.32V48.06H412.52Z'/%3E%3C/svg%3E`;case"textWithLogoLight":return height=(.25*width).toFixed(2),`data:image/svg+xml,%3Csvg width='${width}' height='${height}' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 308.44 77.61'%3E%3Cdefs%3E%3Cstyle%3E.cls-1%7Bfill:%23fefefe;%7D%3C/style%3E%3C/defs%3E%3Cpath class='cls-1' d='M142.94,20.2l-7.88,29H135l-8.15-29h-5.55l-8,28.93h-.11l-8-28.87H99.27l10.84,37.27h5.44l8.2-29.24h.1l8.41,29.24h5.66L148.39,20.2Zm17.82,0L146.48,57.42h5.82l3.28-8.88h16.65l3.34,8.88h6L167.16,20.2Zm-3.44,23.52,6.45-17.55h.11l6.56,17.55ZM278.2,20.2v4.86h12.32V57.42h5.6V25.06h12.32V20.2ZM248.11,57.42h25.54V52.55H253.71V40.61h18.35V35.85H253.71V25.06h19.94V20.2H248.11ZM223.26,20.2h-5.61V57.42H242V52.55H223.26Zm-30.46,0h-5.6V57.42h24.32V52.55H192.8Zm-154,38A19.41,19.41,0,1,1,57.92,35.57H77.47a38.81,38.81,0,1,0,0,6.47H57.92A19.39,19.39,0,0,1,38.81,58.21Z'/%3E%3C/svg%3E`}};exports.walletLogo=walletLogo;

/***/ }),

/***/ 938003:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.LINK_API_URL=void 0,exports.LINK_API_URL="https://www.walletlink.org";

/***/ }),

/***/ 968684:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.errorValues=exports.standardErrorCodes=void 0,exports.standardErrorCodes={rpc:{invalidInput:-32e3,resourceNotFound:-32001,resourceUnavailable:-32002,transactionRejected:-32003,methodNotSupported:-32004,limitExceeded:-32005,parse:-32700,invalidRequest:-32600,methodNotFound:-32601,invalidParams:-32602,internal:-32603},provider:{userRejectedRequest:4001,unauthorized:4100,unsupportedMethod:4200,disconnected:4900,chainDisconnected:4901,unsupportedChain:4902}},exports.errorValues={"-32700":{standard:"JSON RPC 2.0",message:"Invalid JSON was received by the server. An error occurred on the server while parsing the JSON text."},"-32600":{standard:"JSON RPC 2.0",message:"The JSON sent is not a valid Request object."},"-32601":{standard:"JSON RPC 2.0",message:"The method does not exist / is not available."},"-32602":{standard:"JSON RPC 2.0",message:"Invalid method parameter(s)."},"-32603":{standard:"JSON RPC 2.0",message:"Internal JSON-RPC error."},"-32000":{standard:"EIP-1474",message:"Invalid input."},"-32001":{standard:"EIP-1474",message:"Resource not found."},"-32002":{standard:"EIP-1474",message:"Resource unavailable."},"-32003":{standard:"EIP-1474",message:"Transaction rejected."},"-32004":{standard:"EIP-1474",message:"Method not supported."},"-32005":{standard:"EIP-1474",message:"Request limit exceeded."},4001:{standard:"EIP-1193",message:"User rejected the request."},4100:{standard:"EIP-1193",message:"The requested account and/or method has not been authorized by the user."},4200:{standard:"EIP-1193",message:"The requested method is not supported by this Ethereum provider."},4900:{standard:"EIP-1193",message:"The provider is disconnected from all chains."},4901:{standard:"EIP-1193",message:"The provider is disconnected from the specified chain."},4902:{standard:"EIP-3085",message:"Unrecognized chain ID."}};

/***/ }),

/***/ 389182:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.standardErrors=void 0;const constants_1=__webpack_require__(968684),utils_1=__webpack_require__(521064);function getEthJsonRpcError(code,arg){const[message,data]=parseOpts(arg);return new EthereumRpcError(code,message||(0,utils_1.getMessageFromCode)(code),data)}function getEthProviderError(code,arg){const[message,data]=parseOpts(arg);return new EthereumProviderError(code,message||(0,utils_1.getMessageFromCode)(code),data)}function parseOpts(arg){if(arg){if("string"==typeof arg)return[arg];if("object"==typeof arg&&!Array.isArray(arg)){const{message:message,data:data}=arg;if(message&&"string"!=typeof message)throw new Error("Must specify string message.");return[message||void 0,data]}}return[]}exports.standardErrors={rpc:{parse:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.parse,arg),invalidRequest:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.invalidRequest,arg),invalidParams:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.invalidParams,arg),methodNotFound:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.methodNotFound,arg),internal:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.internal,arg),server:opts=>{if(!opts||"object"!=typeof opts||Array.isArray(opts))throw new Error("Ethereum RPC Server errors must provide single object argument.");const{code:code}=opts;if(!Number.isInteger(code)||code>-32005||code<-32099)throw new Error('"code" must be an integer such that: -32099 <= code <= -32005');return getEthJsonRpcError(code,opts)},invalidInput:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.invalidInput,arg),resourceNotFound:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.resourceNotFound,arg),resourceUnavailable:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.resourceUnavailable,arg),transactionRejected:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.transactionRejected,arg),methodNotSupported:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.methodNotSupported,arg),limitExceeded:arg=>getEthJsonRpcError(constants_1.standardErrorCodes.rpc.limitExceeded,arg)},provider:{userRejectedRequest:arg=>getEthProviderError(constants_1.standardErrorCodes.provider.userRejectedRequest,arg),unauthorized:arg=>getEthProviderError(constants_1.standardErrorCodes.provider.unauthorized,arg),unsupportedMethod:arg=>getEthProviderError(constants_1.standardErrorCodes.provider.unsupportedMethod,arg),disconnected:arg=>getEthProviderError(constants_1.standardErrorCodes.provider.disconnected,arg),chainDisconnected:arg=>getEthProviderError(constants_1.standardErrorCodes.provider.chainDisconnected,arg),unsupportedChain:arg=>getEthProviderError(constants_1.standardErrorCodes.provider.unsupportedChain,arg),custom:opts=>{if(!opts||"object"!=typeof opts||Array.isArray(opts))throw new Error("Ethereum Provider custom errors must provide single object argument.");const{code:code,message:message,data:data}=opts;if(!message||"string"!=typeof message)throw new Error('"message" must be a nonempty string');return new EthereumProviderError(code,message,data)}}};class EthereumRpcError extends Error{constructor(code,message,data){if(!Number.isInteger(code))throw new Error('"code" must be an integer.');if(!message||"string"!=typeof message)throw new Error('"message" must be a nonempty string.');super(message),this.code=code,void 0!==data&&(this.data=data)}}class EthereumProviderError extends EthereumRpcError{constructor(code,message,data){if(!isValidEthProviderCode(code))throw new Error('"code" must be an integer such that: 1000 <= code <= 4999');super(code,message,data)}}function isValidEthProviderCode(code){return Number.isInteger(code)&&code>=1e3&&code<=4999}

/***/ }),

/***/ 969630:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.standardErrors=exports.standardErrorCodes=exports.serializeError=exports.getMessageFromCode=exports.getErrorCode=void 0;const constants_1=__webpack_require__(968684);Object.defineProperty(exports, "standardErrorCodes", ({enumerable:!0,get:function(){return constants_1.standardErrorCodes}}));const errors_1=__webpack_require__(389182);Object.defineProperty(exports, "standardErrors", ({enumerable:!0,get:function(){return errors_1.standardErrors}}));const serialize_1=__webpack_require__(593899);Object.defineProperty(exports, "serializeError", ({enumerable:!0,get:function(){return serialize_1.serializeError}}));const utils_1=__webpack_require__(521064);Object.defineProperty(exports, "getErrorCode", ({enumerable:!0,get:function(){return utils_1.getErrorCode}})),Object.defineProperty(exports, "getMessageFromCode", ({enumerable:!0,get:function(){return utils_1.getMessageFromCode}}));

/***/ }),

/***/ 593899:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.serializeError=void 0;const Web3Response_1=__webpack_require__(720450),version_1=__webpack_require__(75111),constants_1=__webpack_require__(968684),utils_1=__webpack_require__(521064);function serializeError(error,requestOrMethod){const serialized=(0,utils_1.serialize)(getErrorObject(error),{shouldIncludeStack:!0}),docUrl=new URL("https://docs.cloud.coinbase.com/wallet-sdk/docs/errors");docUrl.searchParams.set("version",version_1.LIB_VERSION),docUrl.searchParams.set("code",serialized.code.toString());const method=getMethod(serialized.data,requestOrMethod);return method&&docUrl.searchParams.set("method",method),docUrl.searchParams.set("message",serialized.message),Object.assign(Object.assign({},serialized),{docUrl:docUrl.href})}function getErrorObject(error){return"string"==typeof error?{message:error,code:constants_1.standardErrorCodes.rpc.internal}:(0,Web3Response_1.isErrorResponse)(error)?Object.assign(Object.assign({},error),{message:error.errorMessage,code:error.errorCode,data:{method:error.method}}):error}function getMethod(serializedData,request){const methodInData=null==serializedData?void 0:serializedData.method;return methodInData||(void 0!==request?"string"==typeof request?request:Array.isArray(request)?request.length>0?request[0].method:void 0:request.method:void 0)}exports.serializeError=serializeError;

/***/ }),

/***/ 521064:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.serialize=exports.getErrorCode=exports.isValidCode=exports.getMessageFromCode=exports.JSON_RPC_SERVER_ERROR_MESSAGE=void 0;const constants_1=__webpack_require__(968684),FALLBACK_MESSAGE="Unspecified error message.";function getMessageFromCode(code,fallbackMessage=FALLBACK_MESSAGE){if(code&&Number.isInteger(code)){const codeString=code.toString();if(hasKey(constants_1.errorValues,codeString))return constants_1.errorValues[codeString].message;if(isJsonRpcServerError(code))return exports.JSON_RPC_SERVER_ERROR_MESSAGE}return fallbackMessage}function isValidCode(code){if(!Number.isInteger(code))return!1;const codeString=code.toString();return!!constants_1.errorValues[codeString]||!!isJsonRpcServerError(code)}function getErrorCode(error){var _a;return"number"==typeof error?error:isErrorWithCode(error)?null!==(_a=error.code)&&void 0!==_a?_a:error.errorCode:void 0}function isErrorWithCode(error){return"object"==typeof error&&null!==error&&("number"==typeof error.code||"number"==typeof error.errorCode)}function serialize(error,{shouldIncludeStack:shouldIncludeStack=!1}={}){const serialized={};if(error&&"object"==typeof error&&!Array.isArray(error)&&hasKey(error,"code")&&isValidCode(error.code)){const _error=error;serialized.code=_error.code,_error.message&&"string"==typeof _error.message?(serialized.message=_error.message,hasKey(_error,"data")&&(serialized.data=_error.data)):(serialized.message=getMessageFromCode(serialized.code),serialized.data={originalError:assignOriginalError(error)})}else serialized.code=constants_1.standardErrorCodes.rpc.internal,serialized.message=hasStringProperty(error,"message")?error.message:FALLBACK_MESSAGE,serialized.data={originalError:assignOriginalError(error)};return shouldIncludeStack&&(serialized.stack=hasStringProperty(error,"stack")?error.stack:void 0),serialized}function isJsonRpcServerError(code){return code>=-32099&&code<=-32e3}function assignOriginalError(error){return error&&"object"==typeof error&&!Array.isArray(error)?Object.assign({},error):error}function hasKey(obj,key){return Object.prototype.hasOwnProperty.call(obj,key)}function hasStringProperty(obj,prop){return"object"==typeof obj&&null!==obj&&prop in obj&&"string"==typeof obj[prop]}exports.JSON_RPC_SERVER_ERROR_MESSAGE="Unspecified server error.",exports.getMessageFromCode=getMessageFromCode,exports.isValidCode=isValidCode,exports.getErrorCode=getErrorCode,exports.serialize=serialize;

/***/ }),

/***/ 461277:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
function OpaqueType(){return value=>value}function IntNumber(num){return Math.floor(num)}var ProviderType;Object.defineProperty(exports, "__esModule", ({value:!0})),exports.ProviderType=exports.RegExpString=exports.IntNumber=exports.BigIntString=exports.AddressString=exports.HexString=exports.OpaqueType=void 0,exports.OpaqueType=OpaqueType,exports.HexString=OpaqueType(),exports.AddressString=OpaqueType(),exports.BigIntString=OpaqueType(),exports.IntNumber=IntNumber,exports.RegExpString=OpaqueType(),function(ProviderType){ProviderType.CoinbaseWallet="CoinbaseWallet",ProviderType.MetaMask="MetaMask",ProviderType.Unselected=""}(ProviderType||(exports.ProviderType=ProviderType={}));

/***/ }),

/***/ 267168:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.isMobileWeb=exports.getLocation=exports.isInIFrame=exports.createQrUrl=exports.getFavicon=exports.range=exports.isBigNumber=exports.ensureParsedJSONObject=exports.ensureBN=exports.ensureRegExpString=exports.ensureIntNumber=exports.ensureBuffer=exports.ensureAddressString=exports.ensureEvenLengthHexString=exports.ensureHexString=exports.isHexString=exports.prepend0x=exports.strip0x=exports.has0xPrefix=exports.hexStringFromIntNumber=exports.intNumberFromHexString=exports.bigIntStringFromBN=exports.hexStringFromBuffer=exports.hexStringToUint8Array=exports.uint8ArrayToHex=exports.randomBytesHex=void 0;const bn_js_1=__importDefault(__webpack_require__(315345)),error_1=__webpack_require__(969630),type_1=__webpack_require__(461277),INT_STRING_REGEX=/^[0-9]*$/,HEXADECIMAL_STRING_REGEX=/^[a-f0-9]*$/;function randomBytesHex(length){return uint8ArrayToHex(crypto.getRandomValues(new Uint8Array(length)))}function uint8ArrayToHex(value){return[...value].map((b=>b.toString(16).padStart(2,"0"))).join("")}function hexStringToUint8Array(hexString){return new Uint8Array(hexString.match(/.{1,2}/g).map((byte=>parseInt(byte,16))))}function hexStringFromBuffer(buf,includePrefix=!1){const hex=buf.toString("hex");return(0,type_1.HexString)(includePrefix?`0x${hex}`:hex)}function bigIntStringFromBN(bn){return(0,type_1.BigIntString)(bn.toString(10))}function intNumberFromHexString(hex){return(0,type_1.IntNumber)(new bn_js_1.default(ensureEvenLengthHexString(hex,!1),16).toNumber())}function hexStringFromIntNumber(num){return(0,type_1.HexString)(`0x${new bn_js_1.default(num).toString(16)}`)}function has0xPrefix(str){return str.startsWith("0x")||str.startsWith("0X")}function strip0x(hex){return has0xPrefix(hex)?hex.slice(2):hex}function prepend0x(hex){return has0xPrefix(hex)?`0x${hex.slice(2)}`:`0x${hex}`}function isHexString(hex){if("string"!=typeof hex)return!1;const s=strip0x(hex).toLowerCase();return HEXADECIMAL_STRING_REGEX.test(s)}function ensureHexString(hex,includePrefix=!1){if("string"==typeof hex){const s=strip0x(hex).toLowerCase();if(HEXADECIMAL_STRING_REGEX.test(s))return(0,type_1.HexString)(includePrefix?`0x${s}`:s)}throw error_1.standardErrors.rpc.invalidParams(`"${String(hex)}" is not a hexadecimal string`)}function ensureEvenLengthHexString(hex,includePrefix=!1){let h=ensureHexString(hex,!1);return h.length%2==1&&(h=(0,type_1.HexString)(`0${h}`)),includePrefix?(0,type_1.HexString)(`0x${h}`):h}function ensureAddressString(str){if("string"==typeof str){const s=strip0x(str).toLowerCase();if(isHexString(s)&&40===s.length)return(0,type_1.AddressString)(prepend0x(s))}throw error_1.standardErrors.rpc.invalidParams(`Invalid Ethereum address: ${String(str)}`)}function ensureBuffer(str){if(Buffer.isBuffer(str))return str;if("string"==typeof str){if(isHexString(str)){const s=ensureEvenLengthHexString(str,!1);return Buffer.from(s,"hex")}return Buffer.from(str,"utf8")}throw error_1.standardErrors.rpc.invalidParams(`Not binary data: ${String(str)}`)}function ensureIntNumber(num){if("number"==typeof num&&Number.isInteger(num))return(0,type_1.IntNumber)(num);if("string"==typeof num){if(INT_STRING_REGEX.test(num))return(0,type_1.IntNumber)(Number(num));if(isHexString(num))return(0,type_1.IntNumber)(new bn_js_1.default(ensureEvenLengthHexString(num,!1),16).toNumber())}throw error_1.standardErrors.rpc.invalidParams(`Not an integer: ${String(num)}`)}function ensureRegExpString(regExp){if(regExp instanceof RegExp)return(0,type_1.RegExpString)(regExp.toString());throw error_1.standardErrors.rpc.invalidParams(`Not a RegExp: ${String(regExp)}`)}function ensureBN(val){if(null!==val&&(bn_js_1.default.isBN(val)||isBigNumber(val)))return new bn_js_1.default(val.toString(10),10);if("number"==typeof val)return new bn_js_1.default(ensureIntNumber(val));if("string"==typeof val){if(INT_STRING_REGEX.test(val))return new bn_js_1.default(val,10);if(isHexString(val))return new bn_js_1.default(ensureEvenLengthHexString(val,!1),16)}throw error_1.standardErrors.rpc.invalidParams(`Not an integer: ${String(val)}`)}function ensureParsedJSONObject(val){if("string"==typeof val)return JSON.parse(val);if("object"==typeof val)return val;throw error_1.standardErrors.rpc.invalidParams(`Not a JSON string or an object: ${String(val)}`)}function isBigNumber(val){if(null==val||"function"!=typeof val.constructor)return!1;const{constructor:constructor}=val;return"function"==typeof constructor.config&&"number"==typeof constructor.EUCLID}function range(start,stop){return Array.from({length:stop-start},((_,i)=>start+i))}function getFavicon(){const el=document.querySelector('link[sizes="192x192"]')||document.querySelector('link[sizes="180x180"]')||document.querySelector('link[rel="icon"]')||document.querySelector('link[rel="shortcut icon"]'),{protocol:protocol,host:host}=document.location,href=el?el.getAttribute("href"):null;return!href||href.startsWith("javascript:")||href.startsWith("vbscript:")?null:href.startsWith("http://")||href.startsWith("https://")||href.startsWith("data:")?href:href.startsWith("//")?protocol+href:`${protocol}//${host}${href}`}function createQrUrl(sessionId,sessionSecret,serverUrl,isParentConnection,version,chainId){return`${serverUrl}/#/link?${new URLSearchParams({[isParentConnection?"parent-id":"id"]:sessionId,secret:sessionSecret,server:serverUrl,v:version,chainId:chainId.toString()}).toString()}`}function isInIFrame(){try{return null!==window.frameElement}catch(e){return!1}}function getLocation(){try{return isInIFrame()&&window.top?window.top.location:window.location}catch(e){return window.location}}function isMobileWeb(){var _a;return/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(null===(_a=null===window||void 0===window?void 0:window.navigator)||void 0===_a?void 0:_a.userAgent)}exports.randomBytesHex=randomBytesHex,exports.uint8ArrayToHex=uint8ArrayToHex,exports.hexStringToUint8Array=hexStringToUint8Array,exports.hexStringFromBuffer=hexStringFromBuffer,exports.bigIntStringFromBN=bigIntStringFromBN,exports.intNumberFromHexString=intNumberFromHexString,exports.hexStringFromIntNumber=hexStringFromIntNumber,exports.has0xPrefix=has0xPrefix,exports.strip0x=strip0x,exports.prepend0x=prepend0x,exports.isHexString=isHexString,exports.ensureHexString=ensureHexString,exports.ensureEvenLengthHexString=ensureEvenLengthHexString,exports.ensureAddressString=ensureAddressString,exports.ensureBuffer=ensureBuffer,exports.ensureIntNumber=ensureIntNumber,exports.ensureRegExpString=ensureRegExpString,exports.ensureBN=ensureBN,exports.ensureParsedJSONObject=ensureParsedJSONObject,exports.isBigNumber=isBigNumber,exports.range=range,exports.getFavicon=getFavicon,exports.createQrUrl=createQrUrl,exports.isInIFrame=isInIFrame,exports.getLocation=getLocation,exports.isMobileWeb=isMobileWeb;

/***/ }),

/***/ 57300:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.CoinbaseWalletProvider=exports.CoinbaseWalletSDK=void 0;const CoinbaseWalletSDK_1=__webpack_require__(617502),CoinbaseWalletProvider_1=__webpack_require__(516355);var CoinbaseWalletSDK_2=__webpack_require__(617502);Object.defineProperty(exports, "CoinbaseWalletSDK", ({enumerable:!0,get:function(){return CoinbaseWalletSDK_2.CoinbaseWalletSDK}}));var CoinbaseWalletProvider_2=__webpack_require__(516355);Object.defineProperty(exports, "CoinbaseWalletProvider", ({enumerable:!0,get:function(){return CoinbaseWalletProvider_2.CoinbaseWalletProvider}})),exports["default"]=CoinbaseWalletSDK_1.CoinbaseWalletSDK,"undefined"!=typeof window&&(window.CoinbaseWalletSDK=CoinbaseWalletSDK_1.CoinbaseWalletSDK,window.CoinbaseWalletProvider=CoinbaseWalletProvider_1.CoinbaseWalletProvider,window.WalletLink=CoinbaseWalletSDK_1.CoinbaseWalletSDK,window.WalletLinkProvider=CoinbaseWalletProvider_1.CoinbaseWalletProvider);

/***/ }),

/***/ 356493:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.Cipher=void 0;const util_1=__webpack_require__(267168);class Cipher{constructor(secret){this.secret=secret}async encrypt(plainText){const secret=this.secret;if(64!==secret.length)throw Error("secret must be 256 bits");const ivBytes=crypto.getRandomValues(new Uint8Array(12)),secretKey=await crypto.subtle.importKey("raw",(0,util_1.hexStringToUint8Array)(secret),{name:"aes-gcm"},!1,["encrypt","decrypt"]),enc=new TextEncoder,encryptedResult=await window.crypto.subtle.encrypt({name:"AES-GCM",iv:ivBytes},secretKey,enc.encode(plainText)),authTag=encryptedResult.slice(encryptedResult.byteLength-16),encryptedPlaintext=encryptedResult.slice(0,encryptedResult.byteLength-16),authTagBytes=new Uint8Array(authTag),encryptedPlaintextBytes=new Uint8Array(encryptedPlaintext),concatted=new Uint8Array([...ivBytes,...authTagBytes,...encryptedPlaintextBytes]);return(0,util_1.uint8ArrayToHex)(concatted)}async decrypt(cipherText){const secret=this.secret;if(64!==secret.length)throw Error("secret must be 256 bits");return new Promise(((resolve,reject)=>{!async function(){const secretKey=await crypto.subtle.importKey("raw",(0,util_1.hexStringToUint8Array)(secret),{name:"aes-gcm"},!1,["encrypt","decrypt"]),encrypted=(0,util_1.hexStringToUint8Array)(cipherText),ivBytes=encrypted.slice(0,12),authTagBytes=encrypted.slice(12,28),encryptedPlaintextBytes=encrypted.slice(28),concattedBytes=new Uint8Array([...encryptedPlaintextBytes,...authTagBytes]),algo={name:"AES-GCM",iv:new Uint8Array(ivBytes)};try{const decrypted=await window.crypto.subtle.decrypt(algo,secretKey,concattedBytes),decoder=new TextDecoder;resolve(decoder.decode(decrypted))}catch(err){reject(err)}}()}))}}exports.Cipher=Cipher;

/***/ }),

/***/ 354241:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.ScopedLocalStorage=void 0;class ScopedLocalStorage{constructor(scope){this.scope=scope}setItem(key,value){localStorage.setItem(this.scopedKey(key),value)}getItem(key){return localStorage.getItem(this.scopedKey(key))}removeItem(key){localStorage.removeItem(this.scopedKey(key))}clear(){const prefix=this.scopedKey(""),keysToRemove=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);"string"==typeof key&&key.startsWith(prefix)&&keysToRemove.push(key)}keysToRemove.forEach((key=>localStorage.removeItem(key)))}scopedKey(key){return`${this.scope}:${key}`}}exports.ScopedLocalStorage=ScopedLocalStorage;

/***/ }),

/***/ 723218:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]='@namespace svg "http://www.w3.org/2000/svg";.-cbwsdk-css-reset,.-cbwsdk-css-reset *{animation:none;animation-delay:0;animation-direction:normal;animation-duration:0;animation-fill-mode:none;animation-iteration-count:1;animation-name:none;animation-play-state:running;animation-timing-function:ease;backface-visibility:visible;background:0;background-attachment:scroll;background-clip:border-box;background-color:rgba(0,0,0,0);background-image:none;background-origin:padding-box;background-position:0 0;background-position-x:0;background-position-y:0;background-repeat:repeat;background-size:auto auto;border:0;border-style:none;border-width:medium;border-color:inherit;border-bottom:0;border-bottom-color:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom-style:none;border-bottom-width:medium;border-collapse:separate;border-image:none;border-left:0;border-left-color:inherit;border-left-style:none;border-left-width:medium;border-radius:0;border-right:0;border-right-color:inherit;border-right-style:none;border-right-width:medium;border-spacing:0;border-top:0;border-top-color:inherit;border-top-left-radius:0;border-top-right-radius:0;border-top-style:none;border-top-width:medium;box-shadow:none;box-sizing:border-box;caption-side:top;clear:none;clip:auto;color:inherit;columns:auto;column-count:auto;column-fill:balance;column-gap:normal;column-rule:medium none currentColor;column-rule-color:currentColor;column-rule-style:none;column-rule-width:none;column-span:1;column-width:auto;counter-increment:none;counter-reset:none;direction:ltr;empty-cells:show;float:none;font:normal;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,sans-serif;font-size:medium;font-style:normal;font-variant:normal;font-weight:normal;height:auto;hyphens:none;letter-spacing:normal;line-height:normal;list-style:none;list-style-image:none;list-style-position:outside;list-style-type:disc;margin:0;margin-bottom:0;margin-left:0;margin-right:0;margin-top:0;opacity:1;orphans:0;outline:0;outline-color:invert;outline-style:none;outline-width:medium;overflow:visible;overflow-x:visible;overflow-y:visible;padding:0;padding-bottom:0;padding-left:0;padding-right:0;padding-top:0;page-break-after:auto;page-break-before:auto;page-break-inside:auto;perspective:none;perspective-origin:50% 50%;pointer-events:auto;position:static;quotes:"\\201C" "\\201D" "\\2018" "\\2019";tab-size:8;table-layout:auto;text-align:inherit;text-align-last:auto;text-decoration:none;text-decoration-color:inherit;text-decoration-line:none;text-decoration-style:solid;text-indent:0;text-shadow:none;text-transform:none;transform:none;transform-style:flat;transition:none;transition-delay:0s;transition-duration:0s;transition-property:none;transition-timing-function:ease;unicode-bidi:normal;vertical-align:baseline;visibility:visible;white-space:normal;widows:0;word-spacing:normal;z-index:auto}.-cbwsdk-css-reset strong{font-weight:bold}.-cbwsdk-css-reset *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,sans-serif;line-height:1}.-cbwsdk-css-reset [class*=container]{margin:0;padding:0}.-cbwsdk-css-reset style{display:none}';

/***/ }),

/***/ 433515:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.injectCssReset=void 0;const cssReset_css_1=__importDefault(__webpack_require__(723218));function injectCssReset(){const styleEl=document.createElement("style");styleEl.type="text/css",styleEl.appendChild(document.createTextNode(cssReset_css_1.default)),document.documentElement.appendChild(styleEl)}exports.injectCssReset=injectCssReset;

/***/ }),

/***/ 516355:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.CoinbaseWalletProvider=void 0;const bn_js_1=__importDefault(__webpack_require__(315345)),eventemitter3_1=__webpack_require__(617870),error_1=__webpack_require__(969630),util_1=__webpack_require__(267168),MobileRelay_1=__webpack_require__(358772),RelayAbstract_1=__webpack_require__(723647),Session_1=__webpack_require__(526052),Web3Response_1=__webpack_require__(720450),eth_eip712_util_1=__importDefault(__webpack_require__(333077)),DiagnosticLogger_1=__webpack_require__(619001),FilterPolyfill_1=__webpack_require__(993014),SubscriptionManager_1=__webpack_require__(363412),DEFAULT_CHAIN_ID_KEY="DefaultChainId",DEFAULT_JSON_RPC_URL="DefaultJsonRpcUrl";class CoinbaseWalletProvider extends eventemitter3_1.EventEmitter{constructor(options){var _a,_b;super(),this._filterPolyfill=new FilterPolyfill_1.FilterPolyfill(this),this._subscriptionManager=new SubscriptionManager_1.SubscriptionManager(this),this._relay=null,this._addresses=[],this.hasMadeFirstChainChangedEmission=!1,this.setProviderInfo=this.setProviderInfo.bind(this),this.updateProviderInfo=this.updateProviderInfo.bind(this),this.getChainId=this.getChainId.bind(this),this.setAppInfo=this.setAppInfo.bind(this),this.enable=this.enable.bind(this),this.close=this.close.bind(this),this.send=this.send.bind(this),this.sendAsync=this.sendAsync.bind(this),this.request=this.request.bind(this),this._setAddresses=this._setAddresses.bind(this),this.scanQRCode=this.scanQRCode.bind(this),this.genericRequest=this.genericRequest.bind(this),this._chainIdFromOpts=options.chainId,this._jsonRpcUrlFromOpts=options.jsonRpcUrl,this._overrideIsMetaMask=options.overrideIsMetaMask,this._relayProvider=options.relayProvider,this._storage=options.storage,this._relayEventManager=options.relayEventManager,this.diagnostic=options.diagnosticLogger,this.reloadOnDisconnect=!0,this.isCoinbaseWallet=null===(_a=options.overrideIsCoinbaseWallet)||void 0===_a||_a,this.isCoinbaseBrowser=null!==(_b=options.overrideIsCoinbaseBrowser)&&void 0!==_b&&_b,this.qrUrl=options.qrUrl;const chainId=this.getChainId(),chainIdStr=(0,util_1.prepend0x)(chainId.toString(16));this.emit("connect",{chainIdStr:chainIdStr});const cachedAddresses=this._storage.getItem(RelayAbstract_1.LOCAL_STORAGE_ADDRESSES_KEY);if(cachedAddresses){const addresses=cachedAddresses.split(" ");""!==addresses[0]&&(this._addresses=addresses.map((address=>(0,util_1.ensureAddressString)(address))),this.emit("accountsChanged",addresses))}this._subscriptionManager.events.on("notification",(notification=>{this.emit("message",{type:notification.method,data:notification.params})})),this._isAuthorized()&&this.initializeRelay(),window.addEventListener("message",(event=>{var _a;if(event.origin===location.origin&&event.source===window&&"walletLinkMessage"===event.data.type&&"dappChainSwitched"===event.data.data.action){const _chainId=event.data.data.chainId,jsonRpcUrl=null!==(_a=event.data.data.jsonRpcUrl)&&void 0!==_a?_a:this.jsonRpcUrl;this.updateProviderInfo(jsonRpcUrl,Number(_chainId))}}))}get selectedAddress(){return this._addresses[0]||void 0}get networkVersion(){return this.getChainId().toString(10)}get chainId(){return(0,util_1.prepend0x)(this.getChainId().toString(16))}get isWalletLink(){return!0}get isMetaMask(){return this._overrideIsMetaMask}get host(){return this.jsonRpcUrl}get connected(){return!0}isConnected(){return!0}get jsonRpcUrl(){var _a;return null!==(_a=this._storage.getItem("DefaultJsonRpcUrl"))&&void 0!==_a?_a:this._jsonRpcUrlFromOpts}set jsonRpcUrl(value){this._storage.setItem("DefaultJsonRpcUrl",value)}disableReloadOnDisconnect(){this.reloadOnDisconnect=!1}setProviderInfo(jsonRpcUrl,chainId){this.isCoinbaseBrowser||(this._chainIdFromOpts=chainId,this._jsonRpcUrlFromOpts=jsonRpcUrl),this.updateProviderInfo(this.jsonRpcUrl,this.getChainId())}updateProviderInfo(jsonRpcUrl,chainId){this.jsonRpcUrl=jsonRpcUrl;const originalChainId=this.getChainId();this._storage.setItem("DefaultChainId",chainId.toString(10));!((0,util_1.ensureIntNumber)(chainId)!==originalChainId)&&this.hasMadeFirstChainChangedEmission||(this.emit("chainChanged",this.getChainId()),this.hasMadeFirstChainChangedEmission=!0)}async watchAsset(type,address,symbol,decimals,image,chainId){const relay=await this.initializeRelay(),result=await relay.watchAsset(type,address,symbol,decimals,image,null==chainId?void 0:chainId.toString()).promise;return!(0,Web3Response_1.isErrorResponse)(result)&&!!result.result}async addEthereumChain(chainId,rpcUrls,blockExplorerUrls,chainName,iconUrls,nativeCurrency){var _a,_b;if((0,util_1.ensureIntNumber)(chainId)===this.getChainId())return!1;const relay=await this.initializeRelay(),isWhitelistedNetworkOrStandalone=relay.inlineAddEthereumChain(chainId.toString());this._isAuthorized()||isWhitelistedNetworkOrStandalone||await relay.requestEthereumAccounts().promise;const res=await relay.addEthereumChain(chainId.toString(),rpcUrls,iconUrls,blockExplorerUrls,chainName,nativeCurrency).promise;return!(0,Web3Response_1.isErrorResponse)(res)&&(!0===(null===(_a=res.result)||void 0===_a?void 0:_a.isApproved)&&this.updateProviderInfo(rpcUrls[0],chainId),!0===(null===(_b=res.result)||void 0===_b?void 0:_b.isApproved))}async switchEthereumChain(chainId){const relay=await this.initializeRelay(),res=await relay.switchEthereumChain(chainId.toString(10),this.selectedAddress||void 0).promise;if((0,Web3Response_1.isErrorResponse)(res)){if(!res.errorCode)return;throw res.errorCode===error_1.standardErrorCodes.provider.unsupportedChain?error_1.standardErrors.provider.unsupportedChain():error_1.standardErrors.provider.custom({message:res.errorMessage,code:res.errorCode})}const switchResponse=res.result;switchResponse.isApproved&&switchResponse.rpcUrl.length>0&&this.updateProviderInfo(switchResponse.rpcUrl,chainId)}setAppInfo(appName,appLogoUrl){this.initializeRelay().then((relay=>relay.setAppInfo(appName,appLogoUrl)))}async enable(){var _a;return null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.ETH_ACCOUNTS_STATE,{method:"provider::enable",addresses_length:this._addresses.length,sessionIdHash:this._relay?Session_1.Session.hash(this._relay.session.id):void 0}),this._isAuthorized()?[...this._addresses]:await this.send("eth_requestAccounts")}async close(){(await this.initializeRelay()).resetAndReload()}send(requestOrMethod,callbackOrParams){try{const result=this._send(requestOrMethod,callbackOrParams);if(result instanceof Promise)return result.catch((error=>{throw(0,error_1.serializeError)(error,requestOrMethod)}))}catch(error){throw(0,error_1.serializeError)(error,requestOrMethod)}}_send(requestOrMethod,callbackOrParams){if("string"==typeof requestOrMethod){const request={jsonrpc:"2.0",id:0,method:requestOrMethod,params:Array.isArray(callbackOrParams)?callbackOrParams:void 0!==callbackOrParams?[callbackOrParams]:[]};return this._sendRequestAsync(request).then((res=>res.result))}if("function"==typeof callbackOrParams){const request=requestOrMethod,callback=callbackOrParams;return this._sendAsync(request,callback)}if(Array.isArray(requestOrMethod)){return requestOrMethod.map((r=>this._sendRequest(r)))}const req=requestOrMethod;return this._sendRequest(req)}async sendAsync(request,callback){try{return this._sendAsync(request,callback).catch((error=>{throw(0,error_1.serializeError)(error,request)}))}catch(error){return Promise.reject((0,error_1.serializeError)(error,request))}}async _sendAsync(request,callback){if("function"!=typeof callback)throw new Error("callback is required");if(Array.isArray(request)){const arrayCb=callback;return void this._sendMultipleRequestsAsync(request).then((responses=>arrayCb(null,responses))).catch((err=>arrayCb(err,null)))}const cb=callback;return this._sendRequestAsync(request).then((response=>cb(null,response))).catch((err=>cb(err,null)))}async request(args){try{return this._request(args).catch((error=>{throw(0,error_1.serializeError)(error,args.method)}))}catch(error){return Promise.reject((0,error_1.serializeError)(error,args.method))}}async _request(args){if(!args||"object"!=typeof args||Array.isArray(args))throw error_1.standardErrors.rpc.invalidRequest({message:"Expected a single, non-array, object argument.",data:args});const{method:method,params:params}=args;if("string"!=typeof method||0===method.length)throw error_1.standardErrors.rpc.invalidRequest({message:"'args.method' must be a non-empty string.",data:args});if(void 0!==params&&!Array.isArray(params)&&("object"!=typeof params||null===params))throw error_1.standardErrors.rpc.invalidRequest({message:"'args.params' must be an object or array if provided.",data:args});const newParams=void 0===params?[]:params,id=this._relayEventManager.makeRequestId();return(await this._sendRequestAsync({method:method,params:newParams,jsonrpc:"2.0",id:id})).result}async scanQRCode(match){const relay=await this.initializeRelay(),res=await relay.scanQRCode((0,util_1.ensureRegExpString)(match)).promise;if((0,Web3Response_1.isErrorResponse)(res))throw(0,error_1.serializeError)(res.errorMessage,"scanQRCode");if("string"!=typeof res.result)throw(0,error_1.serializeError)("result was not a string","scanQRCode");return res.result}async genericRequest(data,action){const relay=await this.initializeRelay(),res=await relay.genericRequest(data,action).promise;if((0,Web3Response_1.isErrorResponse)(res))throw(0,error_1.serializeError)(res.errorMessage,"generic");if("string"!=typeof res.result)throw(0,error_1.serializeError)("result was not a string","generic");return res.result}async connectAndSignIn(params){var _a;let res;null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.ETH_ACCOUNTS_STATE,{method:"provider::connectAndSignIn",sessionIdHash:this._relay?Session_1.Session.hash(this._relay.session.id):void 0});try{const relay=await this.initializeRelay();if(!(relay instanceof MobileRelay_1.MobileRelay))throw new Error("connectAndSignIn is only supported on mobile");if(res=await relay.connectAndSignIn(params).promise,(0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage)}catch(err){if("string"==typeof err.message&&err.message.match(/(denied|rejected)/i))throw error_1.standardErrors.provider.userRejectedRequest("User denied account authorization");throw err}if(!res.result)throw new Error("accounts received is empty");const{accounts:accounts}=res.result;return this._setAddresses(accounts),this.isCoinbaseBrowser||await this.switchEthereumChain(this.getChainId()),res.result}async selectProvider(providerOptions){const relay=await this.initializeRelay(),res=await relay.selectProvider(providerOptions).promise;if((0,Web3Response_1.isErrorResponse)(res))throw(0,error_1.serializeError)(res.errorMessage,"selectProvider");if("string"!=typeof res.result)throw(0,error_1.serializeError)("result was not a string","selectProvider");return res.result}supportsSubscriptions(){return!1}subscribe(){throw new Error("Subscriptions are not supported")}unsubscribe(){throw new Error("Subscriptions are not supported")}disconnect(){return!0}_sendRequest(request){const response={jsonrpc:"2.0",id:request.id},{method:method}=request;if(response.result=this._handleSynchronousMethods(request),void 0===response.result)throw new Error(`Coinbase Wallet does not support calling ${method} synchronously without a callback. Please provide a callback parameter to call ${method} asynchronously.`);return response}_setAddresses(addresses,_){if(!Array.isArray(addresses))throw new Error("addresses is not an array");const newAddresses=addresses.map((address=>(0,util_1.ensureAddressString)(address)));JSON.stringify(newAddresses)!==JSON.stringify(this._addresses)&&(this._addresses=newAddresses,this.emit("accountsChanged",this._addresses),this._storage.setItem(RelayAbstract_1.LOCAL_STORAGE_ADDRESSES_KEY,newAddresses.join(" ")))}_sendRequestAsync(request){return new Promise(((resolve,reject)=>{try{const syncResult=this._handleSynchronousMethods(request);if(void 0!==syncResult)return resolve({jsonrpc:"2.0",id:request.id,result:syncResult});const filterPromise=this._handleAsynchronousFilterMethods(request);if(void 0!==filterPromise)return void filterPromise.then((res=>resolve(Object.assign(Object.assign({},res),{id:request.id})))).catch((err=>reject(err)));const subscriptionPromise=this._handleSubscriptionMethods(request);if(void 0!==subscriptionPromise)return void subscriptionPromise.then((res=>resolve({jsonrpc:"2.0",id:request.id,result:res.result}))).catch((err=>reject(err)))}catch(err){return reject(err)}this._handleAsynchronousMethods(request).then((res=>res&&resolve(Object.assign(Object.assign({},res),{id:request.id})))).catch((err=>reject(err)))}))}_sendMultipleRequestsAsync(requests){return Promise.all(requests.map((r=>this._sendRequestAsync(r))))}_handleSynchronousMethods(request){const{method:method}=request,params=request.params||[];switch(method){case"eth_accounts":return this._eth_accounts();case"eth_coinbase":return this._eth_coinbase();case"eth_uninstallFilter":return this._eth_uninstallFilter(params);case"net_version":return this._net_version();case"eth_chainId":return this._eth_chainId();default:return}}async _handleAsynchronousMethods(request){const{method:method}=request,params=request.params||[];switch(method){case"eth_requestAccounts":return this._eth_requestAccounts();case"eth_sign":return this._eth_sign(params);case"eth_ecRecover":return this._eth_ecRecover(params);case"personal_sign":return this._personal_sign(params);case"personal_ecRecover":return this._personal_ecRecover(params);case"eth_signTransaction":return this._eth_signTransaction(params);case"eth_sendRawTransaction":return this._eth_sendRawTransaction(params);case"eth_sendTransaction":return this._eth_sendTransaction(params);case"eth_signTypedData_v1":return this._eth_signTypedData_v1(params);case"eth_signTypedData_v2":return this._throwUnsupportedMethodError();case"eth_signTypedData_v3":return this._eth_signTypedData_v3(params);case"eth_signTypedData_v4":case"eth_signTypedData":return this._eth_signTypedData_v4(params);case"cbWallet_arbitrary":return this._cbwallet_arbitrary(params);case"wallet_addEthereumChain":return this._wallet_addEthereumChain(params);case"wallet_switchEthereumChain":return this._wallet_switchEthereumChain(params);case"wallet_watchAsset":return this._wallet_watchAsset(params)}return(await this.initializeRelay()).makeEthereumJSONRPCRequest(request,this.jsonRpcUrl).catch((err=>{var _a;throw err.code!==error_1.standardErrorCodes.rpc.methodNotFound&&err.code!==error_1.standardErrorCodes.rpc.methodNotSupported||null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.METHOD_NOT_IMPLEMENTED,{method:request.method,sessionIdHash:this._relay?Session_1.Session.hash(this._relay.session.id):void 0}),err}))}_handleAsynchronousFilterMethods(request){const{method:method}=request,params=request.params||[];switch(method){case"eth_newFilter":return this._eth_newFilter(params);case"eth_newBlockFilter":return this._eth_newBlockFilter();case"eth_newPendingTransactionFilter":return this._eth_newPendingTransactionFilter();case"eth_getFilterChanges":return this._eth_getFilterChanges(params);case"eth_getFilterLogs":return this._eth_getFilterLogs(params)}}_handleSubscriptionMethods(request){switch(request.method){case"eth_subscribe":case"eth_unsubscribe":return this._subscriptionManager.handleRequest(request)}}_isKnownAddress(addressString){try{const addressStr=(0,util_1.ensureAddressString)(addressString);return this._addresses.map((address=>(0,util_1.ensureAddressString)(address))).includes(addressStr)}catch(_a){}return!1}_ensureKnownAddress(addressString){var _a;if(!this._isKnownAddress(addressString))throw null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.UNKNOWN_ADDRESS_ENCOUNTERED),new Error("Unknown Ethereum address")}_prepareTransactionParams(tx){const fromAddress=tx.from?(0,util_1.ensureAddressString)(tx.from):this.selectedAddress;if(!fromAddress)throw new Error("Ethereum address is unavailable");this._ensureKnownAddress(fromAddress);return{fromAddress:fromAddress,toAddress:tx.to?(0,util_1.ensureAddressString)(tx.to):null,weiValue:null!=tx.value?(0,util_1.ensureBN)(tx.value):new bn_js_1.default(0),data:tx.data?(0,util_1.ensureBuffer)(tx.data):Buffer.alloc(0),nonce:null!=tx.nonce?(0,util_1.ensureIntNumber)(tx.nonce):null,gasPriceInWei:null!=tx.gasPrice?(0,util_1.ensureBN)(tx.gasPrice):null,maxFeePerGas:null!=tx.maxFeePerGas?(0,util_1.ensureBN)(tx.maxFeePerGas):null,maxPriorityFeePerGas:null!=tx.maxPriorityFeePerGas?(0,util_1.ensureBN)(tx.maxPriorityFeePerGas):null,gasLimit:null!=tx.gas?(0,util_1.ensureBN)(tx.gas):null,chainId:tx.chainId?(0,util_1.ensureIntNumber)(tx.chainId):this.getChainId()}}_isAuthorized(){return this._addresses.length>0}_requireAuthorization(){if(!this._isAuthorized())throw error_1.standardErrors.provider.unauthorized({})}_throwUnsupportedMethodError(){throw error_1.standardErrors.provider.unsupportedMethod({})}async _signEthereumMessage(message,address,addPrefix,typedDataJson){this._ensureKnownAddress(address);try{const relay=await this.initializeRelay(),res=await relay.signEthereumMessage(message,address,addPrefix,typedDataJson).promise;if((0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage);return{jsonrpc:"2.0",id:0,result:res.result}}catch(err){if("string"==typeof err.message&&err.message.match(/(denied|rejected)/i))throw error_1.standardErrors.provider.userRejectedRequest("User denied message signature");throw err}}async _ethereumAddressFromSignedMessage(message,signature,addPrefix){const relay=await this.initializeRelay(),res=await relay.ethereumAddressFromSignedMessage(message,signature,addPrefix).promise;if((0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage);return{jsonrpc:"2.0",id:0,result:res.result}}_eth_accounts(){return[...this._addresses]}_eth_coinbase(){return this.selectedAddress||null}_net_version(){return this.getChainId().toString(10)}_eth_chainId(){return(0,util_1.hexStringFromIntNumber)(this.getChainId())}getChainId(){const chainIdStr=this._storage.getItem("DefaultChainId");if(!chainIdStr)return(0,util_1.ensureIntNumber)(this._chainIdFromOpts);const chainId=parseInt(chainIdStr,10);return(0,util_1.ensureIntNumber)(chainId)}async _eth_requestAccounts(){var _a;if(null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.ETH_ACCOUNTS_STATE,{method:"provider::_eth_requestAccounts",addresses_length:this._addresses.length,sessionIdHash:this._relay?Session_1.Session.hash(this._relay.session.id):void 0}),this._isAuthorized())return Promise.resolve({jsonrpc:"2.0",id:0,result:this._addresses});let res;try{const relay=await this.initializeRelay();if(res=await relay.requestEthereumAccounts().promise,(0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage)}catch(err){if("string"==typeof err.message&&err.message.match(/(denied|rejected)/i))throw error_1.standardErrors.provider.userRejectedRequest("User denied account authorization");throw err}if(!res.result)throw new Error("accounts received is empty");return this._setAddresses(res.result),this.isCoinbaseBrowser||await this.switchEthereumChain(this.getChainId()),{jsonrpc:"2.0",id:0,result:this._addresses}}_eth_sign(params){this._requireAuthorization();const address=(0,util_1.ensureAddressString)(params[0]),message=(0,util_1.ensureBuffer)(params[1]);return this._signEthereumMessage(message,address,!1)}_eth_ecRecover(params){const message=(0,util_1.ensureBuffer)(params[0]),signature=(0,util_1.ensureBuffer)(params[1]);return this._ethereumAddressFromSignedMessage(message,signature,!1)}_personal_sign(params){this._requireAuthorization();const message=(0,util_1.ensureBuffer)(params[0]),address=(0,util_1.ensureAddressString)(params[1]);return this._signEthereumMessage(message,address,!0)}_personal_ecRecover(params){const message=(0,util_1.ensureBuffer)(params[0]),signature=(0,util_1.ensureBuffer)(params[1]);return this._ethereumAddressFromSignedMessage(message,signature,!0)}async _eth_signTransaction(params){this._requireAuthorization();const tx=this._prepareTransactionParams(params[0]||{});try{const relay=await this.initializeRelay(),res=await relay.signEthereumTransaction(tx).promise;if((0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage);return{jsonrpc:"2.0",id:0,result:res.result}}catch(err){if("string"==typeof err.message&&err.message.match(/(denied|rejected)/i))throw error_1.standardErrors.provider.userRejectedRequest("User denied transaction signature");throw err}}async _eth_sendRawTransaction(params){const signedTransaction=(0,util_1.ensureBuffer)(params[0]),relay=await this.initializeRelay(),res=await relay.submitEthereumTransaction(signedTransaction,this.getChainId()).promise;if((0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage);return{jsonrpc:"2.0",id:0,result:res.result}}async _eth_sendTransaction(params){this._requireAuthorization();const tx=this._prepareTransactionParams(params[0]||{});try{const relay=await this.initializeRelay(),res=await relay.signAndSubmitEthereumTransaction(tx).promise;if((0,Web3Response_1.isErrorResponse)(res))throw new Error(res.errorMessage);return{jsonrpc:"2.0",id:0,result:res.result}}catch(err){if("string"==typeof err.message&&err.message.match(/(denied|rejected)/i))throw error_1.standardErrors.provider.userRejectedRequest("User denied transaction signature");throw err}}async _eth_signTypedData_v1(params){this._requireAuthorization();const typedData=(0,util_1.ensureParsedJSONObject)(params[0]),address=(0,util_1.ensureAddressString)(params[1]);this._ensureKnownAddress(address);const message=eth_eip712_util_1.default.hashForSignTypedDataLegacy({data:typedData}),typedDataJSON=JSON.stringify(typedData,null,2);return this._signEthereumMessage(message,address,!1,typedDataJSON)}async _eth_signTypedData_v3(params){this._requireAuthorization();const address=(0,util_1.ensureAddressString)(params[0]),typedData=(0,util_1.ensureParsedJSONObject)(params[1]);this._ensureKnownAddress(address);const message=eth_eip712_util_1.default.hashForSignTypedData_v3({data:typedData}),typedDataJSON=JSON.stringify(typedData,null,2);return this._signEthereumMessage(message,address,!1,typedDataJSON)}async _eth_signTypedData_v4(params){this._requireAuthorization();const address=(0,util_1.ensureAddressString)(params[0]),typedData=(0,util_1.ensureParsedJSONObject)(params[1]);this._ensureKnownAddress(address);const message=eth_eip712_util_1.default.hashForSignTypedData_v4({data:typedData}),typedDataJSON=JSON.stringify(typedData,null,2);return this._signEthereumMessage(message,address,!1,typedDataJSON)}async _cbwallet_arbitrary(params){const action=params[0],data=params[1];if("string"!=typeof data)throw new Error("parameter must be a string");if("object"!=typeof action||null===action)throw new Error("parameter must be an object");return{jsonrpc:"2.0",id:0,result:await this.genericRequest(action,data)}}async _wallet_addEthereumChain(params){var _a,_b,_c,_d;const request=params[0];if(0===(null===(_a=request.rpcUrls)||void 0===_a?void 0:_a.length))return{jsonrpc:"2.0",id:0,error:{code:2,message:"please pass in at least 1 rpcUrl"}};if(!request.chainName||""===request.chainName.trim())throw error_1.standardErrors.rpc.invalidParams("chainName is a required field");if(!request.nativeCurrency)throw error_1.standardErrors.rpc.invalidParams("nativeCurrency is a required field");const chainIdNumber=parseInt(request.chainId,16);return await this.addEthereumChain(chainIdNumber,null!==(_b=request.rpcUrls)&&void 0!==_b?_b:[],null!==(_c=request.blockExplorerUrls)&&void 0!==_c?_c:[],request.chainName,null!==(_d=request.iconUrls)&&void 0!==_d?_d:[],request.nativeCurrency)?{jsonrpc:"2.0",id:0,result:null}:{jsonrpc:"2.0",id:0,error:{code:2,message:"unable to add ethereum chain"}}}async _wallet_switchEthereumChain(params){const request=params[0];return await this.switchEthereumChain(parseInt(request.chainId,16)),{jsonrpc:"2.0",id:0,result:null}}async _wallet_watchAsset(params){const request=Array.isArray(params)?params[0]:params;if(!request.type)throw error_1.standardErrors.rpc.invalidParams("Type is required");if("ERC20"!==(null==request?void 0:request.type))throw error_1.standardErrors.rpc.invalidParams(`Asset of type '${request.type}' is not supported`);if(!(null==request?void 0:request.options))throw error_1.standardErrors.rpc.invalidParams("Options are required");if(!(null==request?void 0:request.options.address))throw error_1.standardErrors.rpc.invalidParams("Address is required");const chainId=this.getChainId(),{address:address,symbol:symbol,image:image,decimals:decimals}=request.options;return{jsonrpc:"2.0",id:0,result:await this.watchAsset(request.type,address,symbol,decimals,image,chainId)}}_eth_uninstallFilter(params){const filterId=(0,util_1.ensureHexString)(params[0]);return this._filterPolyfill.uninstallFilter(filterId)}async _eth_newFilter(params){const param=params[0];return{jsonrpc:"2.0",id:0,result:await this._filterPolyfill.newFilter(param)}}async _eth_newBlockFilter(){return{jsonrpc:"2.0",id:0,result:await this._filterPolyfill.newBlockFilter()}}async _eth_newPendingTransactionFilter(){return{jsonrpc:"2.0",id:0,result:await this._filterPolyfill.newPendingTransactionFilter()}}_eth_getFilterChanges(params){const filterId=(0,util_1.ensureHexString)(params[0]);return this._filterPolyfill.getFilterChanges(filterId)}_eth_getFilterLogs(params){const filterId=(0,util_1.ensureHexString)(params[0]);return this._filterPolyfill.getFilterLogs(filterId)}initializeRelay(){return this._relay?Promise.resolve(this._relay):this._relayProvider().then((relay=>(relay.setAccountsCallback(((accounts,isDisconnect)=>this._setAddresses(accounts,isDisconnect))),relay.setChainCallback(((chainId,jsonRpcUrl)=>{this.updateProviderInfo(jsonRpcUrl,parseInt(chainId,10))})),relay.setDappDefaultChainCallback(this._chainIdFromOpts),this._relay=relay,relay)))}}exports.CoinbaseWalletProvider=CoinbaseWalletProvider;

/***/ }),

/***/ 619001:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.EVENTS=void 0,exports.EVENTS={STARTED_CONNECTING:"walletlink_sdk.started.connecting",CONNECTED_STATE_CHANGE:"walletlink_sdk.connected",DISCONNECTED:"walletlink_sdk.disconnected",METADATA_DESTROYED:"walletlink_sdk_metadata_destroyed",LINKED:"walletlink_sdk.linked",FAILURE:"walletlink_sdk.generic_failure",SESSION_CONFIG_RECEIVED:"walletlink_sdk.session_config_event_received",ETH_ACCOUNTS_STATE:"walletlink_sdk.eth_accounts_state",SESSION_STATE_CHANGE:"walletlink_sdk.session_state_change",UNLINKED_ERROR_STATE:"walletlink_sdk.unlinked_error_state",SKIPPED_CLEARING_SESSION:"walletlink_sdk.skipped_clearing_session",GENERAL_ERROR:"walletlink_sdk.general_error",WEB3_REQUEST:"walletlink_sdk.web3.request",WEB3_REQUEST_PUBLISHED:"walletlink_sdk.web3.request_published",WEB3_RESPONSE:"walletlink_sdk.web3.response",METHOD_NOT_IMPLEMENTED:"walletlink_sdk.method_not_implemented",UNKNOWN_ADDRESS_ENCOUNTERED:"walletlink_sdk.unknown_address_encountered"};

/***/ }),

/***/ 993014:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.filterFromParam=exports.FilterPolyfill=void 0;const type_1=__webpack_require__(461277),util_1=__webpack_require__(267168),TIMEOUT=3e5,JSONRPC_TEMPLATE={jsonrpc:"2.0",id:0};class FilterPolyfill{constructor(provider){this.logFilters=new Map,this.blockFilters=new Set,this.pendingTransactionFilters=new Set,this.cursors=new Map,this.timeouts=new Map,this.nextFilterId=(0,type_1.IntNumber)(1),this.REQUEST_THROTTLE_INTERVAL=1e3,this.lastFetchTimestamp=new Date(0),this.resolvers=[],this.provider=provider}async newFilter(param){const filter=filterFromParam(param),id=this.makeFilterId(),cursor=await this.setInitialCursorPosition(id,filter.fromBlock);return console.info(`Installing new log filter(${id}):`,filter,"initial cursor position:",cursor),this.logFilters.set(id,filter),this.setFilterTimeout(id),(0,util_1.hexStringFromIntNumber)(id)}async newBlockFilter(){const id=this.makeFilterId(),cursor=await this.setInitialCursorPosition(id,"latest");return console.info(`Installing new block filter (${id}) with initial cursor position:`,cursor),this.blockFilters.add(id),this.setFilterTimeout(id),(0,util_1.hexStringFromIntNumber)(id)}async newPendingTransactionFilter(){const id=this.makeFilterId(),cursor=await this.setInitialCursorPosition(id,"latest");return console.info(`Installing new block filter (${id}) with initial cursor position:`,cursor),this.pendingTransactionFilters.add(id),this.setFilterTimeout(id),(0,util_1.hexStringFromIntNumber)(id)}uninstallFilter(filterId){const id=(0,util_1.intNumberFromHexString)(filterId);return console.info(`Uninstalling filter (${id})`),this.deleteFilter(id),!0}getFilterChanges(filterId){const id=(0,util_1.intNumberFromHexString)(filterId);return this.timeouts.has(id)&&this.setFilterTimeout(id),this.logFilters.has(id)?this.getLogFilterChanges(id):this.blockFilters.has(id)?this.getBlockFilterChanges(id):this.pendingTransactionFilters.has(id)?this.getPendingTransactionFilterChanges(id):Promise.resolve(filterNotFoundError())}async getFilterLogs(filterId){const id=(0,util_1.intNumberFromHexString)(filterId),filter=this.logFilters.get(id);return filter?this.sendAsyncPromise(Object.assign(Object.assign({},JSONRPC_TEMPLATE),{method:"eth_getLogs",params:[paramFromFilter(filter)]})):filterNotFoundError()}makeFilterId(){return(0,type_1.IntNumber)(++this.nextFilterId)}sendAsyncPromise(request){return new Promise(((resolve,reject)=>{this.provider.sendAsync(request,((err,response)=>err?reject(err):Array.isArray(response)||null==response?reject(new Error(`unexpected response received: ${JSON.stringify(response)}`)):void resolve(response)))}))}deleteFilter(id){console.info(`Deleting filter (${id})`),this.logFilters.delete(id),this.blockFilters.delete(id),this.pendingTransactionFilters.delete(id),this.cursors.delete(id),this.timeouts.delete(id)}async getLogFilterChanges(id){const filter=this.logFilters.get(id),cursorPosition=this.cursors.get(id);if(!cursorPosition||!filter)return filterNotFoundError();const currentBlockHeight=await this.getCurrentBlockHeight(),toBlock="latest"===filter.toBlock?currentBlockHeight:filter.toBlock;if(cursorPosition>currentBlockHeight)return emptyResult();if(cursorPosition>Number(filter.toBlock))return emptyResult();console.info(`Fetching logs from ${cursorPosition} to ${toBlock} for filter ${id}`);const response=await this.sendAsyncPromise(Object.assign(Object.assign({},JSONRPC_TEMPLATE),{method:"eth_getLogs",params:[paramFromFilter(Object.assign(Object.assign({},filter),{fromBlock:cursorPosition,toBlock:toBlock}))]}));if(Array.isArray(response.result)){const blocks=response.result.map((log=>(0,util_1.intNumberFromHexString)(log.blockNumber||"0x0"))),highestBlock=Math.max(...blocks);if(highestBlock&&highestBlock>cursorPosition){const newCursorPosition=(0,type_1.IntNumber)(highestBlock+1);console.info(`Moving cursor position for filter (${id}) from ${cursorPosition} to ${newCursorPosition}`),this.cursors.set(id,newCursorPosition)}}return response}async getBlockFilterChanges(id){const cursorPosition=this.cursors.get(id);if(!cursorPosition)return filterNotFoundError();const currentBlockHeight=await this.getCurrentBlockHeight();if(cursorPosition>currentBlockHeight)return emptyResult();console.info(`Fetching blocks from ${cursorPosition} to ${currentBlockHeight} for filter (${id})`);const blocks=(await Promise.all((0,util_1.range)(cursorPosition,currentBlockHeight+1).map((i=>this.getBlockHashByNumber((0,type_1.IntNumber)(i)))))).filter((hash=>!!hash)),newCursorPosition=(0,type_1.IntNumber)(cursorPosition+blocks.length);return console.info(`Moving cursor position for filter (${id}) from ${cursorPosition} to ${newCursorPosition}`),this.cursors.set(id,newCursorPosition),Object.assign(Object.assign({},JSONRPC_TEMPLATE),{result:blocks})}async getPendingTransactionFilterChanges(_id){return Promise.resolve(emptyResult())}async setInitialCursorPosition(id,startBlock){const currentBlockHeight=await this.getCurrentBlockHeight(),initialCursorPosition="number"==typeof startBlock&&startBlock>currentBlockHeight?startBlock:currentBlockHeight;return this.cursors.set(id,initialCursorPosition),initialCursorPosition}setFilterTimeout(id){const existing=this.timeouts.get(id);existing&&window.clearTimeout(existing);const timeout=window.setTimeout((()=>{console.info(`Filter (${id}) timed out`),this.deleteFilter(id)}),3e5);this.timeouts.set(id,timeout)}async getCurrentBlockHeight(){const now=new Date;if(now.getTime()-this.lastFetchTimestamp.getTime()>this.REQUEST_THROTTLE_INTERVAL){this.lastFetchTimestamp=now;const height=await this._getCurrentBlockHeight();this.currentBlockHeight=height,this.resolvers.forEach((resolve=>resolve(height))),this.resolvers=[]}return this.currentBlockHeight?this.currentBlockHeight:new Promise((resolve=>this.resolvers.push(resolve)))}async _getCurrentBlockHeight(){const{result:result}=await this.sendAsyncPromise(Object.assign(Object.assign({},JSONRPC_TEMPLATE),{method:"eth_blockNumber",params:[]}));return(0,util_1.intNumberFromHexString)((0,util_1.ensureHexString)(result))}async getBlockHashByNumber(blockNumber){const response=await this.sendAsyncPromise(Object.assign(Object.assign({},JSONRPC_TEMPLATE),{method:"eth_getBlockByNumber",params:[(0,util_1.hexStringFromIntNumber)(blockNumber),!1]}));return response.result&&"string"==typeof response.result.hash?(0,util_1.ensureHexString)(response.result.hash):null}}function filterFromParam(param){return{fromBlock:intBlockHeightFromHexBlockHeight(param.fromBlock),toBlock:intBlockHeightFromHexBlockHeight(param.toBlock),addresses:void 0===param.address?null:Array.isArray(param.address)?param.address:[param.address],topics:param.topics||[]}}function paramFromFilter(filter){const param={fromBlock:hexBlockHeightFromIntBlockHeight(filter.fromBlock),toBlock:hexBlockHeightFromIntBlockHeight(filter.toBlock),topics:filter.topics};return null!==filter.addresses&&(param.address=filter.addresses),param}function intBlockHeightFromHexBlockHeight(value){if(void 0===value||"latest"===value||"pending"===value)return"latest";if("earliest"===value)return(0,type_1.IntNumber)(0);if((0,util_1.isHexString)(value))return(0,util_1.intNumberFromHexString)(value);throw new Error(`Invalid block option: ${String(value)}`)}function hexBlockHeightFromIntBlockHeight(value){return"latest"===value?value:(0,util_1.hexStringFromIntNumber)(value)}function filterNotFoundError(){return Object.assign(Object.assign({},JSONRPC_TEMPLATE),{error:{code:-32e3,message:"filter not found"}})}function emptyResult(){return Object.assign(Object.assign({},JSONRPC_TEMPLATE),{result:[]})}exports.FilterPolyfill=FilterPolyfill,exports.filterFromParam=filterFromParam;

/***/ }),

/***/ 363412:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.SubscriptionManager=void 0;const eth_block_tracker_1=__webpack_require__(874783),createSubscriptionManager=__webpack_require__(68109),noop=()=>{};class SubscriptionManager{constructor(provider){const blockTracker=new eth_block_tracker_1.PollingBlockTracker({provider:provider,pollingInterval:15e3,setSkipCacheFlag:!0}),{events:events,middleware:middleware}=createSubscriptionManager({blockTracker:blockTracker,provider:provider});this.events=events,this.subscriptionMiddleware=middleware}async handleRequest(request){const result={};return await this.subscriptionMiddleware(request,result,noop,noop),result}destroy(){this.subscriptionMiddleware.destroy()}}exports.SubscriptionManager=SubscriptionManager;

/***/ }),

/***/ 723647:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.RelayAbstract=exports.APP_VERSION_KEY=exports.LOCAL_STORAGE_ADDRESSES_KEY=exports.WALLET_USER_NAME_KEY=void 0;const error_1=__webpack_require__(969630);exports.WALLET_USER_NAME_KEY="walletUsername",exports.LOCAL_STORAGE_ADDRESSES_KEY="Addresses",exports.APP_VERSION_KEY="AppVersion";class RelayAbstract{async makeEthereumJSONRPCRequest(request,jsonRpcUrl){if(!jsonRpcUrl)throw new Error("Error: No jsonRpcUrl provided");return window.fetch(jsonRpcUrl,{method:"POST",body:JSON.stringify(request),mode:"cors",headers:{"Content-Type":"application/json"}}).then((res=>res.json())).then((json=>{if(!json)throw error_1.standardErrors.rpc.parse({});const response=json,{error:error}=response;if(error)throw(0,error_1.serializeError)(error,request.method);return response}))}}exports.RelayAbstract=RelayAbstract;

/***/ }),

/***/ 822949:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.RelayEventManager=void 0;const util_1=__webpack_require__(267168);class RelayEventManager{constructor(){this._nextRequestId=0,this.callbacks=new Map}makeRequestId(){this._nextRequestId=(this._nextRequestId+1)%2147483647;const id=this._nextRequestId,idStr=(0,util_1.prepend0x)(id.toString(16));return this.callbacks.get(idStr)&&this.callbacks.delete(idStr),id}}exports.RelayEventManager=RelayEventManager;

/***/ }),

/***/ 526052:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.Session=void 0;const sha_js_1=__webpack_require__(409155),util_1=__webpack_require__(267168),STORAGE_KEY_SESSION_ID="session:id",STORAGE_KEY_SESSION_SECRET="session:secret",STORAGE_KEY_SESSION_LINKED="session:linked";class Session{constructor(storage,id,secret,linked){this._storage=storage,this._id=id||(0,util_1.randomBytesHex)(16),this._secret=secret||(0,util_1.randomBytesHex)(32),this._key=(new sha_js_1.sha256).update(`${this._id}, ${this._secret} WalletLink`).digest("hex"),this._linked=!!linked}static load(storage){const id=storage.getItem("session:id"),linked=storage.getItem("session:linked"),secret=storage.getItem("session:secret");return id&&secret?new Session(storage,id,secret,"1"===linked):null}static hash(sessionId){return(new sha_js_1.sha256).update(sessionId).digest("hex")}get id(){return this._id}get secret(){return this._secret}get key(){return this._key}get linked(){return this._linked}set linked(val){this._linked=val,this.persistLinked()}save(){return this._storage.setItem("session:id",this._id),this._storage.setItem("session:secret",this._secret),this.persistLinked(),this}persistLinked(){this._storage.setItem("session:linked",this._linked?"1":"0")}}exports.Session=Session;

/***/ }),

/***/ 358772:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.MobileRelay=void 0;const util_1=__webpack_require__(267168),WalletLinkRelay_1=__webpack_require__(201306),MobileRelayUI_1=__webpack_require__(230372);class MobileRelay extends WalletLinkRelay_1.WalletLinkRelay{constructor(options){var _a;super(options),this._enableMobileWalletLink=null!==(_a=options.enableMobileWalletLink)&&void 0!==_a&&_a}requestEthereumAccounts(){return this._enableMobileWalletLink?super.requestEthereumAccounts():{promise:new Promise((()=>{const location=(0,util_1.getLocation)();location.href=`https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(location.href)}`})),cancel:()=>{}}}publishWeb3RequestEvent(id,request){if(super.publishWeb3RequestEvent(id,request),!(this._enableMobileWalletLink&&this.ui instanceof MobileRelayUI_1.MobileRelayUI))return;let navigatedToCBW=!1;switch(request.method){case"requestEthereumAccounts":case"connectAndSignIn":navigatedToCBW=!0,this.ui.openCoinbaseWalletDeeplink(this.getQRCodeUrl());break;case"switchEthereumChain":return;default:navigatedToCBW=!0,this.ui.openCoinbaseWalletDeeplink()}navigatedToCBW&&window.addEventListener("blur",(()=>{window.addEventListener("focus",(()=>{this.connection.checkUnseenEvents()}),{once:!0})}),{once:!0})}handleWeb3ResponseMessage(message){super.handleWeb3ResponseMessage(message)}connectAndSignIn(params){if(!this._enableMobileWalletLink)throw new Error("connectAndSignIn is supported only when enableMobileWalletLink is on");return this.sendRequest({method:"connectAndSignIn",params:{appName:this.appName,appLogoUrl:this.appLogoUrl,domain:window.location.hostname,aud:window.location.href,version:"1",type:"eip4361",nonce:params.nonce,iat:(new Date).toISOString(),chainId:`eip155:${this.dappDefaultChain}`,statement:params.statement,resources:params.resources}})}}exports.MobileRelay=MobileRelay;

/***/ }),

/***/ 230372:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.MobileRelayUI=void 0;const RedirectDialog_1=__webpack_require__(460014);class MobileRelayUI{constructor(options){this.attached=!1,this.darkMode=!1,this.redirectDialog=new RedirectDialog_1.RedirectDialog,this.darkMode=options.darkMode}attach(){if(this.attached)throw new Error("Coinbase Wallet SDK UI is already attached");this.redirectDialog.attach(),this.attached=!0}setConnected(_connected){}redirectToCoinbaseWallet(walletLinkUrl){const url=new URL("https://go.cb-w.com/walletlink");url.searchParams.append("redirect_url",window.location.href),walletLinkUrl&&url.searchParams.append("wl_url",walletLinkUrl);const anchorTag=document.createElement("a");anchorTag.target="cbw-opener",anchorTag.href=url.href,anchorTag.rel="noreferrer noopener",anchorTag.click()}openCoinbaseWalletDeeplink(walletLinkUrl){this.redirectDialog.present({title:"Redirecting to Coinbase Wallet...",buttonText:"Open",darkMode:this.darkMode,onButtonClick:()=>{this.redirectToCoinbaseWallet(walletLinkUrl)}}),setTimeout((()=>{this.redirectToCoinbaseWallet(walletLinkUrl)}),99)}showConnecting(_options){return()=>{this.redirectDialog.clear()}}hideRequestEthereumAccounts(){this.redirectDialog.clear()}requestEthereumAccounts(){}addEthereumChain(){}watchAsset(){}selectProvider(){}switchEthereumChain(){}signEthereumMessage(){}signEthereumTransaction(){}submitEthereumTransaction(){}ethereumAddressFromSignedMessage(){}reloadUI(){}setStandalone(){}setConnectDisabled(){}inlineAccountsResponse(){return!1}inlineAddEthereumChain(){return!1}inlineWatchAsset(){return!1}inlineSwitchEthereumChain(){return!1}isStandalone(){return!1}}exports.MobileRelayUI=MobileRelayUI;

/***/ }),

/***/ 201306:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.WalletLinkRelay=void 0;const error_1=__webpack_require__(969630),type_1=__webpack_require__(461277),util_1=__webpack_require__(267168),DiagnosticLogger_1=__webpack_require__(619001),RelayAbstract_1=__webpack_require__(723647),Session_1=__webpack_require__(526052),WalletLinkConnection_1=__webpack_require__(520189),Web3Response_1=__webpack_require__(720450),WalletLinkRelayUI_1=__webpack_require__(963761);class WalletLinkRelay extends RelayAbstract_1.RelayAbstract{constructor(options){var _a;super(),this.accountsCallback=null,this.chainCallbackParams={chainId:"",jsonRpcUrl:""},this.chainCallback=null,this.dappDefaultChain=1,this.appName="",this.appLogoUrl=null,this.linkedUpdated=linked=>{var _a;this.isLinked=linked;const cachedAddresses=this.storage.getItem(RelayAbstract_1.LOCAL_STORAGE_ADDRESSES_KEY);if(linked&&(this.session.linked=linked),this.isUnlinkedErrorState=!1,cachedAddresses){const addresses=cachedAddresses.split(" "),wasConnectedViaStandalone="true"===this.storage.getItem("IsStandaloneSigning");if(""!==addresses[0]&&!linked&&this.session.linked&&!wasConnectedViaStandalone){this.isUnlinkedErrorState=!0;const sessionIdHash=this.getSessionIdHash();null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.UNLINKED_ERROR_STATE,{sessionIdHash:sessionIdHash})}}},this.metadataUpdated=(key,value)=>{this.storage.setItem(key,value)},this.chainUpdated=(chainId,jsonRpcUrl)=>{this.chainCallbackParams.chainId===chainId&&this.chainCallbackParams.jsonRpcUrl===jsonRpcUrl||(this.chainCallbackParams={chainId:chainId,jsonRpcUrl:jsonRpcUrl},this.chainCallback&&this.chainCallback(chainId,jsonRpcUrl))},this.accountUpdated=selectedAddress=>{this.accountsCallback&&this.accountsCallback([selectedAddress]),WalletLinkRelay.accountRequestCallbackIds.size>0&&(Array.from(WalletLinkRelay.accountRequestCallbackIds.values()).forEach((id=>{const message={type:"WEB3_RESPONSE",id:id,response:{method:"requestEthereumAccounts",result:[selectedAddress]}};this.invokeCallback(Object.assign(Object.assign({},message),{id:id}))})),WalletLinkRelay.accountRequestCallbackIds.clear())},this.connectedUpdated=connected=>{this.ui.setConnected(connected)},this.resetAndReload=this.resetAndReload.bind(this),this.linkAPIUrl=options.linkAPIUrl,this.storage=options.storage,this.options=options;const{session:session,ui:ui,connection:connection}=this.subscribe();this._session=session,this.connection=connection,this.relayEventManager=options.relayEventManager,this.diagnostic=options.diagnosticLogger,this._reloadOnDisconnect=null===(_a=options.reloadOnDisconnect)||void 0===_a||_a,this.ui=ui}subscribe(){const session=Session_1.Session.load(this.storage)||new Session_1.Session(this.storage).save(),{linkAPIUrl:linkAPIUrl,diagnostic:diagnostic}=this,connection=new WalletLinkConnection_1.WalletLinkConnection({session:session,linkAPIUrl:linkAPIUrl,diagnostic:diagnostic,listener:this}),{version:version,darkMode:darkMode}=this.options,ui=this.options.uiConstructor({linkAPIUrl:linkAPIUrl,version:version,darkMode:darkMode,session:session});return connection.connect(),{session:session,ui:ui,connection:connection}}attachUI(){this.ui.attach()}resetAndReload(){Promise.race([this.connection.setSessionMetadata("__destroyed","1"),new Promise((resolve=>setTimeout((()=>resolve(null)),1e3)))]).then((()=>{var _a,_b;const isStandalone=this.ui.isStandalone();null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.SESSION_STATE_CHANGE,{method:"relay::resetAndReload",sessionMetadataChange:"__destroyed, 1",sessionIdHash:this.getSessionIdHash()}),this.connection.destroy();const storedSession=Session_1.Session.load(this.storage);if((null==storedSession?void 0:storedSession.id)===this._session.id?this.storage.clear():storedSession&&(null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.SKIPPED_CLEARING_SESSION,{sessionIdHash:this.getSessionIdHash(),storedSessionIdHash:Session_1.Session.hash(storedSession.id)})),this._reloadOnDisconnect)return void this.ui.reloadUI();this.accountsCallback&&this.accountsCallback([],!0);const{session:session,ui:ui,connection:connection}=this.subscribe();this._session=session,this.connection=connection,this.ui=ui,isStandalone&&this.ui.setStandalone&&this.ui.setStandalone(!0),this.options.headlessMode||this.attachUI()})).catch((err=>{var _a;null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.FAILURE,{method:"relay::resetAndReload",message:`failed to reset and reload with ${err}`,sessionIdHash:this.getSessionIdHash()})}))}setAppInfo(appName,appLogoUrl){this.appName=appName,this.appLogoUrl=appLogoUrl}getStorageItem(key){return this.storage.getItem(key)}get session(){return this._session}setStorageItem(key,value){this.storage.setItem(key,value)}signEthereumMessage(message,address,addPrefix,typedDataJson){return this.sendRequest({method:"signEthereumMessage",params:{message:(0,util_1.hexStringFromBuffer)(message,!0),address:address,addPrefix:addPrefix,typedDataJson:typedDataJson||null}})}ethereumAddressFromSignedMessage(message,signature,addPrefix){return this.sendRequest({method:"ethereumAddressFromSignedMessage",params:{message:(0,util_1.hexStringFromBuffer)(message,!0),signature:(0,util_1.hexStringFromBuffer)(signature,!0),addPrefix:addPrefix}})}signEthereumTransaction(params){return this.sendRequest({method:"signEthereumTransaction",params:{fromAddress:params.fromAddress,toAddress:params.toAddress,weiValue:(0,util_1.bigIntStringFromBN)(params.weiValue),data:(0,util_1.hexStringFromBuffer)(params.data,!0),nonce:params.nonce,gasPriceInWei:params.gasPriceInWei?(0,util_1.bigIntStringFromBN)(params.gasPriceInWei):null,maxFeePerGas:params.gasPriceInWei?(0,util_1.bigIntStringFromBN)(params.gasPriceInWei):null,maxPriorityFeePerGas:params.gasPriceInWei?(0,util_1.bigIntStringFromBN)(params.gasPriceInWei):null,gasLimit:params.gasLimit?(0,util_1.bigIntStringFromBN)(params.gasLimit):null,chainId:params.chainId,shouldSubmit:!1}})}signAndSubmitEthereumTransaction(params){return this.sendRequest({method:"signEthereumTransaction",params:{fromAddress:params.fromAddress,toAddress:params.toAddress,weiValue:(0,util_1.bigIntStringFromBN)(params.weiValue),data:(0,util_1.hexStringFromBuffer)(params.data,!0),nonce:params.nonce,gasPriceInWei:params.gasPriceInWei?(0,util_1.bigIntStringFromBN)(params.gasPriceInWei):null,maxFeePerGas:params.maxFeePerGas?(0,util_1.bigIntStringFromBN)(params.maxFeePerGas):null,maxPriorityFeePerGas:params.maxPriorityFeePerGas?(0,util_1.bigIntStringFromBN)(params.maxPriorityFeePerGas):null,gasLimit:params.gasLimit?(0,util_1.bigIntStringFromBN)(params.gasLimit):null,chainId:params.chainId,shouldSubmit:!0}})}submitEthereumTransaction(signedTransaction,chainId){return this.sendRequest({method:"submitEthereumTransaction",params:{signedTransaction:(0,util_1.hexStringFromBuffer)(signedTransaction,!0),chainId:chainId}})}scanQRCode(regExp){return this.sendRequest({method:"scanQRCode",params:{regExp:regExp}})}getQRCodeUrl(){return(0,util_1.createQrUrl)(this._session.id,this._session.secret,this.linkAPIUrl,!1,this.options.version,this.dappDefaultChain)}genericRequest(data,action){return this.sendRequest({method:"generic",params:{action:action,data:data}})}sendGenericMessage(request){return this.sendRequest(request)}sendRequest(request){let hideSnackbarItem=null;const id=(0,util_1.randomBytesHex)(8),cancel=error=>{this.publishWeb3RequestCanceledEvent(id),this.handleErrorResponse(id,request.method,error),null==hideSnackbarItem||hideSnackbarItem()};return{promise:new Promise(((resolve,reject)=>{this.ui.isStandalone()||(hideSnackbarItem=this.ui.showConnecting({isUnlinkedErrorState:this.isUnlinkedErrorState,onCancel:cancel,onResetConnection:this.resetAndReload})),this.relayEventManager.callbacks.set(id,(response=>{if(null==hideSnackbarItem||hideSnackbarItem(),(0,Web3Response_1.isErrorResponse)(response))return reject(new Error(response.errorMessage));resolve(response)})),this.ui.isStandalone()?this.sendRequestStandalone(id,request):this.publishWeb3RequestEvent(id,request)})),cancel:cancel}}setConnectDisabled(disabled){this.ui.setConnectDisabled(disabled)}setAccountsCallback(accountsCallback){this.accountsCallback=accountsCallback}setChainCallback(chainCallback){this.chainCallback=chainCallback}setDappDefaultChainCallback(chainId){this.dappDefaultChain=chainId,this.ui instanceof WalletLinkRelayUI_1.WalletLinkRelayUI&&this.ui.setChainId(chainId)}publishWeb3RequestEvent(id,request){var _a;const message={type:"WEB3_REQUEST",id:id,request:request},storedSession=Session_1.Session.load(this.storage);null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.WEB3_REQUEST,{eventId:message.id,method:`relay::${request.method}`,sessionIdHash:this.getSessionIdHash(),storedSessionIdHash:storedSession?Session_1.Session.hash(storedSession.id):"",isSessionMismatched:((null==storedSession?void 0:storedSession.id)!==this._session.id).toString()}),this.publishEvent("Web3Request",message,!0).then((_=>{var _a;null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.WEB3_REQUEST_PUBLISHED,{eventId:message.id,method:`relay::${request.method}`,sessionIdHash:this.getSessionIdHash(),storedSessionIdHash:storedSession?Session_1.Session.hash(storedSession.id):"",isSessionMismatched:((null==storedSession?void 0:storedSession.id)!==this._session.id).toString()})})).catch((err=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:message.id,response:{method:request.method,errorMessage:err.message}})}))}publishWeb3RequestCanceledEvent(id){const message={type:"WEB3_REQUEST_CANCELED",id:id};this.publishEvent("Web3RequestCanceled",message,!1).then()}publishEvent(event,message,callWebhook){return this.connection.publishEvent(event,message,callWebhook)}handleWeb3ResponseMessage(message){var _a;const{response:response}=message;if(null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.WEB3_RESPONSE,{eventId:message.id,method:`relay::${response.method}`,sessionIdHash:this.getSessionIdHash()}),"requestEthereumAccounts"===response.method)return WalletLinkRelay.accountRequestCallbackIds.forEach((id=>this.invokeCallback(Object.assign(Object.assign({},message),{id:id})))),void WalletLinkRelay.accountRequestCallbackIds.clear();this.invokeCallback(message)}handleErrorResponse(id,method,error,errorCode){var _a;const errorMessage=null!==(_a=null==error?void 0:error.message)&&void 0!==_a?_a:(0,error_1.getMessageFromCode)(errorCode);this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:method,errorMessage:errorMessage,errorCode:errorCode}})}invokeCallback(message){const callback=this.relayEventManager.callbacks.get(message.id);callback&&(callback(message.response),this.relayEventManager.callbacks.delete(message.id))}requestEthereumAccounts(){const request={method:"requestEthereumAccounts",params:{appName:this.appName,appLogoUrl:this.appLogoUrl||null}},id=(0,util_1.randomBytesHex)(8),cancel=error=>{this.publishWeb3RequestCanceledEvent(id),this.handleErrorResponse(id,request.method,error)};return{promise:new Promise(((resolve,reject)=>{if(this.relayEventManager.callbacks.set(id,(response=>{if(this.ui.hideRequestEthereumAccounts(),(0,Web3Response_1.isErrorResponse)(response))return reject(new Error(response.errorMessage));resolve(response)})),this.ui.inlineAccountsResponse()){const onAccounts=accounts=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"requestEthereumAccounts",result:accounts}})};this.ui.requestEthereumAccounts({onCancel:cancel,onAccounts:onAccounts})}else{const err=error_1.standardErrors.provider.userRejectedRequest("User denied account authorization");this.ui.requestEthereumAccounts({onCancel:()=>cancel(err)})}WalletLinkRelay.accountRequestCallbackIds.add(id),this.ui.inlineAccountsResponse()||this.ui.isStandalone()||this.publishWeb3RequestEvent(id,request)})),cancel:cancel}}selectProvider(providerOptions){const request_method="selectProvider",id=(0,util_1.randomBytesHex)(8);return{cancel:error=>{this.publishWeb3RequestCanceledEvent(id),this.handleErrorResponse(id,request_method,error)},promise:new Promise(((resolve,reject)=>{this.relayEventManager.callbacks.set(id,(response=>{if((0,Web3Response_1.isErrorResponse)(response))return reject(new Error(response.errorMessage));resolve(response)}));this.ui.selectProvider&&this.ui.selectProvider({onApprove:selectedProviderKey=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"selectProvider",result:selectedProviderKey}})},onCancel:_error=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"selectProvider",result:type_1.ProviderType.Unselected}})},providerOptions:providerOptions})}))}}watchAsset(type,address,symbol,decimals,image,chainId){const request={method:"watchAsset",params:{type:type,options:{address:address,symbol:symbol,decimals:decimals,image:image},chainId:chainId}};let hideSnackbarItem=null;const id=(0,util_1.randomBytesHex)(8),cancel=error=>{this.publishWeb3RequestCanceledEvent(id),this.handleErrorResponse(id,request.method,error),null==hideSnackbarItem||hideSnackbarItem()};this.ui.inlineWatchAsset()||(hideSnackbarItem=this.ui.showConnecting({isUnlinkedErrorState:this.isUnlinkedErrorState,onCancel:cancel,onResetConnection:this.resetAndReload}));return{cancel:cancel,promise:new Promise(((resolve,reject)=>{this.relayEventManager.callbacks.set(id,(response=>{if(null==hideSnackbarItem||hideSnackbarItem(),(0,Web3Response_1.isErrorResponse)(response))return reject(new Error(response.errorMessage));resolve(response)}));const _cancel=_error=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"watchAsset",result:!1}})},approve=()=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"watchAsset",result:!0}})};this.ui.inlineWatchAsset()&&this.ui.watchAsset({onApprove:approve,onCancel:_cancel,type:type,address:address,symbol:symbol,decimals:decimals,image:image,chainId:chainId}),this.ui.inlineWatchAsset()||this.ui.isStandalone()||this.publishWeb3RequestEvent(id,request)}))}}addEthereumChain(chainId,rpcUrls,iconUrls,blockExplorerUrls,chainName,nativeCurrency){const request={method:"addEthereumChain",params:{chainId:chainId,rpcUrls:rpcUrls,blockExplorerUrls:blockExplorerUrls,chainName:chainName,iconUrls:iconUrls,nativeCurrency:nativeCurrency}};let hideSnackbarItem=null;const id=(0,util_1.randomBytesHex)(8),cancel=error=>{this.publishWeb3RequestCanceledEvent(id),this.handleErrorResponse(id,request.method,error),null==hideSnackbarItem||hideSnackbarItem()};this.ui.inlineAddEthereumChain(chainId)||(hideSnackbarItem=this.ui.showConnecting({isUnlinkedErrorState:this.isUnlinkedErrorState,onCancel:cancel,onResetConnection:this.resetAndReload}));return{promise:new Promise(((resolve,reject)=>{this.relayEventManager.callbacks.set(id,(response=>{if(null==hideSnackbarItem||hideSnackbarItem(),(0,Web3Response_1.isErrorResponse)(response))return reject(new Error(response.errorMessage));resolve(response)}));const _cancel=_error=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"addEthereumChain",result:{isApproved:!1,rpcUrl:""}}})},approve=rpcUrl=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"addEthereumChain",result:{isApproved:!0,rpcUrl:rpcUrl}}})};this.ui.inlineAddEthereumChain(chainId)&&this.ui.addEthereumChain({onCancel:_cancel,onApprove:approve,chainId:request.params.chainId,rpcUrls:request.params.rpcUrls,blockExplorerUrls:request.params.blockExplorerUrls,chainName:request.params.chainName,iconUrls:request.params.iconUrls,nativeCurrency:request.params.nativeCurrency}),this.ui.inlineAddEthereumChain(chainId)||this.ui.isStandalone()||this.publishWeb3RequestEvent(id,request)})),cancel:cancel}}switchEthereumChain(chainId,address){const request={method:"switchEthereumChain",params:Object.assign({chainId:chainId},{address:address})},id=(0,util_1.randomBytesHex)(8);return{promise:new Promise(((resolve,reject)=>{this.relayEventManager.callbacks.set(id,(response=>(0,Web3Response_1.isErrorResponse)(response)&&response.errorCode?reject(error_1.standardErrors.provider.custom({code:response.errorCode,message:"Unrecognized chain ID. Try adding the chain using addEthereumChain first."})):(0,Web3Response_1.isErrorResponse)(response)?reject(new Error(response.errorMessage)):void resolve(response)));this.ui.switchEthereumChain({onCancel:error=>{var _a;if(error){const errorCode=null!==(_a=(0,error_1.getErrorCode)(error))&&void 0!==_a?_a:error_1.standardErrorCodes.provider.unsupportedChain;this.handleErrorResponse(id,"switchEthereumChain",error instanceof Error?error:error_1.standardErrors.provider.unsupportedChain(chainId),errorCode)}else this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"switchEthereumChain",result:{isApproved:!1,rpcUrl:""}}})},onApprove:rpcUrl=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:{method:"switchEthereumChain",result:{isApproved:!0,rpcUrl:rpcUrl}}})},chainId:request.params.chainId,address:request.params.address}),this.ui.inlineSwitchEthereumChain()||this.ui.isStandalone()||this.publishWeb3RequestEvent(id,request)})),cancel:error=>{this.publishWeb3RequestCanceledEvent(id),this.handleErrorResponse(id,request.method,error)}}}inlineAddEthereumChain(chainId){return this.ui.inlineAddEthereumChain(chainId)}getSessionIdHash(){return Session_1.Session.hash(this._session.id)}sendRequestStandalone(id,request){const _cancel=error=>{this.handleErrorResponse(id,request.method,error)},onSuccess=response=>{this.handleWeb3ResponseMessage({type:"WEB3_RESPONSE",id:id,response:response})};switch(request.method){case"signEthereumMessage":this.ui.signEthereumMessage({request:request,onSuccess:onSuccess,onCancel:_cancel});break;case"signEthereumTransaction":this.ui.signEthereumTransaction({request:request,onSuccess:onSuccess,onCancel:_cancel});break;case"submitEthereumTransaction":this.ui.submitEthereumTransaction({request:request,onSuccess:onSuccess,onCancel:_cancel});break;case"ethereumAddressFromSignedMessage":this.ui.ethereumAddressFromSignedMessage({request:request,onSuccess:onSuccess});break;default:_cancel()}}}exports.WalletLinkRelay=WalletLinkRelay,WalletLinkRelay.accountRequestCallbackIds=new Set;

/***/ }),

/***/ 520189:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.WalletLinkConnection=void 0;const type_1=__webpack_require__(461277),Cipher_1=__webpack_require__(356493),DiagnosticLogger_1=__webpack_require__(619001),RelayAbstract_1=__webpack_require__(723647),Session_1=__webpack_require__(526052),WalletLinkHTTP_1=__webpack_require__(664458),WalletLinkWebSocket_1=__webpack_require__(785763),HEARTBEAT_INTERVAL=1e4,REQUEST_TIMEOUT=6e4;class WalletLinkConnection{constructor({session:session,linkAPIUrl:linkAPIUrl,listener:listener,diagnostic:diagnostic,WebSocketClass:WebSocketClass=WebSocket}){this.destroyed=!1,this.lastHeartbeatResponse=0,this.nextReqId=(0,type_1.IntNumber)(1),this._connected=!1,this._linked=!1,this.shouldFetchUnseenEventsOnConnect=!1,this.requestResolutions=new Map,this.handleSessionMetadataUpdated=metadata=>{if(!metadata)return;new Map([["__destroyed",this.handleDestroyed],["EthereumAddress",this.handleAccountUpdated],["WalletUsername",this.handleWalletUsernameUpdated],["AppVersion",this.handleAppVersionUpdated],["ChainId",v=>metadata.JsonRpcUrl&&this.handleChainUpdated(v,metadata.JsonRpcUrl)]]).forEach(((handler,key)=>{const value=metadata[key];void 0!==value&&handler(value)}))},this.handleDestroyed=__destroyed=>{var _a,_b;"1"===__destroyed&&(null===(_a=this.listener)||void 0===_a||_a.resetAndReload(),null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.METADATA_DESTROYED,{alreadyDestroyed:this.isDestroyed,sessionIdHash:Session_1.Session.hash(this.session.id)}))},this.handleAccountUpdated=async encryptedEthereumAddress=>{var _a,_b;try{const address=await this.cipher.decrypt(encryptedEthereumAddress);null===(_a=this.listener)||void 0===_a||_a.accountUpdated(address)}catch(_c){null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.GENERAL_ERROR,{message:"Had error decrypting",value:"selectedAddress"})}},this.handleMetadataUpdated=async(key,encryptedMetadataValue)=>{var _a,_b;try{const decryptedValue=await this.cipher.decrypt(encryptedMetadataValue);null===(_a=this.listener)||void 0===_a||_a.metadataUpdated(key,decryptedValue)}catch(_c){null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.GENERAL_ERROR,{message:"Had error decrypting",value:key})}},this.handleWalletUsernameUpdated=async walletUsername=>{this.handleMetadataUpdated(RelayAbstract_1.WALLET_USER_NAME_KEY,walletUsername)},this.handleAppVersionUpdated=async appVersion=>{this.handleMetadataUpdated(RelayAbstract_1.APP_VERSION_KEY,appVersion)},this.handleChainUpdated=async(encryptedChainId,encryptedJsonRpcUrl)=>{var _a,_b;try{const chainId=await this.cipher.decrypt(encryptedChainId),jsonRpcUrl=await this.cipher.decrypt(encryptedJsonRpcUrl);null===(_a=this.listener)||void 0===_a||_a.chainUpdated(chainId,jsonRpcUrl)}catch(_c){null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.GENERAL_ERROR,{message:"Had error decrypting",value:"chainId|jsonRpcUrl"})}},this.session=session,this.cipher=new Cipher_1.Cipher(session.secret),this.diagnostic=diagnostic,this.listener=listener;const ws=new WalletLinkWebSocket_1.WalletLinkWebSocket(`${linkAPIUrl}/rpc`,WebSocketClass);ws.setConnectionStateListener((async state=>{var _a;null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.CONNECTED_STATE_CHANGE,{state:state,sessionIdHash:Session_1.Session.hash(session.id)});let connected=!1;switch(state){case WalletLinkWebSocket_1.ConnectionState.DISCONNECTED:if(!this.destroyed){const connect=async()=>{await new Promise((resolve=>setTimeout(resolve,5e3))),this.destroyed||ws.connect().catch((()=>{connect()}))};connect()}break;case WalletLinkWebSocket_1.ConnectionState.CONNECTED:try{await this.authenticate(),this.sendIsLinked(),this.sendGetSessionConfig(),connected=!0}catch(_b){}this.updateLastHeartbeat(),setInterval((()=>{this.heartbeat()}),1e4),this.shouldFetchUnseenEventsOnConnect&&this.fetchUnseenEventsAPI();case WalletLinkWebSocket_1.ConnectionState.CONNECTING:}this.connected!==connected&&(this.connected=connected)})),ws.setIncomingDataListener((m=>{var _a,_b,_c;switch(m.type){case"Heartbeat":return void this.updateLastHeartbeat();case"IsLinkedOK":case"Linked":{const linked="IsLinkedOK"===m.type?m.linked:void 0;null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.LINKED,{sessionIdHash:Session_1.Session.hash(session.id),linked:linked,type:m.type,onlineGuests:m.onlineGuests}),this.linked=linked||m.onlineGuests>0;break}case"GetSessionConfigOK":case"SessionConfigUpdated":null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.SESSION_CONFIG_RECEIVED,{sessionIdHash:Session_1.Session.hash(session.id),metadata_keys:m&&m.metadata?Object.keys(m.metadata):void 0}),this.handleSessionMetadataUpdated(m.metadata);break;case"Event":this.handleIncomingEvent(m)}void 0!==m.id&&(null===(_c=this.requestResolutions.get(m.id))||void 0===_c||_c(m))})),this.ws=ws,this.http=new WalletLinkHTTP_1.WalletLinkHTTP(linkAPIUrl,session.id,session.key)}connect(){var _a;if(this.destroyed)throw new Error("instance is destroyed");null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.STARTED_CONNECTING,{sessionIdHash:Session_1.Session.hash(this.session.id)}),this.ws.connect()}destroy(){var _a;this.destroyed=!0,this.ws.disconnect(),null===(_a=this.diagnostic)||void 0===_a||_a.log(DiagnosticLogger_1.EVENTS.DISCONNECTED,{sessionIdHash:Session_1.Session.hash(this.session.id)}),this.listener=void 0}get isDestroyed(){return this.destroyed}get connected(){return this._connected}set connected(connected){var _a,_b;this._connected=connected,connected&&(null===(_a=this.onceConnected)||void 0===_a||_a.call(this)),null===(_b=this.listener)||void 0===_b||_b.connectedUpdated(connected)}setOnceConnected(callback){return new Promise((resolve=>{this.connected?callback().then(resolve):this.onceConnected=()=>{callback().then(resolve),this.onceConnected=void 0}}))}get linked(){return this._linked}set linked(linked){var _a,_b;this._linked=linked,linked&&(null===(_a=this.onceLinked)||void 0===_a||_a.call(this)),null===(_b=this.listener)||void 0===_b||_b.linkedUpdated(linked)}setOnceLinked(callback){return new Promise((resolve=>{this.linked?callback().then(resolve):this.onceLinked=()=>{callback().then(resolve),this.onceLinked=void 0}}))}async handleIncomingEvent(m){var _a,_b;if("Event"===m.type&&"Web3Response"===m.event)try{const decryptedData=await this.cipher.decrypt(m.data),message=JSON.parse(decryptedData);if("WEB3_RESPONSE"!==message.type)return;null===(_a=this.listener)||void 0===_a||_a.handleWeb3ResponseMessage(message)}catch(_c){null===(_b=this.diagnostic)||void 0===_b||_b.log(DiagnosticLogger_1.EVENTS.GENERAL_ERROR,{message:"Had error decrypting",value:"incomingEvent"})}}async checkUnseenEvents(){if(this.connected){await new Promise((resolve=>setTimeout(resolve,250)));try{await this.fetchUnseenEventsAPI()}catch(e){console.error("Unable to check for unseen events",e)}}else this.shouldFetchUnseenEventsOnConnect=!0}async fetchUnseenEventsAPI(){this.shouldFetchUnseenEventsOnConnect=!1;(await this.http.fetchUnseenEvents()).forEach((e=>this.handleIncomingEvent(e)))}async setSessionMetadata(key,value){const message={type:"SetSessionConfig",id:(0,type_1.IntNumber)(this.nextReqId++),sessionId:this.session.id,metadata:{[key]:value}};return this.setOnceConnected((async()=>{const res=await this.makeRequest(message);if("Fail"===res.type)throw new Error(res.error||"failed to set session metadata")}))}async publishEvent(event,unencryptedData,callWebhook=!1){const data=await this.cipher.encrypt(JSON.stringify(Object.assign(Object.assign({},unencryptedData),{origin:location.origin,relaySource:window.coinbaseWalletExtension?"injected_sdk":"sdk"}))),message={type:"PublishEvent",id:(0,type_1.IntNumber)(this.nextReqId++),sessionId:this.session.id,event:event,data:data,callWebhook:callWebhook};return this.setOnceLinked((async()=>{const res=await this.makeRequest(message);if("Fail"===res.type)throw new Error(res.error||"failed to publish event");return res.eventId}))}sendData(message){this.ws.sendData(JSON.stringify(message))}updateLastHeartbeat(){this.lastHeartbeatResponse=Date.now()}heartbeat(){if(Date.now()-this.lastHeartbeatResponse>2e4)this.ws.disconnect();else try{this.ws.sendData("h")}catch(_a){}}async makeRequest(message,timeout=6e4){const reqId=message.id;let timeoutId;return this.sendData(message),Promise.race([new Promise(((_,reject)=>{timeoutId=window.setTimeout((()=>{reject(new Error(`request ${reqId} timed out`))}),timeout)})),new Promise((resolve=>{this.requestResolutions.set(reqId,(m=>{clearTimeout(timeoutId),resolve(m),this.requestResolutions.delete(reqId)}))}))])}async authenticate(){const m={type:"HostSession",id:(0,type_1.IntNumber)(this.nextReqId++),sessionId:this.session.id,sessionKey:this.session.key},res=await this.makeRequest(m);if("Fail"===res.type)throw new Error(res.error||"failed to authentcate")}sendIsLinked(){const m={type:"IsLinked",id:(0,type_1.IntNumber)(this.nextReqId++),sessionId:this.session.id};this.sendData(m)}sendGetSessionConfig(){const m={type:"GetSessionConfig",id:(0,type_1.IntNumber)(this.nextReqId++),sessionId:this.session.id};this.sendData(m)}}exports.WalletLinkConnection=WalletLinkConnection;

/***/ }),

/***/ 664458:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.WalletLinkHTTP=void 0;class WalletLinkHTTP{constructor(linkAPIUrl,sessionId,sessionKey){this.linkAPIUrl=linkAPIUrl,this.sessionId=sessionId;const credentials=`${sessionId}:${sessionKey}`;this.auth=`Basic ${btoa(credentials)}`}async markUnseenEventsAsSeen(events){return Promise.all(events.map((e=>fetch(`${this.linkAPIUrl}/events/${e.eventId}/seen`,{method:"POST",headers:{Authorization:this.auth}})))).catch((error=>console.error("Unabled to mark event as failed:",error)))}async fetchUnseenEvents(){var _a;const response=await fetch(`${this.linkAPIUrl}/events?unseen=true`,{headers:{Authorization:this.auth}});if(response.ok){const{events:events,error:error}=await response.json();if(error)throw new Error(`Check unseen events failed: ${error}`);const responseEvents=null!==(_a=null==events?void 0:events.filter((e=>"Web3Response"===e.event)).map((e=>({type:"Event",sessionId:this.sessionId,eventId:e.id,event:e.event,data:e.data}))))&&void 0!==_a?_a:[];return this.markUnseenEventsAsSeen(responseEvents),responseEvents}throw new Error(`Check unseen events failed: ${response.status}`)}}exports.WalletLinkHTTP=WalletLinkHTTP;

/***/ }),

/***/ 785763:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
var ConnectionState;Object.defineProperty(exports, "__esModule", ({value:!0})),exports.WalletLinkWebSocket=exports.ConnectionState=void 0,function(ConnectionState){ConnectionState[ConnectionState.DISCONNECTED=0]="DISCONNECTED",ConnectionState[ConnectionState.CONNECTING=1]="CONNECTING",ConnectionState[ConnectionState.CONNECTED=2]="CONNECTED"}(ConnectionState||(exports.ConnectionState=ConnectionState={}));class WalletLinkWebSocket{setConnectionStateListener(listener){this.connectionStateListener=listener}setIncomingDataListener(listener){this.incomingDataListener=listener}constructor(url,WebSocketClass=WebSocket){this.WebSocketClass=WebSocketClass,this.webSocket=null,this.pendingData=[],this.url=url.replace(/^http/,"ws")}async connect(){if(this.webSocket)throw new Error("webSocket object is not null");return new Promise(((resolve,reject)=>{var _a;let webSocket;try{this.webSocket=webSocket=new this.WebSocketClass(this.url)}catch(err){return void reject(err)}null===(_a=this.connectionStateListener)||void 0===_a||_a.call(this,ConnectionState.CONNECTING),webSocket.onclose=evt=>{var _a;this.clearWebSocket(),reject(new Error(`websocket error ${evt.code}: ${evt.reason}`)),null===(_a=this.connectionStateListener)||void 0===_a||_a.call(this,ConnectionState.DISCONNECTED)},webSocket.onopen=_=>{var _a;if(resolve(),null===(_a=this.connectionStateListener)||void 0===_a||_a.call(this,ConnectionState.CONNECTED),this.pendingData.length>0){[...this.pendingData].forEach((data=>this.sendData(data))),this.pendingData=[]}},webSocket.onmessage=evt=>{var _a,_b;if("h"===evt.data)null===(_a=this.incomingDataListener)||void 0===_a||_a.call(this,{type:"Heartbeat"});else try{const message=JSON.parse(evt.data);null===(_b=this.incomingDataListener)||void 0===_b||_b.call(this,message)}catch(_c){}}}))}disconnect(){var _a;const{webSocket:webSocket}=this;if(webSocket){this.clearWebSocket(),null===(_a=this.connectionStateListener)||void 0===_a||_a.call(this,ConnectionState.DISCONNECTED),this.connectionStateListener=void 0,this.incomingDataListener=void 0;try{webSocket.close()}catch(_b){}}}sendData(data){const{webSocket:webSocket}=this;if(!webSocket)return this.pendingData.push(data),void this.connect();webSocket.send(data)}clearWebSocket(){const{webSocket:webSocket}=this;webSocket&&(this.webSocket=null,webSocket.onclose=null,webSocket.onerror=null,webSocket.onmessage=null,webSocket.onopen=null)}}exports.WalletLinkWebSocket=WalletLinkWebSocket;

/***/ }),

/***/ 720450:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
function isErrorResponse(response){return void 0!==response.errorMessage}Object.defineProperty(exports, "__esModule", ({value:!0})),exports.isErrorResponse=void 0,exports.isErrorResponse=isErrorResponse;

/***/ }),

/***/ 963761:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.WalletLinkRelayUI=void 0;const cssReset_1=__webpack_require__(433515),LinkFlow_1=__webpack_require__(941052),Snackbar_1=__webpack_require__(928947);class WalletLinkRelayUI{constructor(options){this.standalone=null,this.attached=!1,this.snackbar=new Snackbar_1.Snackbar({darkMode:options.darkMode}),this.linkFlow=new LinkFlow_1.LinkFlow({darkMode:options.darkMode,version:options.version,sessionId:options.session.id,sessionSecret:options.session.secret,linkAPIUrl:options.linkAPIUrl,isParentConnection:!1})}attach(){if(this.attached)throw new Error("Coinbase Wallet SDK UI is already attached");const el=document.documentElement,container=document.createElement("div");container.className="-cbwsdk-css-reset",el.appendChild(container),this.linkFlow.attach(container),this.snackbar.attach(container),this.attached=!0,(0,cssReset_1.injectCssReset)()}setConnected(connected){this.linkFlow.setConnected(connected)}setChainId(chainId){this.linkFlow.setChainId(chainId)}setConnectDisabled(connectDisabled){this.linkFlow.setConnectDisabled(connectDisabled)}addEthereumChain(){}watchAsset(){}switchEthereumChain(){}requestEthereumAccounts(options){this.linkFlow.open({onCancel:options.onCancel})}hideRequestEthereumAccounts(){this.linkFlow.close()}signEthereumMessage(){}signEthereumTransaction(){}submitEthereumTransaction(){}ethereumAddressFromSignedMessage(){}showConnecting(options){let snackbarProps;return snackbarProps=options.isUnlinkedErrorState?{autoExpand:!0,message:"Connection lost",menuItems:[{isRed:!1,info:"Reset connection",svgWidth:"10",svgHeight:"11",path:"M5.00008 0.96875C6.73133 0.96875 8.23758 1.94375 9.00008 3.375L10.0001 2.375V5.5H9.53133H7.96883H6.87508L7.80633 4.56875C7.41258 3.3875 6.31258 2.53125 5.00008 2.53125C3.76258 2.53125 2.70633 3.2875 2.25633 4.36875L0.812576 3.76875C1.50008 2.125 3.11258 0.96875 5.00008 0.96875ZM2.19375 6.43125C2.5875 7.6125 3.6875 8.46875 5 8.46875C6.2375 8.46875 7.29375 7.7125 7.74375 6.63125L9.1875 7.23125C8.5 8.875 6.8875 10.0312 5 10.0312C3.26875 10.0312 1.7625 9.05625 1 7.625L0 8.625V5.5H0.46875H2.03125H3.125L2.19375 6.43125Z",defaultFillRule:"evenodd",defaultClipRule:"evenodd",onClick:options.onResetConnection}]}:{message:"Confirm on phone",menuItems:[{isRed:!0,info:"Cancel transaction",svgWidth:"11",svgHeight:"11",path:"M10.3711 1.52346L9.21775 0.370117L5.37109 4.21022L1.52444 0.370117L0.371094 1.52346L4.2112 5.37012L0.371094 9.21677L1.52444 10.3701L5.37109 6.53001L9.21775 10.3701L10.3711 9.21677L6.53099 5.37012L10.3711 1.52346Z",defaultFillRule:"inherit",defaultClipRule:"inherit",onClick:options.onCancel},{isRed:!1,info:"Reset connection",svgWidth:"10",svgHeight:"11",path:"M5.00008 0.96875C6.73133 0.96875 8.23758 1.94375 9.00008 3.375L10.0001 2.375V5.5H9.53133H7.96883H6.87508L7.80633 4.56875C7.41258 3.3875 6.31258 2.53125 5.00008 2.53125C3.76258 2.53125 2.70633 3.2875 2.25633 4.36875L0.812576 3.76875C1.50008 2.125 3.11258 0.96875 5.00008 0.96875ZM2.19375 6.43125C2.5875 7.6125 3.6875 8.46875 5 8.46875C6.2375 8.46875 7.29375 7.7125 7.74375 6.63125L9.1875 7.23125C8.5 8.875 6.8875 10.0312 5 10.0312C3.26875 10.0312 1.7625 9.05625 1 7.625L0 8.625V5.5H0.46875H2.03125H3.125L2.19375 6.43125Z",defaultFillRule:"evenodd",defaultClipRule:"evenodd",onClick:options.onResetConnection}]},this.snackbar.presentItem(snackbarProps)}reloadUI(){document.location.reload()}inlineAccountsResponse(){return!1}inlineAddEthereumChain(){return!1}inlineWatchAsset(){return!1}inlineSwitchEthereumChain(){return!1}setStandalone(status){this.standalone=status}isStandalone(){var _a;return null!==(_a=this.standalone)&&void 0!==_a&&_a}}exports.WalletLinkRelayUI=WalletLinkRelayUI;

/***/ }),

/***/ 415178:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]=".-cbwsdk-css-reset .-cbwsdk-connect-content{height:430px;width:700px;border-radius:12px;padding:30px}.-cbwsdk-css-reset .-cbwsdk-connect-content.light{background:#fff}.-cbwsdk-css-reset .-cbwsdk-connect-content.dark{background:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-connect-content-header{display:flex;align-items:center;justify-content:space-between;margin:0 0 30px}.-cbwsdk-css-reset .-cbwsdk-connect-content-heading{font-style:normal;font-weight:500;font-size:28px;line-height:36px;margin:0}.-cbwsdk-css-reset .-cbwsdk-connect-content-heading.light{color:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-connect-content-heading.dark{color:#fff}.-cbwsdk-css-reset .-cbwsdk-connect-content-layout{display:flex;flex-direction:row}.-cbwsdk-css-reset .-cbwsdk-connect-content-column-left{margin-right:30px;display:flex;flex-direction:column;justify-content:space-between}.-cbwsdk-css-reset .-cbwsdk-connect-content-column-right{flex:25%;margin-right:34px}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-wrapper{width:220px;height:220px;border-radius:12px;display:flex;justify-content:center;align-items:center;background:#fff}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-connecting{position:absolute;top:0;bottom:0;left:0;right:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-connecting.light{background-color:rgba(255,255,255,.95)}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-connecting.light>p{color:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-connecting.dark{background-color:rgba(10,11,13,.9)}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-connecting.dark>p{color:#fff}.-cbwsdk-css-reset .-cbwsdk-connect-content-qr-connecting>p{font-size:12px;font-weight:bold;margin-top:16px}.-cbwsdk-css-reset .-cbwsdk-connect-content-update-app{border-radius:8px;font-size:14px;line-height:20px;padding:12px;width:339px}.-cbwsdk-css-reset .-cbwsdk-connect-content-update-app.light{background:#eef0f3;color:#5b636e}.-cbwsdk-css-reset .-cbwsdk-connect-content-update-app.dark{background:#1e2025;color:#8a919e}.-cbwsdk-css-reset .-cbwsdk-cancel-button{-webkit-appearance:none;border:none;background:none;cursor:pointer;padding:0;margin:0}.-cbwsdk-css-reset .-cbwsdk-cancel-button-x{position:relative;display:block;cursor:pointer}.-cbwsdk-css-reset .-cbwsdk-wallet-steps{padding:0 0 0 16px;margin:0;width:100%;list-style:decimal}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-item{list-style-type:decimal;display:list-item;font-style:normal;font-weight:400;font-size:16px;line-height:24px;margin-top:20px}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-item.light{color:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-item.dark{color:#fff}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-item-wrapper{display:flex;align-items:center}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-pad-left{margin-left:6px}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-icon{display:flex;border-radius:50%;height:24px;width:24px}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-icon svg{margin:auto;display:block}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-icon.light{background:#0052ff}.-cbwsdk-css-reset .-cbwsdk-wallet-steps-icon.dark{background:#588af5}.-cbwsdk-css-reset .-cbwsdk-connect-item{align-items:center;display:flex;flex-direction:row;padding:16px 24px;gap:12px;cursor:pointer;border-radius:100px;font-weight:600}.-cbwsdk-css-reset .-cbwsdk-connect-item.light{background:#f5f8ff;color:#0052ff}.-cbwsdk-css-reset .-cbwsdk-connect-item.dark{background:#001033;color:#588af5}.-cbwsdk-css-reset .-cbwsdk-connect-item-copy-wrapper{margin:0 4px 0 8px}.-cbwsdk-css-reset .-cbwsdk-connect-item-title{margin:0 0 0;font-size:16px;line-height:24px;font-weight:500}.-cbwsdk-css-reset .-cbwsdk-connect-item-description{font-weight:400;font-size:14px;line-height:20px;margin:0}";

/***/ }),

/***/ 199704:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.CoinbaseWalletSteps=exports.ConnectContent=void 0;const clsx_1=__importDefault(__webpack_require__(307222)),preact_1=__webpack_require__(637499),util_1=__webpack_require__(267168),version_1=__webpack_require__(75111),CloseIcon_1=__webpack_require__(549917),CoinbaseWalletRound_1=__webpack_require__(873790),QRCodeIcon_1=__webpack_require__(313948),QRCode_1=__webpack_require__(944188),Spinner_1=__webpack_require__(16196),ConnectContent_css_1=__importDefault(__webpack_require__(415178)),wallet={title:"Coinbase Wallet app",description:"Connect with your self-custody wallet",steps:CoinbaseWalletSteps},makeIconColor=theme=>"light"===theme?"#FFFFFF":"#0A0B0D";function ConnectContent(props){const{theme:theme}=props,qrUrl=(0,util_1.createQrUrl)(props.sessionId,props.sessionSecret,props.linkAPIUrl,props.isParentConnection,props.version,props.chainId),WalletSteps=wallet.steps;return(0,preact_1.h)("div",{"data-testid":"connect-content",className:(0,clsx_1.default)("-cbwsdk-connect-content",theme)},(0,preact_1.h)("style",null,ConnectContent_css_1.default),(0,preact_1.h)("div",{className:"-cbwsdk-connect-content-header"},(0,preact_1.h)("h2",{className:(0,clsx_1.default)("-cbwsdk-connect-content-heading",theme)},"Scan to connect with our mobile app"),props.onCancel&&(0,preact_1.h)("button",{type:"button",className:"-cbwsdk-cancel-button",onClick:props.onCancel},(0,preact_1.h)(CloseIcon_1.CloseIcon,{fill:"light"===theme?"#0A0B0D":"#FFFFFF"}))),(0,preact_1.h)("div",{className:"-cbwsdk-connect-content-layout"},(0,preact_1.h)("div",{className:"-cbwsdk-connect-content-column-left"},(0,preact_1.h)(ConnectItem,{title:wallet.title,description:wallet.description,theme:theme})),(0,preact_1.h)("div",{className:"-cbwsdk-connect-content-column-right"},(0,preact_1.h)("div",{className:"-cbwsdk-connect-content-qr-wrapper"},(0,preact_1.h)(QRCode_1.QRCode,{content:qrUrl,width:200,height:200,fgColor:"#000",bgColor:"transparent"}),(0,preact_1.h)("input",{type:"hidden",name:"cbw-cbwsdk-version",value:version_1.LIB_VERSION}),(0,preact_1.h)("input",{type:"hidden",value:qrUrl})),(0,preact_1.h)(WalletSteps,{theme:theme}),!props.isConnected&&(0,preact_1.h)("div",{"data-testid":"connecting-spinner",className:(0,clsx_1.default)("-cbwsdk-connect-content-qr-connecting",theme)},(0,preact_1.h)(Spinner_1.Spinner,{size:36,color:"dark"===theme?"#FFF":"#000"}),(0,preact_1.h)("p",null,"Connecting...")))))}function ConnectItem({title:title,description:description,theme:theme}){return(0,preact_1.h)("div",{className:(0,clsx_1.default)("-cbwsdk-connect-item",theme)},(0,preact_1.h)("div",null,(0,preact_1.h)(CoinbaseWalletRound_1.CoinbaseWalletRound,null)),(0,preact_1.h)("div",{className:"-cbwsdk-connect-item-copy-wrapper"},(0,preact_1.h)("h3",{className:"-cbwsdk-connect-item-title"},title),(0,preact_1.h)("p",{className:"-cbwsdk-connect-item-description"},description)))}function CoinbaseWalletSteps({theme:theme}){return(0,preact_1.h)("ol",{className:"-cbwsdk-wallet-steps"},(0,preact_1.h)("li",{className:(0,clsx_1.default)("-cbwsdk-wallet-steps-item",theme)},(0,preact_1.h)("div",{className:"-cbwsdk-wallet-steps-item-wrapper"},"Open Coinbase Wallet app")),(0,preact_1.h)("li",{className:(0,clsx_1.default)("-cbwsdk-wallet-steps-item",theme)},(0,preact_1.h)("div",{className:"-cbwsdk-wallet-steps-item-wrapper"},(0,preact_1.h)("span",null,"Tap ",(0,preact_1.h)("strong",null,"Scan")," "),(0,preact_1.h)("span",{className:(0,clsx_1.default)("-cbwsdk-wallet-steps-pad-left","-cbwsdk-wallet-steps-icon",theme)},(0,preact_1.h)(QRCodeIcon_1.QRCodeIcon,{fill:makeIconColor(theme)})))))}exports.ConnectContent=ConnectContent,exports.CoinbaseWalletSteps=CoinbaseWalletSteps;

/***/ }),

/***/ 776763:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]=".-cbwsdk-css-reset .-cbwsdk-connect-dialog{z-index:2147483647;position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-backdrop{z-index:2147483647;position:fixed;top:0;left:0;right:0;bottom:0;transition:opacity .25s}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-backdrop.light{background-color:rgba(0,0,0,.5)}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-backdrop.dark{background-color:rgba(50,53,61,.4)}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-backdrop-hidden{opacity:0}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-box{display:flex;position:relative;flex-direction:column;transform:scale(1);transition:opacity .25s,transform .25s}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-box-hidden{opacity:0;transform:scale(0.85)}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-container{display:block}.-cbwsdk-css-reset .-cbwsdk-connect-dialog-container-hidden{display:none}";

/***/ }),

/***/ 501170:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.ConnectDialog=void 0;const clsx_1=__importDefault(__webpack_require__(307222)),preact_1=__webpack_require__(637499),hooks_1=__webpack_require__(502542),ConnectContent_1=__webpack_require__(199704),TryExtensionContent_1=__webpack_require__(965038),ConnectDialog_css_1=__importDefault(__webpack_require__(776763)),ConnectDialog=props=>{const{isOpen:isOpen,darkMode:darkMode}=props,[containerHidden,setContainerHidden]=(0,hooks_1.useState)(!isOpen),[dialogHidden,setDialogHidden]=(0,hooks_1.useState)(!isOpen);(0,hooks_1.useEffect)((()=>{const timers=[window.setTimeout((()=>{setDialogHidden(!isOpen)}),10)];return isOpen?setContainerHidden(!1):timers.push(window.setTimeout((()=>{setContainerHidden(!0)}),360)),()=>{timers.forEach(window.clearTimeout)}}),[isOpen]);const theme=darkMode?"dark":"light";return(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-connect-dialog-container",containerHidden&&"-cbwsdk-connect-dialog-container-hidden")},(0,preact_1.h)("style",null,ConnectDialog_css_1.default),(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-connect-dialog-backdrop",theme,dialogHidden&&"-cbwsdk-connect-dialog-backdrop-hidden")}),(0,preact_1.h)("div",{class:"-cbwsdk-connect-dialog"},(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-connect-dialog-box",dialogHidden&&"-cbwsdk-connect-dialog-box-hidden")},props.connectDisabled?null:(0,preact_1.h)(ConnectContent_1.ConnectContent,{theme:theme,version:props.version,sessionId:props.sessionId,sessionSecret:props.sessionSecret,linkAPIUrl:props.linkAPIUrl,isConnected:props.isConnected,isParentConnection:props.isParentConnection,chainId:props.chainId,onCancel:props.onCancel}),(0,preact_1.h)(TryExtensionContent_1.TryExtensionContent,{theme:theme}))))};exports.ConnectDialog=ConnectDialog;

/***/ }),

/***/ 941052:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.LinkFlow=void 0;const preact_1=__webpack_require__(637499),ConnectDialog_1=__webpack_require__(501170);class LinkFlow{constructor(options){this.connected=!1,this.chainId=1,this.isOpen=!1,this.onCancel=null,this.root=null,this.connectDisabled=!1,this.darkMode=options.darkMode,this.version=options.version,this.sessionId=options.sessionId,this.sessionSecret=options.sessionSecret,this.linkAPIUrl=options.linkAPIUrl,this.isParentConnection=options.isParentConnection}attach(el){this.root=document.createElement("div"),this.root.className="-cbwsdk-link-flow-root",el.appendChild(this.root),this.render()}setConnected(v){this.connected!==v&&(this.connected=v,this.render())}setChainId(chainId){this.chainId!==chainId&&(this.chainId=chainId,this.render())}detach(){var _a;this.root&&((0,preact_1.render)(null,this.root),null===(_a=this.root.parentElement)||void 0===_a||_a.removeChild(this.root))}setConnectDisabled(connectDisabled){this.connectDisabled=connectDisabled}open(options){this.isOpen=!0,this.onCancel=options.onCancel,this.render()}close(){this.isOpen=!1,this.onCancel=null,this.render()}render(){this.root&&(0,preact_1.render)((0,preact_1.h)(ConnectDialog_1.ConnectDialog,{darkMode:this.darkMode,version:this.version,sessionId:this.sessionId,sessionSecret:this.sessionSecret,linkAPIUrl:this.linkAPIUrl,isOpen:this.isOpen,isConnected:this.connected,isParentConnection:this.isParentConnection,chainId:this.chainId,onCancel:this.onCancel,connectDisabled:this.connectDisabled}),this.root)}}exports.LinkFlow=LinkFlow;

/***/ }),

/***/ 944188:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.QRCode=void 0;const preact_1=__webpack_require__(637499),hooks_1=__webpack_require__(502542),qrcode_svg_1=__importDefault(__webpack_require__(264624)),QRCode=props=>{const[svg,setSvg]=(0,hooks_1.useState)("");return(0,hooks_1.useEffect)((()=>{var _a,_b;const qrcode=new qrcode_svg_1.default({content:props.content,background:props.bgColor||"#ffffff",color:props.fgColor||"#000000",container:"svg",ecl:"M",width:null!==(_a=props.width)&&void 0!==_a?_a:256,height:null!==(_b=props.height)&&void 0!==_b?_b:256,padding:0,image:props.image}),base64=Buffer.from(qrcode.svg(),"utf8").toString("base64");setSvg(`data:image/svg+xml;base64,${base64}`)}),[props.bgColor,props.content,props.fgColor,props.height,props.image,props.width]),svg?(0,preact_1.h)("img",{src:svg,alt:"QR Code"}):null};exports.QRCode=QRCode;

/***/ }),

/***/ 459003:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]=".-cbwsdk-css-reset .-cbwsdk-redirect-dialog-backdrop{position:fixed;top:0;left:0;right:0;bottom:0;transition:opacity .25s;background-color:rgba(10,11,13,.5)}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-backdrop-hidden{opacity:0}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box{display:block;position:fixed;top:50%;left:50%;transform:translate(-50%, -50%);padding:20px;border-radius:8px;background-color:#fff;color:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box p{display:block;font-weight:400;font-size:14px;line-height:20px;padding-bottom:12px;color:#5b636e}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box button{appearance:none;border:none;background:none;color:#0052ff;padding:0;text-decoration:none;display:block;font-weight:600;font-size:16px;line-height:24px}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box.dark{background-color:#0a0b0d;color:#fff}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box.dark button{color:#0052ff}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box.light{background-color:#fff;color:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-redirect-dialog-box.light button{color:#0052ff}";

/***/ }),

/***/ 460014:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.RedirectDialog=void 0;const clsx_1=__importDefault(__webpack_require__(307222)),preact_1=__webpack_require__(637499),cssReset_1=__webpack_require__(433515),Snackbar_1=__webpack_require__(976018),RedirectDialog_css_1=__importDefault(__webpack_require__(459003));class RedirectDialog{constructor(){this.root=null}attach(){const el=document.documentElement;this.root=document.createElement("div"),this.root.className="-cbwsdk-css-reset",el.appendChild(this.root),(0,cssReset_1.injectCssReset)()}present(props){this.render(props)}clear(){this.render(null)}render(props){this.root&&((0,preact_1.render)(null,this.root),props&&(0,preact_1.render)((0,preact_1.h)(RedirectDialogContent,Object.assign({},props,{onDismiss:()=>{this.clear()}})),this.root))}}exports.RedirectDialog=RedirectDialog;const RedirectDialogContent=({title:title,buttonText:buttonText,darkMode:darkMode,onButtonClick:onButtonClick,onDismiss:onDismiss})=>{const theme=darkMode?"dark":"light";return(0,preact_1.h)(Snackbar_1.SnackbarContainer,{darkMode:darkMode},(0,preact_1.h)("div",{class:"-cbwsdk-redirect-dialog"},(0,preact_1.h)("style",null,RedirectDialog_css_1.default),(0,preact_1.h)("div",{class:"-cbwsdk-redirect-dialog-backdrop",onClick:onDismiss}),(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-redirect-dialog-box",theme)},(0,preact_1.h)("p",null,title),(0,preact_1.h)("button",{onClick:onButtonClick},buttonText))))};

/***/ }),

/***/ 255912:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]=".-cbwsdk-css-reset .-gear-container{margin-left:16px !important;margin-right:9px !important;display:flex;align-items:center;justify-content:center;width:24px;height:24px;transition:opacity .25s}.-cbwsdk-css-reset .-gear-container *{user-select:none}.-cbwsdk-css-reset .-gear-container svg{opacity:0;position:absolute}.-cbwsdk-css-reset .-gear-icon{height:12px;width:12px;z-index:10000}.-cbwsdk-css-reset .-cbwsdk-snackbar{align-items:flex-end;display:flex;flex-direction:column;position:fixed;right:0;top:0;z-index:2147483647}.-cbwsdk-css-reset .-cbwsdk-snackbar *{user-select:none}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance{display:flex;flex-direction:column;margin:8px 16px 0 16px;overflow:visible;text-align:left;transform:translateX(0);transition:opacity .25s,transform .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-header:hover .-gear-container svg{opacity:1}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-header{display:flex;align-items:center;background:#fff;overflow:hidden;border:1px solid #e7ebee;box-sizing:border-box;border-radius:8px;cursor:pointer}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-header-cblogo{margin:8px 8px 8px 8px}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-header *{cursor:pointer}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-header-message{color:#000;font-size:13px;line-height:1.5;user-select:none}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu{background:#fff;transition:opacity .25s ease-in-out,transform .25s linear,visibility 0s;visibility:hidden;border:1px solid #e7ebee;box-sizing:border-box;border-radius:8px;opacity:0;flex-direction:column;padding-left:8px;padding-right:8px}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item:last-child{margin-bottom:8px !important}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item:hover{background:#f5f7f8;border-radius:6px;transition:background .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item:hover span{color:#050f19;transition:color .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item:hover svg path{fill:#000;transition:fill .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item{visibility:inherit;height:35px;margin-top:8px;margin-bottom:0;display:flex;flex-direction:row;align-items:center;padding:8px;cursor:pointer}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item *{visibility:inherit;cursor:pointer}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item-is-red:hover{background:rgba(223,95,103,.2);transition:background .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item-is-red:hover *{cursor:pointer}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item-is-red:hover svg path{fill:#df5f67;transition:fill .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item-is-red:hover span{color:#df5f67;transition:color .25s}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-menu-item-info{color:#aaa;font-size:13px;margin:0 8px 0 32px;position:absolute}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-hidden{opacity:0;text-align:left;transform:translateX(25%);transition:opacity .5s linear}.-cbwsdk-css-reset .-cbwsdk-snackbar-instance-expanded .-cbwsdk-snackbar-instance-menu{opacity:1;display:flex;transform:translateY(8px);visibility:visible}";

/***/ }),

/***/ 928947:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.SnackbarInstance=exports.SnackbarContainer=exports.Snackbar=void 0;const clsx_1=__importDefault(__webpack_require__(307222)),preact_1=__webpack_require__(637499),hooks_1=__webpack_require__(502542),Snackbar_css_1=__importDefault(__webpack_require__(255912)),cblogo="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTEuNDkyIDEwLjQxOWE4LjkzIDguOTMgMCAwMTguOTMtOC45M2gxMS4xNjNhOC45MyA4LjkzIDAgMDE4LjkzIDguOTN2MTEuMTYzYTguOTMgOC45MyAwIDAxLTguOTMgOC45M0gxMC40MjJhOC45MyA4LjkzIDAgMDEtOC45My04LjkzVjEwLjQxOXoiIGZpbGw9IiMxNjUyRjAiLz48cGF0aCBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGNsaXAtcnVsZT0iZXZlbm9kZCIgZD0iTTEwLjQxOSAwSDIxLjU4QzI3LjMzNSAwIDMyIDQuNjY1IDMyIDEwLjQxOVYyMS41OEMzMiAyNy4zMzUgMjcuMzM1IDMyIDIxLjU4MSAzMkgxMC40MkM0LjY2NSAzMiAwIDI3LjMzNSAwIDIxLjU4MVYxMC40MkMwIDQuNjY1IDQuNjY1IDAgMTAuNDE5IDB6bTAgMS40ODhhOC45MyA4LjkzIDAgMDAtOC45MyA4LjkzdjExLjE2M2E4LjkzIDguOTMgMCAwMDguOTMgOC45M0gyMS41OGE4LjkzIDguOTMgMCAwMDguOTMtOC45M1YxMC40MmE4LjkzIDguOTMgMCAwMC04LjkzLTguOTNIMTAuNDJ6IiBmaWxsPSIjZmZmIi8+PHBhdGggZmlsbC1ydWxlPSJldmVub2RkIiBjbGlwLXJ1bGU9ImV2ZW5vZGQiIGQ9Ik0xNS45OTggMjYuMDQ5Yy01LjU0OSAwLTEwLjA0Ny00LjQ5OC0xMC4wNDctMTAuMDQ3IDAtNS41NDggNC40OTgtMTAuMDQ2IDEwLjA0Ny0xMC4wNDYgNS41NDggMCAxMC4wNDYgNC40OTggMTAuMDQ2IDEwLjA0NiAwIDUuNTQ5LTQuNDk4IDEwLjA0Ny0xMC4wNDYgMTAuMDQ3eiIgZmlsbD0iI2ZmZiIvPjxwYXRoIGQ9Ik0xMi43NjIgMTQuMjU0YzAtLjgyMi42NjctMS40ODkgMS40ODktMS40ODloMy40OTdjLjgyMiAwIDEuNDg4LjY2NiAxLjQ4OCAxLjQ4OXYzLjQ5N2MwIC44MjItLjY2NiAxLjQ4OC0xLjQ4OCAxLjQ4OGgtMy40OTdhMS40ODggMS40ODggMCAwMS0xLjQ4OS0xLjQ4OHYtMy40OTh6IiBmaWxsPSIjMTY1MkYwIi8+PC9zdmc+",gearIcon="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTIiIGhlaWdodD0iMTIiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTEyIDYuNzV2LTEuNWwtMS43Mi0uNTdjLS4wOC0uMjctLjE5LS41Mi0uMzItLjc3bC44MS0xLjYyLTEuMDYtMS4wNi0xLjYyLjgxYy0uMjQtLjEzLS41LS4yNC0uNzctLjMyTDYuNzUgMGgtMS41bC0uNTcgMS43MmMtLjI3LjA4LS41My4xOS0uNzcuMzJsLTEuNjItLjgxLTEuMDYgMS4wNi44MSAxLjYyYy0uMTMuMjQtLjI0LjUtLjMyLjc3TDAgNS4yNXYxLjVsMS43Mi41N2MuMDguMjcuMTkuNTMuMzIuNzdsLS44MSAxLjYyIDEuMDYgMS4wNiAxLjYyLS44MWMuMjQuMTMuNS4yMy43Ny4zMkw1LjI1IDEyaDEuNWwuNTctMS43MmMuMjctLjA4LjUyLS4xOS43Ny0uMzJsMS42Mi44MSAxLjA2LTEuMDYtLjgxLTEuNjJjLjEzLS4yNC4yMy0uNS4zMi0uNzdMMTIgNi43NXpNNiA4LjVhMi41IDIuNSAwIDAxMC01IDIuNSAyLjUgMCAwMTAgNXoiIGZpbGw9IiMwNTBGMTkiLz48L3N2Zz4=";class Snackbar{constructor(options){this.items=new Map,this.nextItemKey=0,this.root=null,this.darkMode=options.darkMode}attach(el){this.root=document.createElement("div"),this.root.className="-cbwsdk-snackbar-root",el.appendChild(this.root),this.render()}presentItem(itemProps){const key=this.nextItemKey++;return this.items.set(key,itemProps),this.render(),()=>{this.items.delete(key),this.render()}}clear(){this.items.clear(),this.render()}render(){this.root&&(0,preact_1.render)((0,preact_1.h)("div",null,(0,preact_1.h)(exports.SnackbarContainer,{darkMode:this.darkMode},Array.from(this.items.entries()).map((([key,itemProps])=>(0,preact_1.h)(exports.SnackbarInstance,Object.assign({},itemProps,{key:key})))))),this.root)}}exports.Snackbar=Snackbar;const SnackbarContainer=props=>(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-snackbar-container")},(0,preact_1.h)("style",null,Snackbar_css_1.default),(0,preact_1.h)("div",{class:"-cbwsdk-snackbar"},props.children));exports.SnackbarContainer=SnackbarContainer;const SnackbarInstance=({autoExpand:autoExpand,message:message,menuItems:menuItems})=>{const[hidden,setHidden]=(0,hooks_1.useState)(!0),[expanded,setExpanded]=(0,hooks_1.useState)(null!=autoExpand&&autoExpand);(0,hooks_1.useEffect)((()=>{const timers=[window.setTimeout((()=>{setHidden(!1)}),1),window.setTimeout((()=>{setExpanded(!0)}),1e4)];return()=>{timers.forEach(window.clearTimeout)}}));return(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-snackbar-instance",hidden&&"-cbwsdk-snackbar-instance-hidden",expanded&&"-cbwsdk-snackbar-instance-expanded")},(0,preact_1.h)("div",{class:"-cbwsdk-snackbar-instance-header",onClick:()=>{setExpanded(!expanded)}},(0,preact_1.h)("img",{src:cblogo,class:"-cbwsdk-snackbar-instance-header-cblogo"})," ",(0,preact_1.h)("div",{class:"-cbwsdk-snackbar-instance-header-message"},message),(0,preact_1.h)("div",{class:"-gear-container"},!expanded&&(0,preact_1.h)("svg",{width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",xmlns:"http://www.w3.org/2000/svg"},(0,preact_1.h)("circle",{cx:"12",cy:"12",r:"12",fill:"#F5F7F8"})),(0,preact_1.h)("img",{src:gearIcon,class:"-gear-icon",title:"Expand"}))),menuItems&&menuItems.length>0&&(0,preact_1.h)("div",{class:"-cbwsdk-snackbar-instance-menu"},menuItems.map(((action,i)=>(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-snackbar-instance-menu-item",action.isRed&&"-cbwsdk-snackbar-instance-menu-item-is-red"),onClick:action.onClick,key:i},(0,preact_1.h)("svg",{width:action.svgWidth,height:action.svgHeight,viewBox:"0 0 10 11",fill:"none",xmlns:"http://www.w3.org/2000/svg"},(0,preact_1.h)("path",{"fill-rule":action.defaultFillRule,"clip-rule":action.defaultClipRule,d:action.path,fill:"#AAAAAA"})),(0,preact_1.h)("span",{class:(0,clsx_1.default)("-cbwsdk-snackbar-instance-menu-item-info",action.isRed&&"-cbwsdk-snackbar-instance-menu-item-info-is-red")},action.info))))))};exports.SnackbarInstance=SnackbarInstance;

/***/ }),

/***/ 976018:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __createBinding=this&&this.__createBinding||(Object.create?function(o,m,k,k2){void 0===k2&&(k2=k);var desc=Object.getOwnPropertyDescriptor(m,k);desc&&!("get"in desc?!m.__esModule:desc.writable||desc.configurable)||(desc={enumerable:!0,get:function(){return m[k]}}),Object.defineProperty(o,k2,desc)}:function(o,m,k,k2){void 0===k2&&(k2=k),o[k2]=m[k]}),__exportStar=this&&this.__exportStar||function(m,exports){for(var p in m)"default"===p||Object.prototype.hasOwnProperty.call(exports,p)||__createBinding(exports,m,p)};Object.defineProperty(exports, "__esModule", ({value:!0})),__exportStar(__webpack_require__(928947),exports);

/***/ }),

/***/ 30720:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]=".-cbwsdk-css-reset .-cbwsdk-spinner{display:inline-block}.-cbwsdk-css-reset .-cbwsdk-spinner svg{display:inline-block;animation:2s linear infinite -cbwsdk-spinner-svg}.-cbwsdk-css-reset .-cbwsdk-spinner svg circle{animation:1.9s ease-in-out infinite both -cbwsdk-spinner-circle;display:block;fill:rgba(0,0,0,0);stroke-dasharray:283;stroke-dashoffset:280;stroke-linecap:round;stroke-width:10px;transform-origin:50% 50%}@keyframes -cbwsdk-spinner-svg{0%{transform:rotateZ(0deg)}100%{transform:rotateZ(360deg)}}@keyframes -cbwsdk-spinner-circle{0%,25%{stroke-dashoffset:280;transform:rotate(0)}50%,75%{stroke-dashoffset:75;transform:rotate(45deg)}100%{stroke-dashoffset:280;transform:rotate(360deg)}}";

/***/ }),

/***/ 16196:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.Spinner=void 0;const preact_1=__webpack_require__(637499),Spinner_css_1=__importDefault(__webpack_require__(30720)),Spinner=props=>{var _a;const size=null!==(_a=props.size)&&void 0!==_a?_a:64,color=props.color||"#000";return(0,preact_1.h)("div",{class:"-cbwsdk-spinner"},(0,preact_1.h)("style",null,Spinner_css_1.default),(0,preact_1.h)("svg",{viewBox:"0 0 100 100",xmlns:"http://www.w3.org/2000/svg",style:{width:size,height:size}},(0,preact_1.h)("circle",{style:{cx:50,cy:50,r:45,stroke:color}})))};exports.Spinner=Spinner;

/***/ }),

/***/ 513799:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports["default"]=".-cbwsdk-css-reset .-cbwsdk-try-extension{display:flex;margin-top:12px;height:202px;width:700px;border-radius:12px;padding:30px}.-cbwsdk-css-reset .-cbwsdk-try-extension.light{background:#fff}.-cbwsdk-css-reset .-cbwsdk-try-extension.dark{background:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-try-extension-column-half{flex:50%}.-cbwsdk-css-reset .-cbwsdk-try-extension-heading{font-style:normal;font-weight:500;font-size:25px;line-height:32px;margin:0;max-width:204px}.-cbwsdk-css-reset .-cbwsdk-try-extension-heading.light{color:#0a0b0d}.-cbwsdk-css-reset .-cbwsdk-try-extension-heading.dark{color:#fff}.-cbwsdk-css-reset .-cbwsdk-try-extension-cta{appearance:none;border:none;background:none;color:#0052ff;cursor:pointer;padding:0;text-decoration:none;display:block;font-weight:600;font-size:16px;line-height:24px}.-cbwsdk-css-reset .-cbwsdk-try-extension-cta.light{color:#0052ff}.-cbwsdk-css-reset .-cbwsdk-try-extension-cta.dark{color:#588af5}.-cbwsdk-css-reset .-cbwsdk-try-extension-cta-wrapper{display:flex;align-items:center;margin-top:12px}.-cbwsdk-css-reset .-cbwsdk-try-extension-cta-icon{display:block;margin-left:4px;height:14px}.-cbwsdk-css-reset .-cbwsdk-try-extension-list{display:flex;flex-direction:column;justify-content:center;align-items:center;margin:0;padding:0;list-style:none;height:100%}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item{display:flex;align-items:center;flex-flow:nowrap;margin-top:24px}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item:first-of-type{margin-top:0}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-icon-wrapper{display:block}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-icon{display:flex;height:32px;width:32px;border-radius:50%}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-icon svg{margin:auto;display:block}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-icon.light{background:#eef0f3}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-icon.dark{background:#1e2025}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-copy{display:block;font-weight:400;font-size:14px;line-height:20px;padding-left:12px}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-copy.light{color:#5b636e}.-cbwsdk-css-reset .-cbwsdk-try-extension-list-item-copy.dark{color:#8a919e}";

/***/ }),

/***/ 965038:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.TryExtensionContent=void 0;const clsx_1=__importDefault(__webpack_require__(307222)),preact_1=__webpack_require__(637499),hooks_1=__webpack_require__(502542),ArrowLeftIcon_1=__webpack_require__(883577),LaptopIcon_1=__webpack_require__(4572),SafeIcon_1=__webpack_require__(191004),TryExtensionContent_css_1=__importDefault(__webpack_require__(513799));function TryExtensionContent({theme:theme}){const[clicked,setClicked]=(0,hooks_1.useState)(!1),handleInstallClick=(0,hooks_1.useCallback)((()=>{window.open("https://api.wallet.coinbase.com/rpc/v2/desktop/chrome","_blank")}),[]),handleClick=(0,hooks_1.useCallback)((()=>{clicked?window.location.reload():(handleInstallClick(),setClicked(!0))}),[handleInstallClick,clicked]);return(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-try-extension",theme)},(0,preact_1.h)("style",null,TryExtensionContent_css_1.default),(0,preact_1.h)("div",{class:"-cbwsdk-try-extension-column-half"},(0,preact_1.h)("h3",{class:(0,clsx_1.default)("-cbwsdk-try-extension-heading",theme)},"Or try the Coinbase Wallet browser extension"),(0,preact_1.h)("div",{class:"-cbwsdk-try-extension-cta-wrapper"},(0,preact_1.h)("button",{class:(0,clsx_1.default)("-cbwsdk-try-extension-cta",theme),onClick:handleClick},clicked?"Refresh":"Install"),(0,preact_1.h)("div",null,!clicked&&(0,preact_1.h)(ArrowLeftIcon_1.ArrowLeftIcon,{class:"-cbwsdk-try-extension-cta-icon",fill:"light"===theme?"#0052FF":"#588AF5"})))),(0,preact_1.h)("div",{class:"-cbwsdk-try-extension-column-half"},(0,preact_1.h)("ul",{class:"-cbwsdk-try-extension-list"},(0,preact_1.h)("li",{class:"-cbwsdk-try-extension-list-item"},(0,preact_1.h)("div",{class:"-cbwsdk-try-extension-list-item-icon-wrapper"},(0,preact_1.h)("span",{class:(0,clsx_1.default)("-cbwsdk-try-extension-list-item-icon",theme)},(0,preact_1.h)(LaptopIcon_1.LaptopIcon,{fill:"light"===theme?"#0A0B0D":"#FFFFFF"}))),(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-try-extension-list-item-copy",theme)},"Connect with dapps with just one click on your desktop browser")),(0,preact_1.h)("li",{class:"-cbwsdk-try-extension-list-item"},(0,preact_1.h)("div",{class:"-cbwsdk-try-extension-list-item-icon-wrapper"},(0,preact_1.h)("span",{class:(0,clsx_1.default)("-cbwsdk-try-extension-list-item-icon",theme)},(0,preact_1.h)(SafeIcon_1.SafeIcon,{fill:"light"===theme?"#0A0B0D":"#FFFFFF"}))),(0,preact_1.h)("div",{class:(0,clsx_1.default)("-cbwsdk-try-extension-list-item-copy",theme)},"Add an additional layer of security by using a supported Ledger hardware wallet")))))}exports.TryExtensionContent=TryExtensionContent;

/***/ }),

/***/ 883577:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.ArrowLeftIcon=void 0;const preact_1=__webpack_require__(637499);function ArrowLeftIcon(props){return(0,preact_1.h)("svg",Object.assign({width:"16",height:"16",viewBox:"0 0 16 16",xmlns:"http://www.w3.org/2000/svg"},props),(0,preact_1.h)("path",{d:"M8.60675 0.155884L7.37816 1.28209L12.7723 7.16662H0V8.83328H12.6548L6.82149 14.6666L8 15.8451L15.8201 8.02501L8.60675 0.155884Z"}))}exports.ArrowLeftIcon=ArrowLeftIcon;

/***/ }),

/***/ 549917:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.CloseIcon=void 0;const preact_1=__webpack_require__(637499);function CloseIcon(props){return(0,preact_1.h)("svg",Object.assign({width:"40",height:"40",viewBox:"0 0 40 40",fill:"none",xmlns:"http://www.w3.org/2000/svg"},props),(0,preact_1.h)("path",{d:"M13.7677 13L12.3535 14.4142L18.3535 20.4142L12.3535 26.4142L13.7677 27.8284L19.7677 21.8284L25.7677 27.8284L27.1819 26.4142L21.1819 20.4142L27.1819 14.4142L25.7677 13L19.7677 19L13.7677 13Z"}))}exports.CloseIcon=CloseIcon;

/***/ }),

/***/ 873790:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.CoinbaseWalletRound=void 0;const preact_1=__webpack_require__(637499);function CoinbaseWalletRound(props){return(0,preact_1.h)("svg",Object.assign({width:"28",height:"28",viewBox:"0 0 28 28",fill:"none",xmlns:"http://www.w3.org/2000/svg"},props),(0,preact_1.h)("circle",{cx:"14",cy:"14",r:"14",fill:"#0052FF"}),(0,preact_1.h)("path",{d:"M23.8521 14.0003C23.8521 19.455 19.455 23.8521 14.0003 23.8521C8.54559 23.8521 4.14844 19.455 4.14844 14.0003C4.14844 8.54559 8.54559 4.14844 14.0003 4.14844C19.455 4.14844 23.8521 8.54559 23.8521 14.0003Z",fill:"white"}),(0,preact_1.h)("path",{d:"M11.1855 12.5042C11.1855 12.0477 11.1855 11.7942 11.2835 11.642C11.3814 11.4899 11.4793 11.3377 11.6261 11.287C11.8219 11.1855 12.0178 11.1855 12.5073 11.1855H15.4934C15.983 11.1855 16.1788 11.1855 16.3746 11.287C16.5215 11.3884 16.6683 11.4899 16.7173 11.642C16.8152 11.8449 16.8152 12.0477 16.8152 12.5042V15.4965C16.8152 15.953 16.8152 16.2066 16.7173 16.3587C16.6194 16.5109 16.5215 16.663 16.3746 16.7137C16.1788 16.8152 15.983 16.8152 15.4934 16.8152H12.5073C12.0178 16.8152 11.8219 16.8152 11.6261 16.7137C11.4793 16.6123 11.3324 16.5109 11.2835 16.3587C11.1855 16.1558 11.1855 15.953 11.1855 15.4965V12.5042Z",fill:"#0052FF"}))}exports.CoinbaseWalletRound=CoinbaseWalletRound;

/***/ }),

/***/ 4572:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.LaptopIcon=void 0;const preact_1=__webpack_require__(637499);function LaptopIcon(props){return(0,preact_1.h)("svg",Object.assign({width:"14",height:"14",viewBox:"0 0 14 14",xmlns:"http://www.w3.org/2000/svg"},props),(0,preact_1.h)("path",{d:"M1.8001 2.2002H12.2001V9.40019H1.8001V2.2002ZM3.4001 3.8002V7.80019H10.6001V3.8002H3.4001Z"}),(0,preact_1.h)("path",{d:"M13.4001 10.2002H0.600098C0.600098 11.0838 1.31644 11.8002 2.2001 11.8002H11.8001C12.6838 11.8002 13.4001 11.0838 13.4001 10.2002Z"}))}exports.LaptopIcon=LaptopIcon;

/***/ }),

/***/ 313948:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.QRCodeIcon=void 0;const preact_1=__webpack_require__(637499);function QRCodeIcon(props){return(0,preact_1.h)("svg",Object.assign({width:"18",height:"18",viewBox:"0 0 24 24",xmlns:"http://www.w3.org/2000/svg"},props),(0,preact_1.h)("path",{d:"M3 3V8.99939L5 8.99996V5H9V3H3Z"}),(0,preact_1.h)("path",{d:"M15 21L21 21V15.0006L19 15V19L15 19V21Z"}),(0,preact_1.h)("path",{d:"M21 9H19V5H15.0006L15 3H21V9Z"}),(0,preact_1.h)("path",{d:"M3 15V21H8.99939L8.99996 19H5L5 15H3Z"}))}exports.QRCodeIcon=QRCodeIcon;

/***/ }),

/***/ 191004:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.SafeIcon=void 0;const preact_1=__webpack_require__(637499);function SafeIcon(props){return(0,preact_1.h)("svg",Object.assign({width:"14",height:"14",viewBox:"0 0 14 14",xmlns:"http://www.w3.org/2000/svg"},props),(0,preact_1.h)("path",{"fill-rule":"evenodd","clip-rule":"evenodd",d:"M0.600098 0.600098V11.8001H13.4001V0.600098H0.600098ZM7.0001 9.2001C5.3441 9.2001 4.0001 7.8561 4.0001 6.2001C4.0001 4.5441 5.3441 3.2001 7.0001 3.2001C8.6561 3.2001 10.0001 4.5441 10.0001 6.2001C10.0001 7.8561 8.6561 9.2001 7.0001 9.2001ZM0.600098 12.6001H3.8001V13.4001H0.600098V12.6001ZM10.2001 12.6001H13.4001V13.4001H10.2001V12.6001ZM8.8001 6.2001C8.8001 7.19421 7.99421 8.0001 7.0001 8.0001C6.00598 8.0001 5.2001 7.19421 5.2001 6.2001C5.2001 5.20598 6.00598 4.4001 7.0001 4.4001C7.99421 4.4001 8.8001 5.20598 8.8001 6.2001Z"}))}exports.SafeIcon=SafeIcon;

/***/ }),

/***/ 165300:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const util=__webpack_require__(964245),BN=__webpack_require__(315345);function elementaryName(name){return name.startsWith("int[")?"int256"+name.slice(3):"int"===name?"int256":name.startsWith("uint[")?"uint256"+name.slice(4):"uint"===name?"uint256":name.startsWith("fixed[")?"fixed128x128"+name.slice(5):"fixed"===name?"fixed128x128":name.startsWith("ufixed[")?"ufixed128x128"+name.slice(6):"ufixed"===name?"ufixed128x128":name}function parseTypeN(type){return parseInt(/^\D+(\d+)$/.exec(type)[1],10)}function parseTypeNxM(type){var tmp=/^\D+(\d+)x(\d+)$/.exec(type);return[parseInt(tmp[1],10),parseInt(tmp[2],10)]}function parseTypeArray(type){var tmp=type.match(/(.*)\[(.*?)\]$/);return tmp?""===tmp[2]?"dynamic":parseInt(tmp[2],10):null}function parseNumber(arg){var type=typeof arg;if("string"===type)return util.isHexString(arg)?new BN(util.stripHexPrefix(arg),16):new BN(arg,10);if("number"===type)return new BN(arg);if(arg.toArray)return arg;throw new Error("Argument is not a number")}function encodeSingle(type,arg){var size,num,ret,i;if("address"===type)return encodeSingle("uint160",parseNumber(arg));if("bool"===type)return encodeSingle("uint8",arg?1:0);if("string"===type)return encodeSingle("bytes",new Buffer(arg,"utf8"));if(isArray(type)){if(void 0===arg.length)throw new Error("Not an array?");if("dynamic"!==(size=parseTypeArray(type))&&0!==size&&arg.length>size)throw new Error("Elements exceed array size: "+size);for(i in ret=[],type=type.slice(0,type.lastIndexOf("[")),"string"==typeof arg&&(arg=JSON.parse(arg)),arg)ret.push(encodeSingle(type,arg[i]));if("dynamic"===size){var length=encodeSingle("uint256",arg.length);ret.unshift(length)}return Buffer.concat(ret)}if("bytes"===type)return arg=new Buffer(arg),ret=Buffer.concat([encodeSingle("uint256",arg.length),arg]),arg.length%32!=0&&(ret=Buffer.concat([ret,util.zeros(32-arg.length%32)])),ret;if(type.startsWith("bytes")){if((size=parseTypeN(type))<1||size>32)throw new Error("Invalid bytes<N> width: "+size);return util.setLengthRight(arg,32)}if(type.startsWith("uint")){if((size=parseTypeN(type))%8||size<8||size>256)throw new Error("Invalid uint<N> width: "+size);if((num=parseNumber(arg)).bitLength()>size)throw new Error("Supplied uint exceeds width: "+size+" vs "+num.bitLength());if(num<0)throw new Error("Supplied uint is negative");return num.toArrayLike(Buffer,"be",32)}if(type.startsWith("int")){if((size=parseTypeN(type))%8||size<8||size>256)throw new Error("Invalid int<N> width: "+size);if((num=parseNumber(arg)).bitLength()>size)throw new Error("Supplied int exceeds width: "+size+" vs "+num.bitLength());return num.toTwos(256).toArrayLike(Buffer,"be",32)}if(type.startsWith("ufixed")){if(size=parseTypeNxM(type),(num=parseNumber(arg))<0)throw new Error("Supplied ufixed is negative");return encodeSingle("uint256",num.mul(new BN(2).pow(new BN(size[1]))))}if(type.startsWith("fixed"))return size=parseTypeNxM(type),encodeSingle("int256",parseNumber(arg).mul(new BN(2).pow(new BN(size[1]))));throw new Error("Unsupported or invalid type: "+type)}function isDynamic(type){return"string"===type||"bytes"===type||"dynamic"===parseTypeArray(type)}function isArray(type){return type.lastIndexOf("]")===type.length-1}function rawEncode(types,values){var output=[],data=[],headLength=32*types.length;for(var i in types){var type=elementaryName(types[i]),cur=encodeSingle(type,values[i]);isDynamic(type)?(output.push(encodeSingle("uint256",headLength)),data.push(cur),headLength+=cur.length):output.push(cur)}return Buffer.concat(output.concat(data))}function solidityPack(types,values){if(types.length!==values.length)throw new Error("Number of types are not matching the values");for(var size,num,ret=[],i=0;i<types.length;i++){var type=elementaryName(types[i]),value=values[i];if("bytes"===type)ret.push(value);else if("string"===type)ret.push(new Buffer(value,"utf8"));else if("bool"===type)ret.push(new Buffer(value?"01":"00","hex"));else if("address"===type)ret.push(util.setLength(value,20));else if(type.startsWith("bytes")){if((size=parseTypeN(type))<1||size>32)throw new Error("Invalid bytes<N> width: "+size);ret.push(util.setLengthRight(value,size))}else if(type.startsWith("uint")){if((size=parseTypeN(type))%8||size<8||size>256)throw new Error("Invalid uint<N> width: "+size);if((num=parseNumber(value)).bitLength()>size)throw new Error("Supplied uint exceeds width: "+size+" vs "+num.bitLength());ret.push(num.toArrayLike(Buffer,"be",size/8))}else{if(!type.startsWith("int"))throw new Error("Unsupported or invalid type: "+type);if((size=parseTypeN(type))%8||size<8||size>256)throw new Error("Invalid int<N> width: "+size);if((num=parseNumber(value)).bitLength()>size)throw new Error("Supplied int exceeds width: "+size+" vs "+num.bitLength());ret.push(num.toTwos(size).toArrayLike(Buffer,"be",size/8))}}return Buffer.concat(ret)}function soliditySHA3(types,values){return util.keccak(solidityPack(types,values))}module.exports={rawEncode:rawEncode,solidityPack:solidityPack,soliditySHA3:soliditySHA3};

/***/ }),

/***/ 333077:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const util=__webpack_require__(964245),abi=__webpack_require__(165300),TYPED_MESSAGE_SCHEMA={type:"object",properties:{types:{type:"object",additionalProperties:{type:"array",items:{type:"object",properties:{name:{type:"string"},type:{type:"string"}},required:["name","type"]}}},primaryType:{type:"string"},domain:{type:"object"},message:{type:"object"}},required:["types","primaryType","domain","message"]},TypedDataUtils={encodeData(primaryType,data,types,useV4=!0){const encodedTypes=["bytes32"],encodedValues=[this.hashType(primaryType,types)];if(useV4){const encodeField=(name,type,value)=>{if(void 0!==types[type])return["bytes32",null==value?"0x0000000000000000000000000000000000000000000000000000000000000000":util.keccak(this.encodeData(type,value,types,useV4))];if(void 0===value)throw new Error(`missing value for field ${name} of type ${type}`);if("bytes"===type)return["bytes32",util.keccak(value)];if("string"===type)return"string"==typeof value&&(value=Buffer.from(value,"utf8")),["bytes32",util.keccak(value)];if(type.lastIndexOf("]")===type.length-1){const parsedType=type.slice(0,type.lastIndexOf("[")),typeValuePairs=value.map((item=>encodeField(name,parsedType,item)));return["bytes32",util.keccak(abi.rawEncode(typeValuePairs.map((([type])=>type)),typeValuePairs.map((([,value])=>value))))]}return[type,value]};for(const field of types[primaryType]){const[type,value]=encodeField(field.name,field.type,data[field.name]);encodedTypes.push(type),encodedValues.push(value)}}else for(const field of types[primaryType]){let value=data[field.name];if(void 0!==value)if("bytes"===field.type)encodedTypes.push("bytes32"),value=util.keccak(value),encodedValues.push(value);else if("string"===field.type)encodedTypes.push("bytes32"),"string"==typeof value&&(value=Buffer.from(value,"utf8")),value=util.keccak(value),encodedValues.push(value);else if(void 0!==types[field.type])encodedTypes.push("bytes32"),value=util.keccak(this.encodeData(field.type,value,types,useV4)),encodedValues.push(value);else{if(field.type.lastIndexOf("]")===field.type.length-1)throw new Error("Arrays currently unimplemented in encodeData");encodedTypes.push(field.type),encodedValues.push(value)}}return abi.rawEncode(encodedTypes,encodedValues)},encodeType(primaryType,types){let result="",deps=this.findTypeDependencies(primaryType,types).filter((dep=>dep!==primaryType));deps=[primaryType].concat(deps.sort());for(const type of deps){if(!types[type])throw new Error("No type definition specified: "+type);result+=type+"("+types[type].map((({name:name,type:type})=>type+" "+name)).join(",")+")"}return result},findTypeDependencies(primaryType,types,results=[]){if(primaryType=primaryType.match(/^\w*/)[0],results.includes(primaryType)||void 0===types[primaryType])return results;results.push(primaryType);for(const field of types[primaryType])for(const dep of this.findTypeDependencies(field.type,types,results))!results.includes(dep)&&results.push(dep);return results},hashStruct(primaryType,data,types,useV4=!0){return util.keccak(this.encodeData(primaryType,data,types,useV4))},hashType(primaryType,types){return util.keccak(this.encodeType(primaryType,types))},sanitizeData(data){const sanitizedData={};for(const key in TYPED_MESSAGE_SCHEMA.properties)data[key]&&(sanitizedData[key]=data[key]);return sanitizedData.types&&(sanitizedData.types=Object.assign({EIP712Domain:[]},sanitizedData.types)),sanitizedData},hash(typedData,useV4=!0){const sanitizedData=this.sanitizeData(typedData),parts=[Buffer.from("1901","hex")];return parts.push(this.hashStruct("EIP712Domain",sanitizedData.domain,sanitizedData.types,useV4)),"EIP712Domain"!==sanitizedData.primaryType&&parts.push(this.hashStruct(sanitizedData.primaryType,sanitizedData.message,sanitizedData.types,useV4)),util.keccak(Buffer.concat(parts))}};function typedSignatureHashLegacy(typedData){const error=new Error("Expect argument to be non-empty array");if("object"!=typeof typedData||!typedData.length)throw error;const data=typedData.map((function(e){return"bytes"===e.type?util.toBuffer(e.value):e.value})),types=typedData.map((function(e){return e.type})),schema=typedData.map((function(e){if(!e.name)throw error;return e.type+" "+e.name}));return abi.soliditySHA3(["bytes32","bytes32"],[abi.soliditySHA3(new Array(typedData.length).fill("string"),schema),abi.soliditySHA3(types,data)])}module.exports={TYPED_MESSAGE_SCHEMA:TYPED_MESSAGE_SCHEMA,TypedDataUtils:TypedDataUtils,hashForSignTypedDataLegacy:function(msgParams){return typedSignatureHashLegacy(msgParams.data)},hashForSignTypedData_v3:function(msgParams){return TypedDataUtils.hash(msgParams.data,!1)},hashForSignTypedData_v4:function(msgParams){return TypedDataUtils.hash(msgParams.data)}};

/***/ }),

/***/ 964245:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const createKeccakHash=__webpack_require__(202398),BN=__webpack_require__(315345);function zeros(bytes){return Buffer.allocUnsafe(bytes).fill(0)}function setLength(msg,length,right){const buf=zeros(length);return msg=toBuffer(msg),right?msg.length<length?(msg.copy(buf),buf):msg.slice(0,length):msg.length<length?(msg.copy(buf,length-msg.length),buf):msg.slice(-length)}function setLengthRight(msg,length){return setLength(msg,length,!0)}function toBuffer(v){if(!Buffer.isBuffer(v))if(Array.isArray(v))v=Buffer.from(v);else if("string"==typeof v)v=isHexString(v)?Buffer.from(padToEven(stripHexPrefix(v)),"hex"):Buffer.from(v);else if("number"==typeof v)v=intToBuffer(v);else if(null==v)v=Buffer.allocUnsafe(0);else if(BN.isBN(v))v=v.toArrayLike(Buffer);else{if(!v.toArray)throw new Error("invalid type");v=Buffer.from(v.toArray())}return v}function bufferToHex(buf){return"0x"+(buf=toBuffer(buf)).toString("hex")}function keccak(a,bits){return a=toBuffer(a),bits||(bits=256),createKeccakHash("keccak"+bits).update(a).digest()}function padToEven(str){return str.length%2?"0"+str:str}function isHexString(str){return"string"==typeof str&&str.match(/^0x[0-9A-Fa-f]*$/)}function stripHexPrefix(str){return"string"==typeof str&&str.startsWith("0x")?str.slice(2):str}module.exports={zeros:zeros,setLength:setLength,setLengthRight:setLengthRight,isHexString:isHexString,stripHexPrefix:stripHexPrefix,toBuffer:toBuffer,bufferToHex:bufferToHex,keccak:keccak};

/***/ }),

/***/ 264624:
/***/ ((module) => {

function QR8bitByte(data){this.mode=QRMode.MODE_8BIT_BYTE,this.data=data,this.parsedData=[];for(var i=0,l=this.data.length;i<l;i++){var byteArray=[],code=this.data.charCodeAt(i);code>65536?(byteArray[0]=240|(1835008&code)>>>18,byteArray[1]=128|(258048&code)>>>12,byteArray[2]=128|(4032&code)>>>6,byteArray[3]=128|63&code):code>2048?(byteArray[0]=224|(61440&code)>>>12,byteArray[1]=128|(4032&code)>>>6,byteArray[2]=128|63&code):code>128?(byteArray[0]=192|(1984&code)>>>6,byteArray[1]=128|63&code):byteArray[0]=code,this.parsedData.push(byteArray)}this.parsedData=Array.prototype.concat.apply([],this.parsedData),this.parsedData.length!=this.data.length&&(this.parsedData.unshift(191),this.parsedData.unshift(187),this.parsedData.unshift(239))}function QRCodeModel(typeNumber,errorCorrectLevel){this.typeNumber=typeNumber,this.errorCorrectLevel=errorCorrectLevel,this.modules=null,this.moduleCount=0,this.dataCache=null,this.dataList=[]}QR8bitByte.prototype={getLength:function(buffer){return this.parsedData.length},write:function(buffer){for(var i=0,l=this.parsedData.length;i<l;i++)buffer.put(this.parsedData[i],8)}},QRCodeModel.prototype={addData:function(data){var newData=new QR8bitByte(data);this.dataList.push(newData),this.dataCache=null},isDark:function(row,col){if(row<0||this.moduleCount<=row||col<0||this.moduleCount<=col)throw new Error(row+","+col);return this.modules[row][col]},getModuleCount:function(){return this.moduleCount},make:function(){this.makeImpl(!1,this.getBestMaskPattern())},makeImpl:function(test,maskPattern){this.moduleCount=4*this.typeNumber+17,this.modules=new Array(this.moduleCount);for(var row=0;row<this.moduleCount;row++){this.modules[row]=new Array(this.moduleCount);for(var col=0;col<this.moduleCount;col++)this.modules[row][col]=null}this.setupPositionProbePattern(0,0),this.setupPositionProbePattern(this.moduleCount-7,0),this.setupPositionProbePattern(0,this.moduleCount-7),this.setupPositionAdjustPattern(),this.setupTimingPattern(),this.setupTypeInfo(test,maskPattern),this.typeNumber>=7&&this.setupTypeNumber(test),null==this.dataCache&&(this.dataCache=QRCodeModel.createData(this.typeNumber,this.errorCorrectLevel,this.dataList)),this.mapData(this.dataCache,maskPattern)},setupPositionProbePattern:function(row,col){for(var r=-1;r<=7;r++)if(!(row+r<=-1||this.moduleCount<=row+r))for(var c=-1;c<=7;c++)col+c<=-1||this.moduleCount<=col+c||(this.modules[row+r][col+c]=0<=r&&r<=6&&(0==c||6==c)||0<=c&&c<=6&&(0==r||6==r)||2<=r&&r<=4&&2<=c&&c<=4)},getBestMaskPattern:function(){for(var minLostPoint=0,pattern=0,i=0;i<8;i++){this.makeImpl(!0,i);var lostPoint=QRUtil.getLostPoint(this);(0==i||minLostPoint>lostPoint)&&(minLostPoint=lostPoint,pattern=i)}return pattern},createMovieClip:function(target_mc,instance_name,depth){var qr_mc=target_mc.createEmptyMovieClip(instance_name,depth);this.make();for(var row=0;row<this.modules.length;row++)for(var y=1*row,col=0;col<this.modules[row].length;col++){var x=1*col;this.modules[row][col]&&(qr_mc.beginFill(0,100),qr_mc.moveTo(x,y),qr_mc.lineTo(x+1,y),qr_mc.lineTo(x+1,y+1),qr_mc.lineTo(x,y+1),qr_mc.endFill())}return qr_mc},setupTimingPattern:function(){for(var r=8;r<this.moduleCount-8;r++)null==this.modules[r][6]&&(this.modules[r][6]=r%2==0);for(var c=8;c<this.moduleCount-8;c++)null==this.modules[6][c]&&(this.modules[6][c]=c%2==0)},setupPositionAdjustPattern:function(){for(var pos=QRUtil.getPatternPosition(this.typeNumber),i=0;i<pos.length;i++)for(var j=0;j<pos.length;j++){var row=pos[i],col=pos[j];if(null==this.modules[row][col])for(var r=-2;r<=2;r++)for(var c=-2;c<=2;c++)this.modules[row+r][col+c]=-2==r||2==r||-2==c||2==c||0==r&&0==c}},setupTypeNumber:function(test){for(var bits=QRUtil.getBCHTypeNumber(this.typeNumber),i=0;i<18;i++){var mod=!test&&1==(bits>>i&1);this.modules[Math.floor(i/3)][i%3+this.moduleCount-8-3]=mod}for(i=0;i<18;i++){mod=!test&&1==(bits>>i&1);this.modules[i%3+this.moduleCount-8-3][Math.floor(i/3)]=mod}},setupTypeInfo:function(test,maskPattern){for(var data=this.errorCorrectLevel<<3|maskPattern,bits=QRUtil.getBCHTypeInfo(data),i=0;i<15;i++){var mod=!test&&1==(bits>>i&1);i<6?this.modules[i][8]=mod:i<8?this.modules[i+1][8]=mod:this.modules[this.moduleCount-15+i][8]=mod}for(i=0;i<15;i++){mod=!test&&1==(bits>>i&1);i<8?this.modules[8][this.moduleCount-i-1]=mod:i<9?this.modules[8][15-i-1+1]=mod:this.modules[8][15-i-1]=mod}this.modules[this.moduleCount-8][8]=!test},mapData:function(data,maskPattern){for(var inc=-1,row=this.moduleCount-1,bitIndex=7,byteIndex=0,col=this.moduleCount-1;col>0;col-=2)for(6==col&&col--;;){for(var c=0;c<2;c++)if(null==this.modules[row][col-c]){var dark=!1;byteIndex<data.length&&(dark=1==(data[byteIndex]>>>bitIndex&1)),QRUtil.getMask(maskPattern,row,col-c)&&(dark=!dark),this.modules[row][col-c]=dark,-1==--bitIndex&&(byteIndex++,bitIndex=7)}if((row+=inc)<0||this.moduleCount<=row){row-=inc,inc=-inc;break}}}},QRCodeModel.PAD0=236,QRCodeModel.PAD1=17,QRCodeModel.createData=function(typeNumber,errorCorrectLevel,dataList){for(var rsBlocks=QRRSBlock.getRSBlocks(typeNumber,errorCorrectLevel),buffer=new QRBitBuffer,i=0;i<dataList.length;i++){var data=dataList[i];buffer.put(data.mode,4),buffer.put(data.getLength(),QRUtil.getLengthInBits(data.mode,typeNumber)),data.write(buffer)}var totalDataCount=0;for(i=0;i<rsBlocks.length;i++)totalDataCount+=rsBlocks[i].dataCount;if(buffer.getLengthInBits()>8*totalDataCount)throw new Error("code length overflow. ("+buffer.getLengthInBits()+">"+8*totalDataCount+")");for(buffer.getLengthInBits()+4<=8*totalDataCount&&buffer.put(0,4);buffer.getLengthInBits()%8!=0;)buffer.putBit(!1);for(;!(buffer.getLengthInBits()>=8*totalDataCount||(buffer.put(QRCodeModel.PAD0,8),buffer.getLengthInBits()>=8*totalDataCount));)buffer.put(QRCodeModel.PAD1,8);return QRCodeModel.createBytes(buffer,rsBlocks)},QRCodeModel.createBytes=function(buffer,rsBlocks){for(var offset=0,maxDcCount=0,maxEcCount=0,dcdata=new Array(rsBlocks.length),ecdata=new Array(rsBlocks.length),r=0;r<rsBlocks.length;r++){var dcCount=rsBlocks[r].dataCount,ecCount=rsBlocks[r].totalCount-dcCount;maxDcCount=Math.max(maxDcCount,dcCount),maxEcCount=Math.max(maxEcCount,ecCount),dcdata[r]=new Array(dcCount);for(var i=0;i<dcdata[r].length;i++)dcdata[r][i]=255&buffer.buffer[i+offset];offset+=dcCount;var rsPoly=QRUtil.getErrorCorrectPolynomial(ecCount),modPoly=new QRPolynomial(dcdata[r],rsPoly.getLength()-1).mod(rsPoly);ecdata[r]=new Array(rsPoly.getLength()-1);for(i=0;i<ecdata[r].length;i++){var modIndex=i+modPoly.getLength()-ecdata[r].length;ecdata[r][i]=modIndex>=0?modPoly.get(modIndex):0}}var totalCodeCount=0;for(i=0;i<rsBlocks.length;i++)totalCodeCount+=rsBlocks[i].totalCount;var data=new Array(totalCodeCount),index=0;for(i=0;i<maxDcCount;i++)for(r=0;r<rsBlocks.length;r++)i<dcdata[r].length&&(data[index++]=dcdata[r][i]);for(i=0;i<maxEcCount;i++)for(r=0;r<rsBlocks.length;r++)i<ecdata[r].length&&(data[index++]=ecdata[r][i]);return data};for(var QRMode={MODE_NUMBER:1,MODE_ALPHA_NUM:2,MODE_8BIT_BYTE:4,MODE_KANJI:8},QRErrorCorrectLevel={L:1,M:0,Q:3,H:2},QRMaskPattern={PATTERN000:0,PATTERN001:1,PATTERN010:2,PATTERN011:3,PATTERN100:4,PATTERN101:5,PATTERN110:6,PATTERN111:7},QRUtil={PATTERN_POSITION_TABLE:[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],G15:1335,G18:7973,G15_MASK:21522,getBCHTypeInfo:function(data){for(var d=data<<10;QRUtil.getBCHDigit(d)-QRUtil.getBCHDigit(QRUtil.G15)>=0;)d^=QRUtil.G15<<QRUtil.getBCHDigit(d)-QRUtil.getBCHDigit(QRUtil.G15);return(data<<10|d)^QRUtil.G15_MASK},getBCHTypeNumber:function(data){for(var d=data<<12;QRUtil.getBCHDigit(d)-QRUtil.getBCHDigit(QRUtil.G18)>=0;)d^=QRUtil.G18<<QRUtil.getBCHDigit(d)-QRUtil.getBCHDigit(QRUtil.G18);return data<<12|d},getBCHDigit:function(data){for(var digit=0;0!=data;)digit++,data>>>=1;return digit},getPatternPosition:function(typeNumber){return QRUtil.PATTERN_POSITION_TABLE[typeNumber-1]},getMask:function(maskPattern,i,j){switch(maskPattern){case QRMaskPattern.PATTERN000:return(i+j)%2==0;case QRMaskPattern.PATTERN001:return i%2==0;case QRMaskPattern.PATTERN010:return j%3==0;case QRMaskPattern.PATTERN011:return(i+j)%3==0;case QRMaskPattern.PATTERN100:return(Math.floor(i/2)+Math.floor(j/3))%2==0;case QRMaskPattern.PATTERN101:return i*j%2+i*j%3==0;case QRMaskPattern.PATTERN110:return(i*j%2+i*j%3)%2==0;case QRMaskPattern.PATTERN111:return(i*j%3+(i+j)%2)%2==0;default:throw new Error("bad maskPattern:"+maskPattern)}},getErrorCorrectPolynomial:function(errorCorrectLength){for(var a=new QRPolynomial([1],0),i=0;i<errorCorrectLength;i++)a=a.multiply(new QRPolynomial([1,QRMath.gexp(i)],0));return a},getLengthInBits:function(mode,type){if(1<=type&&type<10)switch(mode){case QRMode.MODE_NUMBER:return 10;case QRMode.MODE_ALPHA_NUM:return 9;case QRMode.MODE_8BIT_BYTE:case QRMode.MODE_KANJI:return 8;default:throw new Error("mode:"+mode)}else if(type<27)switch(mode){case QRMode.MODE_NUMBER:return 12;case QRMode.MODE_ALPHA_NUM:return 11;case QRMode.MODE_8BIT_BYTE:return 16;case QRMode.MODE_KANJI:return 10;default:throw new Error("mode:"+mode)}else{if(!(type<41))throw new Error("type:"+type);switch(mode){case QRMode.MODE_NUMBER:return 14;case QRMode.MODE_ALPHA_NUM:return 13;case QRMode.MODE_8BIT_BYTE:return 16;case QRMode.MODE_KANJI:return 12;default:throw new Error("mode:"+mode)}}},getLostPoint:function(qrCode){for(var moduleCount=qrCode.getModuleCount(),lostPoint=0,row=0;row<moduleCount;row++)for(var col=0;col<moduleCount;col++){for(var sameCount=0,dark=qrCode.isDark(row,col),r=-1;r<=1;r++)if(!(row+r<0||moduleCount<=row+r))for(var c=-1;c<=1;c++)col+c<0||moduleCount<=col+c||0==r&&0==c||dark==qrCode.isDark(row+r,col+c)&&sameCount++;sameCount>5&&(lostPoint+=3+sameCount-5)}for(row=0;row<moduleCount-1;row++)for(col=0;col<moduleCount-1;col++){var count=0;qrCode.isDark(row,col)&&count++,qrCode.isDark(row+1,col)&&count++,qrCode.isDark(row,col+1)&&count++,qrCode.isDark(row+1,col+1)&&count++,0!=count&&4!=count||(lostPoint+=3)}for(row=0;row<moduleCount;row++)for(col=0;col<moduleCount-6;col++)qrCode.isDark(row,col)&&!qrCode.isDark(row,col+1)&&qrCode.isDark(row,col+2)&&qrCode.isDark(row,col+3)&&qrCode.isDark(row,col+4)&&!qrCode.isDark(row,col+5)&&qrCode.isDark(row,col+6)&&(lostPoint+=40);for(col=0;col<moduleCount;col++)for(row=0;row<moduleCount-6;row++)qrCode.isDark(row,col)&&!qrCode.isDark(row+1,col)&&qrCode.isDark(row+2,col)&&qrCode.isDark(row+3,col)&&qrCode.isDark(row+4,col)&&!qrCode.isDark(row+5,col)&&qrCode.isDark(row+6,col)&&(lostPoint+=40);var darkCount=0;for(col=0;col<moduleCount;col++)for(row=0;row<moduleCount;row++)qrCode.isDark(row,col)&&darkCount++;return lostPoint+=10*(Math.abs(100*darkCount/moduleCount/moduleCount-50)/5)}},QRMath={glog:function(n){if(n<1)throw new Error("glog("+n+")");return QRMath.LOG_TABLE[n]},gexp:function(n){for(;n<0;)n+=255;for(;n>=256;)n-=255;return QRMath.EXP_TABLE[n]},EXP_TABLE:new Array(256),LOG_TABLE:new Array(256)},i=0;i<8;i++)QRMath.EXP_TABLE[i]=1<<i;for(i=8;i<256;i++)QRMath.EXP_TABLE[i]=QRMath.EXP_TABLE[i-4]^QRMath.EXP_TABLE[i-5]^QRMath.EXP_TABLE[i-6]^QRMath.EXP_TABLE[i-8];for(i=0;i<255;i++)QRMath.LOG_TABLE[QRMath.EXP_TABLE[i]]=i;function QRPolynomial(num,shift){if(null==num.length)throw new Error(num.length+"/"+shift);for(var offset=0;offset<num.length&&0==num[offset];)offset++;this.num=new Array(num.length-offset+shift);for(var i=0;i<num.length-offset;i++)this.num[i]=num[i+offset]}function QRRSBlock(totalCount,dataCount){this.totalCount=totalCount,this.dataCount=dataCount}function QRBitBuffer(){this.buffer=[],this.length=0}QRPolynomial.prototype={get:function(index){return this.num[index]},getLength:function(){return this.num.length},multiply:function(e){for(var num=new Array(this.getLength()+e.getLength()-1),i=0;i<this.getLength();i++)for(var j=0;j<e.getLength();j++)num[i+j]^=QRMath.gexp(QRMath.glog(this.get(i))+QRMath.glog(e.get(j)));return new QRPolynomial(num,0)},mod:function(e){if(this.getLength()-e.getLength()<0)return this;for(var ratio=QRMath.glog(this.get(0))-QRMath.glog(e.get(0)),num=new Array(this.getLength()),i=0;i<this.getLength();i++)num[i]=this.get(i);for(i=0;i<e.getLength();i++)num[i]^=QRMath.gexp(QRMath.glog(e.get(i))+ratio);return new QRPolynomial(num,0).mod(e)}},QRRSBlock.RS_BLOCK_TABLE=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],QRRSBlock.getRSBlocks=function(typeNumber,errorCorrectLevel){var rsBlock=QRRSBlock.getRsBlockTable(typeNumber,errorCorrectLevel);if(null==rsBlock)throw new Error("bad rs block @ typeNumber:"+typeNumber+"/errorCorrectLevel:"+errorCorrectLevel);for(var length=rsBlock.length/3,list=[],i=0;i<length;i++)for(var count=rsBlock[3*i+0],totalCount=rsBlock[3*i+1],dataCount=rsBlock[3*i+2],j=0;j<count;j++)list.push(new QRRSBlock(totalCount,dataCount));return list},QRRSBlock.getRsBlockTable=function(typeNumber,errorCorrectLevel){switch(errorCorrectLevel){case QRErrorCorrectLevel.L:return QRRSBlock.RS_BLOCK_TABLE[4*(typeNumber-1)+0];case QRErrorCorrectLevel.M:return QRRSBlock.RS_BLOCK_TABLE[4*(typeNumber-1)+1];case QRErrorCorrectLevel.Q:return QRRSBlock.RS_BLOCK_TABLE[4*(typeNumber-1)+2];case QRErrorCorrectLevel.H:return QRRSBlock.RS_BLOCK_TABLE[4*(typeNumber-1)+3];default:return}},QRBitBuffer.prototype={get:function(index){var bufIndex=Math.floor(index/8);return 1==(this.buffer[bufIndex]>>>7-index%8&1)},put:function(num,length){for(var i=0;i<length;i++)this.putBit(1==(num>>>length-i-1&1))},getLengthInBits:function(){return this.length},putBit:function(bit){var bufIndex=Math.floor(this.length/8);this.buffer.length<=bufIndex&&this.buffer.push(0),bit&&(this.buffer[bufIndex]|=128>>>this.length%8),this.length++}};var QRCodeLimitLength=[[17,14,11,7],[32,26,20,14],[53,42,32,24],[78,62,46,34],[106,84,60,44],[134,106,74,58],[154,122,86,64],[192,152,108,84],[230,180,130,98],[271,213,151,119],[321,251,177,137],[367,287,203,155],[425,331,241,177],[458,362,258,194],[520,412,292,220],[586,450,322,250],[644,504,364,280],[718,560,394,310],[792,624,442,338],[858,666,482,382],[929,711,509,403],[1003,779,565,439],[1091,857,611,461],[1171,911,661,511],[1273,997,715,535],[1367,1059,751,593],[1465,1125,805,625],[1528,1190,868,658],[1628,1264,908,698],[1732,1370,982,742],[1840,1452,1030,790],[1952,1538,1112,842],[2068,1628,1168,898],[2188,1722,1228,958],[2303,1809,1283,983],[2431,1911,1351,1051],[2563,1989,1423,1093],[2699,2099,1499,1139],[2809,2213,1579,1219],[2953,2331,1663,1273]];function QRCode(options){if(this.options={padding:4,width:256,height:256,typeNumber:4,color:"#000000",background:"#ffffff",ecl:"M",image:{svg:"",width:0,height:0}},"string"==typeof options&&(options={content:options}),options)for(var i in options)this.options[i]=options[i];if("string"!=typeof this.options.content)throw new Error("Expected 'content' as string!");if(0===this.options.content.length)throw new Error("Expected 'content' to be non-empty!");if(!(this.options.padding>=0))throw new Error("Expected 'padding' value to be non-negative!");if(!(this.options.width>0&&this.options.height>0))throw new Error("Expected 'width' or 'height' value to be higher than zero!");var content=this.options.content,type=function(content,ecl){for(var length=function(content){var result=encodeURI(content).toString().replace(/\%[0-9a-fA-F]{2}/g,"a");return result.length+(result.length!=content?3:0)}(content),type=1,limit=0,i=0,len=QRCodeLimitLength.length;i<=len;i++){var table=QRCodeLimitLength[i];if(!table)throw new Error("Content too long: expected "+limit+" but got "+length);switch(ecl){case"L":limit=table[0];break;case"M":limit=table[1];break;case"Q":limit=table[2];break;case"H":limit=table[3];break;default:throw new Error("Unknwon error correction level: "+ecl)}if(length<=limit)break;type++}if(type>QRCodeLimitLength.length)throw new Error("Content too long");return type}(content,this.options.ecl),ecl=function(ecl){switch(ecl){case"L":return QRErrorCorrectLevel.L;case"M":return QRErrorCorrectLevel.M;case"Q":return QRErrorCorrectLevel.Q;case"H":return QRErrorCorrectLevel.H;default:throw new Error("Unknwon error correction level: "+ecl)}}(this.options.ecl);this.qrcode=new QRCodeModel(type,ecl),this.qrcode.addData(content),this.qrcode.make()}QRCode.prototype.svg=function(opt){var options=this.options||{},modules=this.qrcode.modules;void 0===opt&&(opt={container:options.container||"svg"});for(var pretty=void 0===options.pretty||!!options.pretty,indent=pretty?"  ":"",EOL=pretty?"\r\n":"",width=options.width,height=options.height,length=modules.length,xsize=width/(length+2*options.padding),ysize=height/(length+2*options.padding),join=void 0!==options.join&&!!options.join,swap=void 0!==options.swap&&!!options.swap,xmlDeclaration=void 0===options.xmlDeclaration||!!options.xmlDeclaration,predefined=void 0!==options.predefined&&!!options.predefined,defs=predefined?indent+'<defs><path id="qrmodule" d="M0 0 h'+ysize+" v"+xsize+' H0 z" style="fill:'+options.color+';shape-rendering:crispEdges;" /></defs>'+EOL:"",bgrect=indent+'<rect x="0" y="0" width="'+width+'" height="'+height+'" style="fill:'+options.background+';shape-rendering:crispEdges;"/>'+EOL,modrect="",pathdata="",y=0;y<length;y++)for(var x=0;x<length;x++){if(modules[x][y]){var px=x*xsize+options.padding*xsize,py=y*ysize+options.padding*ysize;if(swap){var t=px;px=py,py=t}if(join){var w=xsize+px,h=ysize+py;px=Number.isInteger(px)?Number(px):px.toFixed(2),py=Number.isInteger(py)?Number(py):py.toFixed(2),w=Number.isInteger(w)?Number(w):w.toFixed(2),pathdata+="M"+px+","+py+" V"+(h=Number.isInteger(h)?Number(h):h.toFixed(2))+" H"+w+" V"+py+" H"+px+" Z "}else modrect+=predefined?indent+'<use x="'+px.toString()+'" y="'+py.toString()+'" href="#qrmodule" />'+EOL:indent+'<rect x="'+px.toString()+'" y="'+py.toString()+'" width="'+xsize+'" height="'+ysize+'" style="fill:'+options.color+';shape-rendering:crispEdges;"/>'+EOL}}join&&(modrect=indent+'<path x="0" y="0" style="fill:'+options.color+';shape-rendering:crispEdges;" d="'+pathdata+'" />');let imgSvg="";if(void 0!==this.options.image&&this.options.image.svg){const imgWidth=width*this.options.image.width/100,imgHeight=height*this.options.image.height/100;imgSvg+=`<svg x="${width/2-imgWidth/2}" y="${height/2-imgHeight/2}" width="${imgWidth}" height="${imgHeight}" viewBox="0 0 100 100" preserveAspectRatio="xMinYMin meet">`,imgSvg+=this.options.image.svg+EOL,imgSvg+="</svg>"}var svg="";switch(opt.container){case"svg":xmlDeclaration&&(svg+='<?xml version="1.0" standalone="yes"?>'+EOL),svg+='<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="'+width+'" height="'+height+'">'+EOL,svg+=defs+bgrect+modrect,svg+=imgSvg,svg+="</svg>";break;case"svg-viewbox":xmlDeclaration&&(svg+='<?xml version="1.0" standalone="yes"?>'+EOL),svg+='<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 '+width+" "+height+'">'+EOL,svg+=defs+bgrect+modrect,svg+=imgSvg,svg+="</svg>";break;case"g":svg+='<g width="'+width+'" height="'+height+'">'+EOL,svg+=defs+bgrect+modrect,svg+=imgSvg,svg+="</g>";break;default:svg+=(defs+bgrect+modrect+imgSvg).replace(/^\s+/,"")}return svg},module.exports=QRCode;

/***/ }),

/***/ 75111:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.LIB_VERSION=void 0,exports.LIB_VERSION="3.9.3";

/***/ }),

/***/ 176507:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.assertExhaustive=exports.assertStruct=exports.assert=exports.AssertionError=void 0;const superstruct_1=__webpack_require__(729249);function isErrorWithMessage(error){return"object"==typeof error&&null!==error&&"message"in error}function isConstructable(fn){var _a,_b;return Boolean("string"==typeof(null===(_b=null===(_a=null==fn?void 0:fn.prototype)||void 0===_a?void 0:_a.constructor)||void 0===_b?void 0:_b.name))}function getErrorMessage(error){const message=isErrorWithMessage(error)?error.message:String(error);return message.endsWith(".")?message.slice(0,-1):message}function getError(ErrorWrapper,message){return isConstructable(ErrorWrapper)?new ErrorWrapper({message:message}):ErrorWrapper({message:message})}class AssertionError extends Error{constructor(options){super(options.message),this.code="ERR_ASSERTION"}}function assert(value,message="Assertion failed.",ErrorWrapper=AssertionError){if(!value){if(message instanceof Error)throw message;throw getError(ErrorWrapper,message)}}function assertStruct(value,struct,errorPrefix="Assertion failed",ErrorWrapper=AssertionError){try{(0,superstruct_1.assert)(value,struct)}catch(error){throw getError(ErrorWrapper,`${errorPrefix}: ${getErrorMessage(error)}.`)}}function assertExhaustive(_object){throw new Error("Invalid branch reached. Should be detected during compilation.")}exports.AssertionError=AssertionError,exports.assert=assert,exports.assertStruct=assertStruct,exports.assertExhaustive=assertExhaustive;

/***/ }),

/***/ 234519:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.base64=void 0;const superstruct_1=__webpack_require__(729249),assert_1=__webpack_require__(176507),base64=(struct,options={})=>{var _a,_b;const paddingRequired=null!==(_a=options.paddingRequired)&&void 0!==_a&&_a,characterSet=null!==(_b=options.characterSet)&&void 0!==_b?_b:"base64";let letters,re;return"base64"===characterSet?letters=String.raw`[A-Za-z0-9+\/]`:((0,assert_1.assert)("base64url"===characterSet),letters=String.raw`[-_A-Za-z0-9]`),re=paddingRequired?new RegExp(`^(?:${letters}{4})*(?:${letters}{3}=|${letters}{2}==)?$`,"u"):new RegExp(`^(?:${letters}{4})*(?:${letters}{2,3}|${letters}{3}=|${letters}{2}==)?$`,"u"),(0,superstruct_1.pattern)(struct,re)};exports.base64=base64;

/***/ }),

/***/ 183735:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createDataView=exports.concatBytes=exports.valueToBytes=exports.stringToBytes=exports.numberToBytes=exports.signedBigIntToBytes=exports.bigIntToBytes=exports.hexToBytes=exports.bytesToString=exports.bytesToNumber=exports.bytesToSignedBigInt=exports.bytesToBigInt=exports.bytesToHex=exports.assertIsBytes=exports.isBytes=void 0;const assert_1=__webpack_require__(176507),hex_1=__webpack_require__(845878),HEX_MINIMUM_NUMBER_CHARACTER=48,HEX_MAXIMUM_NUMBER_CHARACTER=58,HEX_CHARACTER_OFFSET=87;function getPrecomputedHexValuesBuilder(){const lookupTable=[];return()=>{if(0===lookupTable.length)for(let i=0;i<256;i++)lookupTable.push(i.toString(16).padStart(2,"0"));return lookupTable}}const getPrecomputedHexValues=getPrecomputedHexValuesBuilder();function isBytes(value){return value instanceof Uint8Array}function assertIsBytes(value){(0,assert_1.assert)(isBytes(value),"Value must be a Uint8Array.")}function bytesToHex(bytes){if(assertIsBytes(bytes),0===bytes.length)return"0x";const lookupTable=getPrecomputedHexValues(),hexadecimal=new Array(bytes.length);for(let i=0;i<bytes.length;i++)hexadecimal[i]=lookupTable[bytes[i]];return(0,hex_1.add0x)(hexadecimal.join(""))}function bytesToBigInt(bytes){assertIsBytes(bytes);const hexadecimal=bytesToHex(bytes);return BigInt(hexadecimal)}function bytesToSignedBigInt(bytes){assertIsBytes(bytes);let value=BigInt(0);for(const byte of bytes)value=(value<<BigInt(8))+BigInt(byte);return BigInt.asIntN(8*bytes.length,value)}function bytesToNumber(bytes){assertIsBytes(bytes);const bigint=bytesToBigInt(bytes);return(0,assert_1.assert)(bigint<=BigInt(Number.MAX_SAFE_INTEGER),"Number is not a safe integer. Use `bytesToBigInt` instead."),Number(bigint)}function bytesToString(bytes){return assertIsBytes(bytes),(new TextDecoder).decode(bytes)}function hexToBytes(value){var _a;if("0x"===(null===(_a=null==value?void 0:value.toLowerCase)||void 0===_a?void 0:_a.call(value)))return new Uint8Array;(0,hex_1.assertIsHexString)(value);const strippedValue=(0,hex_1.remove0x)(value).toLowerCase(),normalizedValue=strippedValue.length%2==0?strippedValue:`0${strippedValue}`,bytes=new Uint8Array(normalizedValue.length/2);for(let i=0;i<bytes.length;i++){const c1=normalizedValue.charCodeAt(2*i),c2=normalizedValue.charCodeAt(2*i+1),n1=c1-(c1<HEX_MAXIMUM_NUMBER_CHARACTER?HEX_MINIMUM_NUMBER_CHARACTER:HEX_CHARACTER_OFFSET),n2=c2-(c2<HEX_MAXIMUM_NUMBER_CHARACTER?HEX_MINIMUM_NUMBER_CHARACTER:HEX_CHARACTER_OFFSET);bytes[i]=16*n1+n2}return bytes}function bigIntToBytes(value){(0,assert_1.assert)("bigint"==typeof value,"Value must be a bigint."),(0,assert_1.assert)(value>=BigInt(0),"Value must be a non-negative bigint.");return hexToBytes(value.toString(16))}function bigIntFits(value,bytes){(0,assert_1.assert)(bytes>0);const mask=value>>BigInt(31);return!((~value&mask)+(value&~mask)>>BigInt(8*bytes-1))}function signedBigIntToBytes(value,byteLength){(0,assert_1.assert)("bigint"==typeof value,"Value must be a bigint."),(0,assert_1.assert)("number"==typeof byteLength,"Byte length must be a number."),(0,assert_1.assert)(byteLength>0,"Byte length must be greater than 0."),(0,assert_1.assert)(bigIntFits(value,byteLength),"Byte length is too small to represent the given value.");let numberValue=value;const bytes=new Uint8Array(byteLength);for(let i=0;i<bytes.length;i++)bytes[i]=Number(BigInt.asUintN(8,numberValue)),numberValue>>=BigInt(8);return bytes.reverse()}function numberToBytes(value){(0,assert_1.assert)("number"==typeof value,"Value must be a number."),(0,assert_1.assert)(value>=0,"Value must be a non-negative number."),(0,assert_1.assert)(Number.isSafeInteger(value),"Value is not a safe integer. Use `bigIntToBytes` instead.");return hexToBytes(value.toString(16))}function stringToBytes(value){return(0,assert_1.assert)("string"==typeof value,"Value must be a string."),(new TextEncoder).encode(value)}function valueToBytes(value){if("bigint"==typeof value)return bigIntToBytes(value);if("number"==typeof value)return numberToBytes(value);if("string"==typeof value)return value.startsWith("0x")?hexToBytes(value):stringToBytes(value);if(isBytes(value))return value;throw new TypeError(`Unsupported value type: "${typeof value}".`)}function concatBytes(values){const normalizedValues=new Array(values.length);let byteLength=0;for(let i=0;i<values.length;i++){const value=valueToBytes(values[i]);normalizedValues[i]=value,byteLength+=value.length}const bytes=new Uint8Array(byteLength);for(let i=0,offset=0;i<normalizedValues.length;i++)bytes.set(normalizedValues[i],offset),offset+=normalizedValues[i].length;return bytes}function createDataView(bytes){if("undefined"!=typeof Buffer&&bytes instanceof Buffer){const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);return new DataView(buffer)}return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)}exports.isBytes=isBytes,exports.assertIsBytes=assertIsBytes,exports.bytesToHex=bytesToHex,exports.bytesToBigInt=bytesToBigInt,exports.bytesToSignedBigInt=bytesToSignedBigInt,exports.bytesToNumber=bytesToNumber,exports.bytesToString=bytesToString,exports.hexToBytes=hexToBytes,exports.bigIntToBytes=bigIntToBytes,exports.signedBigIntToBytes=signedBigIntToBytes,exports.numberToBytes=numberToBytes,exports.stringToBytes=stringToBytes,exports.valueToBytes=valueToBytes,exports.concatBytes=concatBytes,exports.createDataView=createDataView;

/***/ }),

/***/ 89206:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.ChecksumStruct=void 0;const superstruct_1=__webpack_require__(729249),base64_1=__webpack_require__(234519);exports.ChecksumStruct=(0,superstruct_1.size)((0,base64_1.base64)((0,superstruct_1.string)(),{paddingRequired:!0}),44,44);

/***/ }),

/***/ 802863:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createHex=exports.createBytes=exports.createBigInt=exports.createNumber=void 0;const superstruct_1=__webpack_require__(729249),assert_1=__webpack_require__(176507),bytes_1=__webpack_require__(183735),hex_1=__webpack_require__(845878),NumberLikeStruct=(0,superstruct_1.union)([(0,superstruct_1.number)(),(0,superstruct_1.bigint)(),(0,superstruct_1.string)(),hex_1.StrictHexStruct]),NumberCoercer=(0,superstruct_1.coerce)((0,superstruct_1.number)(),NumberLikeStruct,Number),BigIntCoercer=(0,superstruct_1.coerce)((0,superstruct_1.bigint)(),NumberLikeStruct,BigInt),BytesLikeStruct=(0,superstruct_1.union)([hex_1.StrictHexStruct,(0,superstruct_1.instance)(Uint8Array)]),BytesCoercer=(0,superstruct_1.coerce)((0,superstruct_1.instance)(Uint8Array),(0,superstruct_1.union)([hex_1.StrictHexStruct]),bytes_1.hexToBytes),HexCoercer=(0,superstruct_1.coerce)(hex_1.StrictHexStruct,(0,superstruct_1.instance)(Uint8Array),bytes_1.bytesToHex);function createNumber(value){try{const result=(0,superstruct_1.create)(value,NumberCoercer);return(0,assert_1.assert)(Number.isFinite(result),`Expected a number-like value, got "${value}".`),result}catch(error){if(error instanceof superstruct_1.StructError)throw new Error(`Expected a number-like value, got "${value}".`);throw error}}function createBigInt(value){try{return(0,superstruct_1.create)(value,BigIntCoercer)}catch(error){if(error instanceof superstruct_1.StructError)throw new Error(`Expected a number-like value, got "${String(error.value)}".`);throw error}}function createBytes(value){if("string"==typeof value&&"0x"===value.toLowerCase())return new Uint8Array;try{return(0,superstruct_1.create)(value,BytesCoercer)}catch(error){if(error instanceof superstruct_1.StructError)throw new Error(`Expected a bytes-like value, got "${String(error.value)}".`);throw error}}function createHex(value){if(value instanceof Uint8Array&&0===value.length||"string"==typeof value&&"0x"===value.toLowerCase())return"0x";try{return(0,superstruct_1.create)(value,HexCoercer)}catch(error){if(error instanceof superstruct_1.StructError)throw new Error(`Expected a bytes-like value, got "${String(error.value)}".`);throw error}}exports.createNumber=createNumber,exports.createBigInt=createBigInt,exports.createBytes=createBytes,exports.createHex=createHex;

/***/ }),

/***/ 326957:
/***/ (function(__unused_webpack_module, exports) {

"use strict";
var _FrozenMap_map,_FrozenSet_set,__classPrivateFieldSet=this&&this.__classPrivateFieldSet||function(receiver,state,value,kind,f){if("m"===kind)throw new TypeError("Private method is not writable");if("a"===kind&&!f)throw new TypeError("Private accessor was defined without a setter");if("function"==typeof state?receiver!==state||!f:!state.has(receiver))throw new TypeError("Cannot write private member to an object whose class did not declare it");return"a"===kind?f.call(receiver,value):f?f.value=value:state.set(receiver,value),value},__classPrivateFieldGet=this&&this.__classPrivateFieldGet||function(receiver,state,kind,f){if("a"===kind&&!f)throw new TypeError("Private accessor was defined without a getter");if("function"==typeof state?receiver!==state||!f:!state.has(receiver))throw new TypeError("Cannot read private member from an object whose class did not declare it");return"m"===kind?f:"a"===kind?f.call(receiver):f?f.value:state.get(receiver)};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.FrozenSet=exports.FrozenMap=void 0;class FrozenMap{constructor(entries){_FrozenMap_map.set(this,void 0),__classPrivateFieldSet(this,_FrozenMap_map,new Map(entries),"f"),Object.freeze(this)}get size(){return __classPrivateFieldGet(this,_FrozenMap_map,"f").size}[(_FrozenMap_map=new WeakMap,Symbol.iterator)](){return __classPrivateFieldGet(this,_FrozenMap_map,"f")[Symbol.iterator]()}entries(){return __classPrivateFieldGet(this,_FrozenMap_map,"f").entries()}forEach(callbackfn,thisArg){return __classPrivateFieldGet(this,_FrozenMap_map,"f").forEach(((value,key,_map)=>callbackfn.call(thisArg,value,key,this)))}get(key){return __classPrivateFieldGet(this,_FrozenMap_map,"f").get(key)}has(key){return __classPrivateFieldGet(this,_FrozenMap_map,"f").has(key)}keys(){return __classPrivateFieldGet(this,_FrozenMap_map,"f").keys()}values(){return __classPrivateFieldGet(this,_FrozenMap_map,"f").values()}toString(){return`FrozenMap(${this.size}) {${this.size>0?` ${[...this.entries()].map((([key,value])=>`${String(key)} => ${String(value)}`)).join(", ")} `:""}}`}}exports.FrozenMap=FrozenMap;class FrozenSet{constructor(values){_FrozenSet_set.set(this,void 0),__classPrivateFieldSet(this,_FrozenSet_set,new Set(values),"f"),Object.freeze(this)}get size(){return __classPrivateFieldGet(this,_FrozenSet_set,"f").size}[(_FrozenSet_set=new WeakMap,Symbol.iterator)](){return __classPrivateFieldGet(this,_FrozenSet_set,"f")[Symbol.iterator]()}entries(){return __classPrivateFieldGet(this,_FrozenSet_set,"f").entries()}forEach(callbackfn,thisArg){return __classPrivateFieldGet(this,_FrozenSet_set,"f").forEach(((value,value2,_set)=>callbackfn.call(thisArg,value,value2,this)))}has(value){return __classPrivateFieldGet(this,_FrozenSet_set,"f").has(value)}keys(){return __classPrivateFieldGet(this,_FrozenSet_set,"f").keys()}values(){return __classPrivateFieldGet(this,_FrozenSet_set,"f").values()}toString(){return`FrozenSet(${this.size}) {${this.size>0?` ${[...this.values()].map((member=>String(member))).join(", ")} `:""}}`}}exports.FrozenSet=FrozenSet,Object.freeze(FrozenMap),Object.freeze(FrozenMap.prototype),Object.freeze(FrozenSet),Object.freeze(FrozenSet.prototype);

/***/ }),

/***/ 572865:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));

/***/ }),

/***/ 845878:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.remove0x=exports.add0x=exports.assertIsStrictHexString=exports.assertIsHexString=exports.isStrictHexString=exports.isHexString=exports.StrictHexStruct=exports.HexStruct=void 0;const superstruct_1=__webpack_require__(729249),assert_1=__webpack_require__(176507);function isHexString(value){return(0,superstruct_1.is)(value,exports.HexStruct)}function isStrictHexString(value){return(0,superstruct_1.is)(value,exports.StrictHexStruct)}function assertIsHexString(value){(0,assert_1.assert)(isHexString(value),"Value must be a hexadecimal string.")}function assertIsStrictHexString(value){(0,assert_1.assert)(isStrictHexString(value),'Value must be a hexadecimal string, starting with "0x".')}function add0x(hexadecimal){return hexadecimal.startsWith("0x")?hexadecimal:hexadecimal.startsWith("0X")?`0x${hexadecimal.substring(2)}`:`0x${hexadecimal}`}function remove0x(hexadecimal){return hexadecimal.startsWith("0x")||hexadecimal.startsWith("0X")?hexadecimal.substring(2):hexadecimal}exports.HexStruct=(0,superstruct_1.pattern)((0,superstruct_1.string)(),/^(?:0x)?[0-9a-f]+$/iu),exports.StrictHexStruct=(0,superstruct_1.pattern)((0,superstruct_1.string)(),/^0x[0-9a-f]+$/iu),exports.isHexString=isHexString,exports.isStrictHexString=isStrictHexString,exports.assertIsHexString=assertIsHexString,exports.assertIsStrictHexString=assertIsStrictHexString,exports.add0x=add0x,exports.remove0x=remove0x;

/***/ }),

/***/ 506971:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __createBinding=this&&this.__createBinding||(Object.create?function(o,m,k,k2){void 0===k2&&(k2=k);var desc=Object.getOwnPropertyDescriptor(m,k);desc&&!("get"in desc?!m.__esModule:desc.writable||desc.configurable)||(desc={enumerable:!0,get:function(){return m[k]}}),Object.defineProperty(o,k2,desc)}:function(o,m,k,k2){void 0===k2&&(k2=k),o[k2]=m[k]}),__exportStar=this&&this.__exportStar||function(m,exports){for(var p in m)"default"===p||Object.prototype.hasOwnProperty.call(exports,p)||__createBinding(exports,m,p)};Object.defineProperty(exports, "__esModule", ({value:!0})),__exportStar(__webpack_require__(176507),exports),__exportStar(__webpack_require__(234519),exports),__exportStar(__webpack_require__(183735),exports),__exportStar(__webpack_require__(89206),exports),__exportStar(__webpack_require__(802863),exports),__exportStar(__webpack_require__(326957),exports),__exportStar(__webpack_require__(572865),exports),__exportStar(__webpack_require__(845878),exports),__exportStar(__webpack_require__(317498),exports),__exportStar(__webpack_require__(589492),exports),__exportStar(__webpack_require__(280963),exports),__exportStar(__webpack_require__(873104),exports),__exportStar(__webpack_require__(616860),exports),__exportStar(__webpack_require__(936777),exports),__exportStar(__webpack_require__(811424),exports),__exportStar(__webpack_require__(232746),exports),__exportStar(__webpack_require__(228135),exports);

/***/ }),

/***/ 317498:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.getJsonRpcIdValidator=exports.assertIsJsonRpcError=exports.isJsonRpcError=exports.assertIsJsonRpcFailure=exports.isJsonRpcFailure=exports.assertIsJsonRpcSuccess=exports.isJsonRpcSuccess=exports.assertIsJsonRpcResponse=exports.isJsonRpcResponse=exports.assertIsPendingJsonRpcResponse=exports.isPendingJsonRpcResponse=exports.JsonRpcResponseStruct=exports.JsonRpcFailureStruct=exports.JsonRpcSuccessStruct=exports.PendingJsonRpcResponseStruct=exports.assertIsJsonRpcRequest=exports.isJsonRpcRequest=exports.assertIsJsonRpcNotification=exports.isJsonRpcNotification=exports.JsonRpcNotificationStruct=exports.JsonRpcRequestStruct=exports.JsonRpcParamsStruct=exports.JsonRpcErrorStruct=exports.JsonRpcIdStruct=exports.JsonRpcVersionStruct=exports.jsonrpc2=exports.getJsonSize=exports.isValidJson=exports.JsonStruct=exports.UnsafeJsonStruct=void 0;const superstruct_1=__webpack_require__(729249),assert_1=__webpack_require__(176507),finiteNumber=()=>(0,superstruct_1.define)("finite number",(value=>(0,superstruct_1.is)(value,(0,superstruct_1.number)())&&Number.isFinite(value)));function isValidJson(value){return(0,superstruct_1.is)(value,exports.JsonStruct)}function getJsonSize(value){(0,assert_1.assertStruct)(value,exports.JsonStruct,"Invalid JSON value");const json=JSON.stringify(value);return(new TextEncoder).encode(json).byteLength}function isJsonRpcNotification(value){return(0,superstruct_1.is)(value,exports.JsonRpcNotificationStruct)}function assertIsJsonRpcNotification(value,ErrorWrapper){(0,assert_1.assertStruct)(value,exports.JsonRpcNotificationStruct,"Invalid JSON-RPC notification",ErrorWrapper)}function isJsonRpcRequest(value){return(0,superstruct_1.is)(value,exports.JsonRpcRequestStruct)}function assertIsJsonRpcRequest(value,ErrorWrapper){(0,assert_1.assertStruct)(value,exports.JsonRpcRequestStruct,"Invalid JSON-RPC request",ErrorWrapper)}function isPendingJsonRpcResponse(response){return(0,superstruct_1.is)(response,exports.PendingJsonRpcResponseStruct)}function assertIsPendingJsonRpcResponse(response,ErrorWrapper){(0,assert_1.assertStruct)(response,exports.PendingJsonRpcResponseStruct,"Invalid pending JSON-RPC response",ErrorWrapper)}function isJsonRpcResponse(response){return(0,superstruct_1.is)(response,exports.JsonRpcResponseStruct)}function assertIsJsonRpcResponse(value,ErrorWrapper){(0,assert_1.assertStruct)(value,exports.JsonRpcResponseStruct,"Invalid JSON-RPC response",ErrorWrapper)}function isJsonRpcSuccess(value){return(0,superstruct_1.is)(value,exports.JsonRpcSuccessStruct)}function assertIsJsonRpcSuccess(value,ErrorWrapper){(0,assert_1.assertStruct)(value,exports.JsonRpcSuccessStruct,"Invalid JSON-RPC success response",ErrorWrapper)}function isJsonRpcFailure(value){return(0,superstruct_1.is)(value,exports.JsonRpcFailureStruct)}function assertIsJsonRpcFailure(value,ErrorWrapper){(0,assert_1.assertStruct)(value,exports.JsonRpcFailureStruct,"Invalid JSON-RPC failure response",ErrorWrapper)}function isJsonRpcError(value){return(0,superstruct_1.is)(value,exports.JsonRpcErrorStruct)}function assertIsJsonRpcError(value,ErrorWrapper){(0,assert_1.assertStruct)(value,exports.JsonRpcErrorStruct,"Invalid JSON-RPC error",ErrorWrapper)}function getJsonRpcIdValidator(options){const{permitEmptyString:permitEmptyString,permitFractions:permitFractions,permitNull:permitNull}=Object.assign({permitEmptyString:!0,permitFractions:!1,permitNull:!0},options);return id=>Boolean("number"==typeof id&&(permitFractions||Number.isInteger(id))||"string"==typeof id&&(permitEmptyString||id.length>0)||permitNull&&null===id)}exports.UnsafeJsonStruct=(0,superstruct_1.union)([(0,superstruct_1.literal)(null),(0,superstruct_1.boolean)(),finiteNumber(),(0,superstruct_1.string)(),(0,superstruct_1.array)((0,superstruct_1.lazy)((()=>exports.UnsafeJsonStruct))),(0,superstruct_1.record)((0,superstruct_1.string)(),(0,superstruct_1.lazy)((()=>exports.UnsafeJsonStruct)))]),exports.JsonStruct=(0,superstruct_1.define)("Json",((value,context)=>{function checkStruct(innerValue,struct){const errors=[...struct.validator(innerValue,context)];return!(errors.length>0)||errors}try{const unsafeResult=checkStruct(value,exports.UnsafeJsonStruct);return!0!==unsafeResult?unsafeResult:checkStruct(JSON.parse(JSON.stringify(value)),exports.UnsafeJsonStruct)}catch(error){return error instanceof RangeError&&"Circular reference detected"}})),exports.isValidJson=isValidJson,exports.getJsonSize=getJsonSize,exports.jsonrpc2="2.0",exports.JsonRpcVersionStruct=(0,superstruct_1.literal)(exports.jsonrpc2),exports.JsonRpcIdStruct=(0,superstruct_1.nullable)((0,superstruct_1.union)([(0,superstruct_1.number)(),(0,superstruct_1.string)()])),exports.JsonRpcErrorStruct=(0,superstruct_1.object)({code:(0,superstruct_1.integer)(),message:(0,superstruct_1.string)(),data:(0,superstruct_1.optional)(exports.JsonStruct),stack:(0,superstruct_1.optional)((0,superstruct_1.string)())}),exports.JsonRpcParamsStruct=(0,superstruct_1.optional)((0,superstruct_1.union)([(0,superstruct_1.record)((0,superstruct_1.string)(),exports.JsonStruct),(0,superstruct_1.array)(exports.JsonStruct)])),exports.JsonRpcRequestStruct=(0,superstruct_1.object)({id:exports.JsonRpcIdStruct,jsonrpc:exports.JsonRpcVersionStruct,method:(0,superstruct_1.string)(),params:exports.JsonRpcParamsStruct}),exports.JsonRpcNotificationStruct=(0,superstruct_1.omit)(exports.JsonRpcRequestStruct,["id"]),exports.isJsonRpcNotification=isJsonRpcNotification,exports.assertIsJsonRpcNotification=assertIsJsonRpcNotification,exports.isJsonRpcRequest=isJsonRpcRequest,exports.assertIsJsonRpcRequest=assertIsJsonRpcRequest,exports.PendingJsonRpcResponseStruct=(0,superstruct_1.object)({id:exports.JsonRpcIdStruct,jsonrpc:exports.JsonRpcVersionStruct,result:(0,superstruct_1.optional)((0,superstruct_1.unknown)()),error:(0,superstruct_1.optional)(exports.JsonRpcErrorStruct)}),exports.JsonRpcSuccessStruct=(0,superstruct_1.object)({id:exports.JsonRpcIdStruct,jsonrpc:exports.JsonRpcVersionStruct,result:exports.JsonStruct}),exports.JsonRpcFailureStruct=(0,superstruct_1.object)({id:exports.JsonRpcIdStruct,jsonrpc:exports.JsonRpcVersionStruct,error:exports.JsonRpcErrorStruct}),exports.JsonRpcResponseStruct=(0,superstruct_1.union)([exports.JsonRpcSuccessStruct,exports.JsonRpcFailureStruct]),exports.isPendingJsonRpcResponse=isPendingJsonRpcResponse,exports.assertIsPendingJsonRpcResponse=assertIsPendingJsonRpcResponse,exports.isJsonRpcResponse=isJsonRpcResponse,exports.assertIsJsonRpcResponse=assertIsJsonRpcResponse,exports.isJsonRpcSuccess=isJsonRpcSuccess,exports.assertIsJsonRpcSuccess=assertIsJsonRpcSuccess,exports.isJsonRpcFailure=isJsonRpcFailure,exports.assertIsJsonRpcFailure=assertIsJsonRpcFailure,exports.isJsonRpcError=isJsonRpcError,exports.assertIsJsonRpcError=assertIsJsonRpcError,exports.getJsonRpcIdValidator=getJsonRpcIdValidator;

/***/ }),

/***/ 589492:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));

/***/ }),

/***/ 280963:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createModuleLogger=exports.createProjectLogger=void 0;const debug_1=__importDefault(__webpack_require__(13753)),globalLogger=(0,debug_1.default)("metamask");function createProjectLogger(projectName){return globalLogger.extend(projectName)}function createModuleLogger(projectLogger,moduleName){return projectLogger.extend(moduleName)}exports.createProjectLogger=createProjectLogger,exports.createModuleLogger=createModuleLogger;

/***/ }),

/***/ 873104:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
function isNonEmptyArray(value){return Array.isArray(value)&&value.length>0}function isNullOrUndefined(value){return null==value}function isObject(value){return Boolean(value)&&"object"==typeof value&&!Array.isArray(value)}Object.defineProperty(exports, "__esModule", ({value:!0})),exports.calculateNumberSize=exports.calculateStringSize=exports.isASCII=exports.isPlainObject=exports.ESCAPE_CHARACTERS_REGEXP=exports.JsonSize=exports.hasProperty=exports.isObject=exports.isNullOrUndefined=exports.isNonEmptyArray=void 0,exports.isNonEmptyArray=isNonEmptyArray,exports.isNullOrUndefined=isNullOrUndefined,exports.isObject=isObject;const hasProperty=(objectToCheck,name)=>Object.hasOwnProperty.call(objectToCheck,name);var JsonSize;function isPlainObject(value){if("object"!=typeof value||null===value)return!1;try{let proto=value;for(;null!==Object.getPrototypeOf(proto);)proto=Object.getPrototypeOf(proto);return Object.getPrototypeOf(value)===proto}catch(_){return!1}}function isASCII(character){return character.charCodeAt(0)<=127}function calculateStringSize(value){var _a;return value.split("").reduce(((total,character)=>isASCII(character)?total+1:total+2),0)+(null!==(_a=value.match(exports.ESCAPE_CHARACTERS_REGEXP))&&void 0!==_a?_a:[]).length}function calculateNumberSize(value){return value.toString().length}exports.hasProperty=hasProperty,function(JsonSize){JsonSize[JsonSize.Null=4]="Null",JsonSize[JsonSize.Comma=1]="Comma",JsonSize[JsonSize.Wrapper=1]="Wrapper",JsonSize[JsonSize.True=4]="True",JsonSize[JsonSize.False=5]="False",JsonSize[JsonSize.Quote=1]="Quote",JsonSize[JsonSize.Colon=1]="Colon",JsonSize[JsonSize.Date=24]="Date"}(JsonSize=exports.JsonSize||(exports.JsonSize={})),exports.ESCAPE_CHARACTERS_REGEXP=/"|\\|\n|\r|\t/gu,exports.isPlainObject=isPlainObject,exports.isASCII=isASCII,exports.calculateStringSize=calculateStringSize,exports.calculateNumberSize=calculateNumberSize;

/***/ }),

/***/ 616860:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.hexToBigInt=exports.hexToNumber=exports.bigIntToHex=exports.numberToHex=void 0;const assert_1=__webpack_require__(176507),hex_1=__webpack_require__(845878),numberToHex=value=>((0,assert_1.assert)("number"==typeof value,"Value must be a number."),(0,assert_1.assert)(value>=0,"Value must be a non-negative number."),(0,assert_1.assert)(Number.isSafeInteger(value),"Value is not a safe integer. Use `bigIntToHex` instead."),(0,hex_1.add0x)(value.toString(16)));exports.numberToHex=numberToHex;const bigIntToHex=value=>((0,assert_1.assert)("bigint"==typeof value,"Value must be a bigint."),(0,assert_1.assert)(value>=0,"Value must be a non-negative bigint."),(0,hex_1.add0x)(value.toString(16)));exports.bigIntToHex=bigIntToHex;const hexToNumber=value=>{(0,hex_1.assertIsHexString)(value);const numberValue=parseInt(value,16);return(0,assert_1.assert)(Number.isSafeInteger(numberValue),"Value is not a safe integer. Use `hexToBigInt` instead."),numberValue};exports.hexToNumber=hexToNumber;const hexToBigInt=value=>((0,hex_1.assertIsHexString)(value),BigInt((0,hex_1.add0x)(value)));exports.hexToBigInt=hexToBigInt;

/***/ }),

/***/ 936777:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));

/***/ }),

/***/ 811424:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
var Duration;Object.defineProperty(exports, "__esModule", ({value:!0})),exports.timeSince=exports.inMilliseconds=exports.Duration=void 0,function(Duration){Duration[Duration.Millisecond=1]="Millisecond",Duration[Duration.Second=1e3]="Second",Duration[Duration.Minute=6e4]="Minute",Duration[Duration.Hour=36e5]="Hour",Duration[Duration.Day=864e5]="Day",Duration[Duration.Week=6048e5]="Week",Duration[Duration.Year=31536e6]="Year"}(Duration=exports.Duration||(exports.Duration={}));const isNonNegativeInteger=number=>Number.isInteger(number)&&number>=0,assertIsNonNegativeInteger=(number,name)=>{if(!isNonNegativeInteger(number))throw new Error(`"${name}" must be a non-negative integer. Received: "${number}".`)};function inMilliseconds(count,duration){return assertIsNonNegativeInteger(count,"count"),count*duration}function timeSince(timestamp){return assertIsNonNegativeInteger(timestamp,"timestamp"),Date.now()-timestamp}exports.inMilliseconds=inMilliseconds,exports.timeSince=timeSince;

/***/ }),

/***/ 232746:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));

/***/ }),

/***/ 228135:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.satisfiesVersionRange=exports.gtRange=exports.gtVersion=exports.assertIsSemVerRange=exports.assertIsSemVerVersion=exports.isValidSemVerRange=exports.isValidSemVerVersion=exports.VersionRangeStruct=exports.VersionStruct=void 0;const semver_1=__webpack_require__(258466),superstruct_1=__webpack_require__(729249),assert_1=__webpack_require__(176507);function isValidSemVerVersion(version){return(0,superstruct_1.is)(version,exports.VersionStruct)}function isValidSemVerRange(versionRange){return(0,superstruct_1.is)(versionRange,exports.VersionRangeStruct)}function assertIsSemVerVersion(version){(0,assert_1.assertStruct)(version,exports.VersionStruct)}function assertIsSemVerRange(range){(0,assert_1.assertStruct)(range,exports.VersionRangeStruct)}function gtVersion(version1,version2){return(0,semver_1.gt)(version1,version2)}function gtRange(version,range){return(0,semver_1.gtr)(version,range)}function satisfiesVersionRange(version,versionRange){return(0,semver_1.satisfies)(version,versionRange,{includePrerelease:!0})}exports.VersionStruct=(0,superstruct_1.refine)((0,superstruct_1.string)(),"Version",(value=>null!==(0,semver_1.valid)(value)||`Expected SemVer version, got "${value}"`)),exports.VersionRangeStruct=(0,superstruct_1.refine)((0,superstruct_1.string)(),"Version range",(value=>null!==(0,semver_1.validRange)(value)||`Expected SemVer range, got "${value}"`)),exports.isValidSemVerVersion=isValidSemVerVersion,exports.isValidSemVerRange=isValidSemVerRange,exports.assertIsSemVerVersion=assertIsSemVerVersion,exports.assertIsSemVerRange=assertIsSemVerRange,exports.gtVersion=gtVersion,exports.gtRange=gtRange,exports.satisfiesVersionRange=satisfiesVersionRange;

/***/ }),

/***/ 50507:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.BaseBlockTracker=void 0;const safe_event_emitter_1=__importDefault(__webpack_require__(482420)),sec=1e3,calculateSum=(accumulator,currentValue)=>accumulator+currentValue,blockTrackerEvents=["sync","latest"];class BaseBlockTracker extends safe_event_emitter_1.default{constructor(opts){super(),this._blockResetDuration=opts.blockResetDuration||2e4,this._usePastBlocks=opts.usePastBlocks||!1,this._currentBlock=null,this._isRunning=!1,this._onNewListener=this._onNewListener.bind(this),this._onRemoveListener=this._onRemoveListener.bind(this),this._resetCurrentBlock=this._resetCurrentBlock.bind(this),this._setupInternalEvents()}async destroy(){this._cancelBlockResetTimeout(),await this._maybeEnd(),super.removeAllListeners()}isRunning(){return this._isRunning}getCurrentBlock(){return this._currentBlock}async getLatestBlock(){if(this._currentBlock)return this._currentBlock;return await new Promise((resolve=>this.once("latest",resolve)))}removeAllListeners(eventName){return eventName?super.removeAllListeners(eventName):super.removeAllListeners(),this._setupInternalEvents(),this._onRemoveListener(),this}_setupInternalEvents(){this.removeListener("newListener",this._onNewListener),this.removeListener("removeListener",this._onRemoveListener),this.on("newListener",this._onNewListener),this.on("removeListener",this._onRemoveListener)}_onNewListener(eventName){blockTrackerEvents.includes(eventName)&&this._maybeStart()}_onRemoveListener(){this._getBlockTrackerEventCount()>0||this._maybeEnd()}async _maybeStart(){this._isRunning||(this._isRunning=!0,this._cancelBlockResetTimeout(),await this._start(),this.emit("_started"))}async _maybeEnd(){this._isRunning&&(this._isRunning=!1,this._setupBlockResetTimeout(),await this._end(),this.emit("_ended"))}_getBlockTrackerEventCount(){return blockTrackerEvents.map((eventName=>this.listenerCount(eventName))).reduce(calculateSum)}_shouldUseNewBlock(newBlock){const currentBlock=this._currentBlock;if(!currentBlock)return!0;const newBlockInt=hexToInt(newBlock),currentBlockInt=hexToInt(currentBlock);return this._usePastBlocks&&newBlockInt<currentBlockInt||newBlockInt>currentBlockInt}_newPotentialLatest(newBlock){this._shouldUseNewBlock(newBlock)&&this._setCurrentBlock(newBlock)}_setCurrentBlock(newBlock){const oldBlock=this._currentBlock;this._currentBlock=newBlock,this.emit("latest",newBlock),this.emit("sync",{oldBlock:oldBlock,newBlock:newBlock})}_setupBlockResetTimeout(){this._cancelBlockResetTimeout(),this._blockResetTimeout=setTimeout(this._resetCurrentBlock,this._blockResetDuration),this._blockResetTimeout.unref&&this._blockResetTimeout.unref()}_cancelBlockResetTimeout(){this._blockResetTimeout&&clearTimeout(this._blockResetTimeout)}_resetCurrentBlock(){this._currentBlock=null}}function hexToInt(hexInt){return Number.parseInt(hexInt,16)}exports.BaseBlockTracker=BaseBlockTracker;

/***/ }),

/***/ 541329:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.PollingBlockTracker=void 0;const json_rpc_random_id_1=__importDefault(__webpack_require__(136369)),pify_1=__importDefault(__webpack_require__(771379)),BaseBlockTracker_1=__webpack_require__(50507),logging_utils_1=__webpack_require__(596533),log=(0,logging_utils_1.createModuleLogger)(logging_utils_1.projectLogger,"polling-block-tracker"),createRandomId=(0,json_rpc_random_id_1.default)(),sec=1e3;class PollingBlockTracker extends BaseBlockTracker_1.BaseBlockTracker{constructor(opts={}){var _a;if(!opts.provider)throw new Error("PollingBlockTracker - no provider specified.");super(Object.assign(Object.assign({},opts),{blockResetDuration:null!==(_a=opts.blockResetDuration)&&void 0!==_a?_a:opts.pollingInterval})),this._provider=opts.provider,this._pollingInterval=opts.pollingInterval||2e4,this._retryTimeout=opts.retryTimeout||this._pollingInterval/10,this._keepEventLoopActive=void 0===opts.keepEventLoopActive||opts.keepEventLoopActive,this._setSkipCacheFlag=opts.setSkipCacheFlag||!1}async checkForLatestBlock(){return await this._updateLatestBlock(),await this.getLatestBlock()}async _start(){this._synchronize()}async _end(){}async _synchronize(){for(var _a;this._isRunning;)try{await this._updateLatestBlock();const promise=timeout(this._pollingInterval,!this._keepEventLoopActive);this.emit("_waitingForNextIteration"),await promise}catch(err){const newErr=new Error(`PollingBlockTracker - encountered an error while attempting to update latest block:\n${null!==(_a=err.stack)&&void 0!==_a?_a:err}`);try{this.emit("error",newErr)}catch(emitErr){console.error(newErr)}const promise=timeout(this._retryTimeout,!this._keepEventLoopActive);this.emit("_waitingForNextIteration"),await promise}}async _updateLatestBlock(){const latestBlock=await this._fetchLatestBlock();this._newPotentialLatest(latestBlock)}async _fetchLatestBlock(){const req={jsonrpc:"2.0",id:createRandomId(),method:"eth_blockNumber",params:[]};this._setSkipCacheFlag&&(req.skipCache=!0),log("Making request",req);const res=await(0,pify_1.default)((cb=>this._provider.sendAsync(req,cb)))();if(log("Got response",res),res.error)throw new Error(`PollingBlockTracker - encountered error fetching block:\n${res.error.message}`);return res.result}}function timeout(duration,unref){return new Promise((resolve=>{const timeoutRef=setTimeout(resolve,duration);timeoutRef.unref&&unref&&timeoutRef.unref()}))}exports.PollingBlockTracker=PollingBlockTracker;

/***/ }),

/***/ 389828:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.SubscribeBlockTracker=void 0;const json_rpc_random_id_1=__importDefault(__webpack_require__(136369)),BaseBlockTracker_1=__webpack_require__(50507),createRandomId=(0,json_rpc_random_id_1.default)();class SubscribeBlockTracker extends BaseBlockTracker_1.BaseBlockTracker{constructor(opts={}){if(!opts.provider)throw new Error("SubscribeBlockTracker - no provider specified.");super(opts),this._provider=opts.provider,this._subscriptionId=null}async checkForLatestBlock(){return await this.getLatestBlock()}async _start(){if(void 0===this._subscriptionId||null===this._subscriptionId)try{const blockNumber=await this._call("eth_blockNumber");this._subscriptionId=await this._call("eth_subscribe","newHeads"),this._provider.on("data",this._handleSubData.bind(this)),this._newPotentialLatest(blockNumber)}catch(e){this.emit("error",e)}}async _end(){if(null!==this._subscriptionId&&void 0!==this._subscriptionId)try{await this._call("eth_unsubscribe",this._subscriptionId),this._subscriptionId=null}catch(e){this.emit("error",e)}}_call(method,...params){return new Promise(((resolve,reject)=>{this._provider.sendAsync({id:createRandomId(),method:method,params:params,jsonrpc:"2.0"},((err,res)=>{err?reject(err):resolve(res.result)}))}))}_handleSubData(_,response){var _a;"eth_subscription"===response.method&&(null===(_a=response.params)||void 0===_a?void 0:_a.subscription)===this._subscriptionId&&this._newPotentialLatest(response.params.result.number)}}exports.SubscribeBlockTracker=SubscribeBlockTracker;

/***/ }),

/***/ 874783:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __createBinding=this&&this.__createBinding||(Object.create?function(o,m,k,k2){void 0===k2&&(k2=k),Object.defineProperty(o,k2,{enumerable:!0,get:function(){return m[k]}})}:function(o,m,k,k2){void 0===k2&&(k2=k),o[k2]=m[k]}),__exportStar=this&&this.__exportStar||function(m,exports){for(var p in m)"default"===p||Object.prototype.hasOwnProperty.call(exports,p)||__createBinding(exports,m,p)};Object.defineProperty(exports, "__esModule", ({value:!0})),__exportStar(__webpack_require__(541329),exports),__exportStar(__webpack_require__(389828),exports);

/***/ }),

/***/ 596533:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createModuleLogger=exports.projectLogger=void 0;const utils_1=__webpack_require__(506971);Object.defineProperty(exports, "createModuleLogger", ({enumerable:!0,get:function(){return utils_1.createModuleLogger}})),exports.projectLogger=(0,utils_1.createProjectLogger)("eth-block-tracker");

/***/ }),

/***/ 771379:
/***/ ((module) => {

"use strict";
const processFn=(fn,opts)=>function(){const P=opts.promiseModule,args=new Array(arguments.length);for(let i=0;i<arguments.length;i++)args[i]=arguments[i];return new P(((resolve,reject)=>{opts.errorFirst?args.push((function(err,result){if(opts.multiArgs){const results=new Array(arguments.length-1);for(let i=1;i<arguments.length;i++)results[i-1]=arguments[i];err?(results.unshift(err),reject(results)):resolve(results)}else err?reject(err):resolve(result)})):args.push((function(result){if(opts.multiArgs){const results=new Array(arguments.length-1);for(let i=0;i<arguments.length;i++)results[i]=arguments[i];resolve(results)}else resolve(result)})),fn.apply(this,args)}))};module.exports=(obj,opts)=>{opts=Object.assign({exclude:[/.+(Sync|Stream)$/],errorFirst:!0,promiseModule:Promise},opts);const filter=key=>{const match=pattern=>"string"==typeof pattern?key===pattern:pattern.test(key);return opts.include?opts.include.some(match):!opts.exclude.some(match)};let ret;ret="function"==typeof obj?function(){return opts.excludeMain?obj.apply(this,arguments):processFn(obj,opts).apply(this,arguments)}:Object.create(Object.getPrototypeOf(obj));for(const key in obj){const x=obj[key];ret[key]="function"==typeof x&&filter(key)?processFn(x,opts):x}return ret};

/***/ }),

/***/ 307222:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   clsx: () => (/* binding */ clsx),
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
function r(e){var t,f,n="";if("string"==typeof e||"number"==typeof e)n+=e;else if("object"==typeof e)if(Array.isArray(e))for(t=0;t<e.length;t++)e[t]&&(f=r(e[t]))&&(n&&(n+=" "),n+=f);else for(t in e)e[t]&&(n&&(n+=" "),n+=t);return n}function clsx(){for(var e,t,f=0,n="";f<arguments.length;)(e=arguments[f++])&&(t=r(e))&&(n&&(n+=" "),n+=t);return n}/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (clsx);

/***/ }),

/***/ 13753:
/***/ ((module, exports, __webpack_require__) => {

function useColors(){if("undefined"!=typeof window&&window.process&&("renderer"===window.process.type||window.process.__nwjs))return!0;if("undefined"!=typeof navigator&&navigator.userAgent&&navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/))return!1;let m;return"undefined"!=typeof document&&document.documentElement&&document.documentElement.style&&document.documentElement.style.WebkitAppearance||"undefined"!=typeof window&&window.console&&(window.console.firebug||window.console.exception&&window.console.table)||"undefined"!=typeof navigator&&navigator.userAgent&&(m=navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/))&&parseInt(m[1],10)>=31||"undefined"!=typeof navigator&&navigator.userAgent&&navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/)}function formatArgs(args){if(args[0]=(this.useColors?"%c":"")+this.namespace+(this.useColors?" %c":" ")+args[0]+(this.useColors?"%c ":" ")+"+"+module.exports.humanize(this.diff),!this.useColors)return;const c="color: "+this.color;args.splice(1,0,c,"color: inherit");let index=0,lastC=0;args[0].replace(/%[a-zA-Z%]/g,(match=>{"%%"!==match&&(index++,"%c"===match&&(lastC=index))})),args.splice(lastC,0,c)}function save(namespaces){try{namespaces?exports.storage.setItem("debug",namespaces):exports.storage.removeItem("debug")}catch(error){}}function load(){let r;try{r=exports.storage.getItem("debug")||exports.storage.getItem("DEBUG")}catch(error){}return!r&&"undefined"!=typeof process&&"env"in process&&(r=({"NODE_ENV":"production","PUBLIC_URL":"","WDS_SOCKET_HOST":undefined,"WDS_SOCKET_PATH":undefined,"WDS_SOCKET_PORT":undefined,"FAST_REFRESH":true,"REACT_APP_ALCHEMY_ETHEREUM_RPC":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_KEY":"RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_WSS":"wss://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_AMPLITUDE_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_KEY":"","REACT_APP_ANALYTICS_API_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_URL_V2":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_ENABLED":"false","REACT_APP_ANALYTICS_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_URL":"/v1/amplitude-proxy","REACT_APP_API_BASE":"http://127.0.0.1:4000/api","REACT_APP_API_BASE_URL":"/api","REACT_APP_API_KEY":"02f10c3cd2f24a2b89fe1d4fd1e1abf7","REACT_APP_APP_ORIGIN_OVERRIDE":"http://localhost:3000","REACT_APP_ARBISCAN_API_KEY":"B6SVGA7K3YBJEQ69AFKJF4YHVX","REACT_APP_ARBISCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_ARBITRUM_RPC":"https://arbitrum-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_AWS_API_ENDPOINT":"/v1/graphql","REACT_APP_BACKEND_BASE_URL":"http://127.0.0.1:4000","REACT_APP_BSCSCAN_API_KEY":"ZM8ACMJB67C2IXKKBF8URFUNSY","REACT_APP_BSCSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_BSC_RPC":"","REACT_APP_CHART_PRICE_FIXTURE":"false","REACT_APP_COINGECKO_API_KEY":"CG-cMVh5yyn1sJzwNARnwCy6yhj","REACT_APP_CONNECT_REST_EXPLORE_FIXTURE":"true","REACT_APP_CONNECT_REST_EXPLORE_SOURCE":"backend","REACT_APP_CONNECT_REST_FIXTURE_BASE_URL":"http://localhost:3000/connect-rest-fixtures","REACT_APP_DATADOG_APPLICATION_ID":"ee62dc9d-fde8-43bb-ac85-6955f2e0acff","REACT_APP_DATADOG_CLIENT_TOKEN":"08d28e8af2f9de1d00eba98346bc65be","REACT_APP_DATA_API_URL_OVERRIDE":"","REACT_APP_DEFAULT_PERMIT2_DEADLINE":"1800","REACT_APP_DEV_RPC_STUB_URL":"http://127.0.0.1:4001","REACT_APP_DOMAIN":"http://localhost:3000","REACT_APP_ETHERSCAN_API_KEY":"VZFDUWB3YGQ1YCDKTCU1D6DDSS","REACT_APP_ETHERSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_FRONTEND_URL":"http://localhost:3000","REACT_APP_GATING_USE_LOCAL":"1","REACT_APP_GIT_COMMIT_HASH":"f34c85aa92427b9d93a2dc8d88ca54697cae68da","REACT_APP_GRAPHQL_URL":"/api/v1/graphql","REACT_APP_HOST":"http://localhost:3000","REACT_APP_INFURA_KEY":"3aa46f20891b413a8f4b1e36e577b907","REACT_APP_INFURA_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_INFURA_WSS":"wss://mainnet.infura.io/ws/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_IS_UNISWAP_INTERFACE":"true","REACT_APP_LOCAL_ANVIL_FORK":"false","REACT_APP_LOCAL_ANVIL_RPC_1":"http://127.0.0.1:8545","REACT_APP_LOCAL_ANVIL_RPC_8453":"http://127.0.0.1:8546","REACT_APP_LOCAL_DATADOG":"true","REACT_APP_MAINNET_RPC_URL":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_MOONPAY_API":"https://api.moonpay.com","REACT_APP_MOONPAY_LINK":"https://buy.moonpay.com","REACT_APP_MOONPAY_PUBLISHABLE_KEY":"","REACT_APP_OPTIMISM_API_KEY":"66N5FRNV1ZD4I87S7MAHCJVXFJ","REACT_APP_OPTIMISM_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_OPTIMISM_RPC":"https://optimism-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_POLYGON_RPC":"https://polygon-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_PUBLIC_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_QUICKNODE_ENDPOINT_NAME":"solitary-hidden-voice","REACT_APP_QUICKNODE_ENDPOINT_TOKEN":"c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUICKNODE_URL":"https://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER":"true","REACT_APP_REOWN_CLIENT_ID":"d62a4e6118b3f8218873b70554aea03a","REACT_APP_RPC_PROXY_APPEND_FALLBACKS":"false","REACT_APP_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_1":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_RPC_URL_10":"https://mainnet.optimism.io","REACT_APP_RPC_URL_10143":"https://testnet-rpc.monad.xyz","REACT_APP_RPC_URL_11155111":"https://sepolia.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_130":"https://mainnet.unichain.org","REACT_APP_RPC_URL_1301":"https://sepolia-1320.unichain.org","REACT_APP_RPC_URL_137":"https://polygon-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_143":"https://monad.drpc.org","REACT_APP_RPC_URL_1868":"https://rpc.soneium.org","REACT_APP_RPC_URL_196":"https://rpc.xlayer.tech","REACT_APP_RPC_URL_324":"https://zksync-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_42161":"https://arb1.arbitrum.io/rpc","REACT_APP_RPC_URL_42220":"https://celo-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_43114":"https://avalanche-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_URL_480":"https://worldchain-mainnet.g.alchemy.com/public","REACT_APP_RPC_URL_56":"https://bsc-dataseed1.bnbchain.org","REACT_APP_RPC_URL_7777777":"https://rpc.zora.energy/","REACT_APP_RPC_URL_81457":"https://blast-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_8453":"https://base-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_USE_BACKEND_PROXY":"true","REACT_APP_SESSION_SECRET":"2e1b7c6f8a9d4e3c5f7a1b2c3d4e5f6a","REACT_APP_SNOWNTRACE_API_KEY":"ATJQERBKV1CI3GVKNSE3Q7RGEJ","REACT_APP_SNOWNTRACE_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_SOLANA_RPC_URL":"https://tyo73.nodes.rpcpool.com","REACT_APP_SPENDER_ADDRESS":"0x000000000022d473030f116ddee9f6b43ac78ba3","REACT_APP_STATSIG_API_KEY":"","REACT_APP_STATSIG_DISABLED":"false","REACT_APP_STATSIG_PROXY_URL":"","REACT_APP_STATSIG_PROXY_URL_OVERRIDE":"/v1/statsig-proxy","REACT_APP_TEMP_API_URL":"","REACT_APP_TRADING_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_TRON_EXTRA_TOKENS":"","REACT_APP_TRON_EXTRA_TOKENS_LIST":"","REACT_APP_TRON_SPENDER":"","REACT_APP_TRON_USDT":"","REACT_APP_UNISWAP_BASE_API_URL":"http://127.0.0.1:4000/v1/graphql","REACT_APP_UNISWAP_DELEGATION_ADDRESS":"0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00","REACT_APP_UNISWAP_GATEWAY_DNS":"http://127.0.0.1:4000/api","REACT_APP_UNISWAP_X_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_USE_LOCAL_TOKEN_LISTS":"true","REACT_APP_USE_LOCAL_TOKEN_LOGOS":"true","REACT_APP_USE_LOCAL_WEB_IMAGES":"true","REACT_APP_V4_SQRT_LIMIT_QUOTER_1":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155111":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_130":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1301":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_137":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1868":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_196":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_30":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_324":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42161":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421613":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421614":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_4217":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42220":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_43114":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_44787":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_480":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_5":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_56":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_59144":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_7777777":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_80001":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_81457":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_8453":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84531":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84532":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_999999999":"","REACT_APP_WALLETCONNECT_RELAY_PROXY":"0","REACT_APP_WALLET_CONNECT_PROJECT_ID":"c7f19a459697951ce3cba5159b7f700b","REACT_APP_QUICKNODE_WSS":"wss://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_SYNCNODE_DELEGATE_FLOW":"true","REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS":"","REACT_APP_SYNCNODE_CONNECT_FLOW":"permit2"}).DEBUG),r}function localstorage(){try{return localStorage}catch(error){}}exports.formatArgs=formatArgs,exports.save=save,exports.load=load,exports.useColors=useColors,exports.storage=localstorage(),exports.destroy=(()=>{let warned=!1;return()=>{warned||(warned=!0,console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`."))}})(),exports.colors=["#0000CC","#0000FF","#0033CC","#0033FF","#0066CC","#0066FF","#0099CC","#0099FF","#00CC00","#00CC33","#00CC66","#00CC99","#00CCCC","#00CCFF","#3300CC","#3300FF","#3333CC","#3333FF","#3366CC","#3366FF","#3399CC","#3399FF","#33CC00","#33CC33","#33CC66","#33CC99","#33CCCC","#33CCFF","#6600CC","#6600FF","#6633CC","#6633FF","#66CC00","#66CC33","#9900CC","#9900FF","#9933CC","#9933FF","#99CC00","#99CC33","#CC0000","#CC0033","#CC0066","#CC0099","#CC00CC","#CC00FF","#CC3300","#CC3333","#CC3366","#CC3399","#CC33CC","#CC33FF","#CC6600","#CC6633","#CC9900","#CC9933","#CCCC00","#CCCC33","#FF0000","#FF0033","#FF0066","#FF0099","#FF00CC","#FF00FF","#FF3300","#FF3333","#FF3366","#FF3399","#FF33CC","#FF33FF","#FF6600","#FF6633","#FF9900","#FF9933","#FFCC00","#FFCC33"],exports.log=console.debug||console.log||(()=>{}),module.exports=__webpack_require__(610466)(exports);const{formatters:formatters}=module.exports;formatters.j=function(v){try{return JSON.stringify(v)}catch(error){return"[UnexpectedJSONParseError]: "+error.message}};

/***/ }),

/***/ 610466:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

function setup(env){function createDebug(namespace){let prevTime,namespacesCache,enabledCache,enableOverride=null;function debug(...args){if(!debug.enabled)return;const self=debug,curr=Number(new Date),ms=curr-(prevTime||curr);self.diff=ms,self.prev=prevTime,self.curr=curr,prevTime=curr,args[0]=createDebug.coerce(args[0]),"string"!=typeof args[0]&&args.unshift("%O");let index=0;args[0]=args[0].replace(/%([a-zA-Z%])/g,((match,format)=>{if("%%"===match)return"%";index++;const formatter=createDebug.formatters[format];if("function"==typeof formatter){const val=args[index];match=formatter.call(self,val),args.splice(index,1),index--}return match})),createDebug.formatArgs.call(self,args);(self.log||createDebug.log).apply(self,args)}return debug.namespace=namespace,debug.useColors=createDebug.useColors(),debug.color=createDebug.selectColor(namespace),debug.extend=extend,debug.destroy=createDebug.destroy,Object.defineProperty(debug,"enabled",{enumerable:!0,configurable:!1,get:()=>null!==enableOverride?enableOverride:(namespacesCache!==createDebug.namespaces&&(namespacesCache=createDebug.namespaces,enabledCache=createDebug.enabled(namespace)),enabledCache),set:v=>{enableOverride=v}}),"function"==typeof createDebug.init&&createDebug.init(debug),debug}function extend(namespace,delimiter){const newDebug=createDebug(this.namespace+(void 0===delimiter?":":delimiter)+namespace);return newDebug.log=this.log,newDebug}function matchesTemplate(search,template){let searchIndex=0,templateIndex=0,starIndex=-1,matchIndex=0;for(;searchIndex<search.length;)if(templateIndex<template.length&&(template[templateIndex]===search[searchIndex]||"*"===template[templateIndex]))"*"===template[templateIndex]?(starIndex=templateIndex,matchIndex=searchIndex,templateIndex++):(searchIndex++,templateIndex++);else{if(-1===starIndex)return!1;templateIndex=starIndex+1,matchIndex++,searchIndex=matchIndex}for(;templateIndex<template.length&&"*"===template[templateIndex];)templateIndex++;return templateIndex===template.length}return createDebug.debug=createDebug,createDebug.default=createDebug,createDebug.coerce=function(val){if(val instanceof Error)return val.stack||val.message;return val},createDebug.disable=function(){const namespaces=[...createDebug.names,...createDebug.skips.map((namespace=>"-"+namespace))].join(",");return createDebug.enable(""),namespaces},createDebug.enable=function(namespaces){createDebug.save(namespaces),createDebug.namespaces=namespaces,createDebug.names=[],createDebug.skips=[];const split=("string"==typeof namespaces?namespaces:"").trim().replace(/\s+/g,",").split(",").filter(Boolean);for(const ns of split)"-"===ns[0]?createDebug.skips.push(ns.slice(1)):createDebug.names.push(ns)},createDebug.enabled=function(name){for(const skip of createDebug.skips)if(matchesTemplate(name,skip))return!1;for(const ns of createDebug.names)if(matchesTemplate(name,ns))return!0;return!1},createDebug.humanize=__webpack_require__(510936),createDebug.destroy=function(){console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.")},Object.keys(env).forEach((key=>{createDebug[key]=env[key]})),createDebug.names=[],createDebug.skips=[],createDebug.formatters={},createDebug.selectColor=function(namespace){let hash=0;for(let i=0;i<namespace.length;i++)hash=(hash<<5)-hash+namespace.charCodeAt(i),hash|=0;return createDebug.colors[Math.abs(hash)%createDebug.colors.length]},createDebug.enable(createDebug.load()),createDebug}module.exports=setup;

/***/ }),

/***/ 830338:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var $defineProperty=__webpack_require__(978193),$SyntaxError=__webpack_require__(287653),$TypeError=__webpack_require__(868585),gopd=__webpack_require__(479758);module.exports=function(obj,property,value){if(!obj||"object"!=typeof obj&&"function"!=typeof obj)throw new $TypeError("`obj` must be an object or a function`");if("string"!=typeof property&&"symbol"!=typeof property)throw new $TypeError("`property` must be a string or a symbol`");if(arguments.length>3&&"boolean"!=typeof arguments[3]&&null!==arguments[3])throw new $TypeError("`nonEnumerable`, if provided, must be a boolean or null");if(arguments.length>4&&"boolean"!=typeof arguments[4]&&null!==arguments[4])throw new $TypeError("`nonWritable`, if provided, must be a boolean or null");if(arguments.length>5&&"boolean"!=typeof arguments[5]&&null!==arguments[5])throw new $TypeError("`nonConfigurable`, if provided, must be a boolean or null");if(arguments.length>6&&"boolean"!=typeof arguments[6])throw new $TypeError("`loose`, if provided, must be a boolean");var nonEnumerable=arguments.length>3?arguments[3]:null,nonWritable=arguments.length>4?arguments[4]:null,nonConfigurable=arguments.length>5?arguments[5]:null,loose=arguments.length>6&&arguments[6],desc=!!gopd&&gopd(obj,property);if($defineProperty)$defineProperty(obj,property,{configurable:null===nonConfigurable&&desc?desc.configurable:!nonConfigurable,enumerable:null===nonEnumerable&&desc?desc.enumerable:!nonEnumerable,value:value,writable:null===nonWritable&&desc?desc.writable:!nonWritable});else{if(!loose&&(nonEnumerable||nonWritable||nonConfigurable))throw new $SyntaxError("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");obj[property]=value}};

/***/ }),

/***/ 258685:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const BaseFilter=__webpack_require__(268896);class BaseFilterWithHistory extends BaseFilter{constructor(){super(),this.allResults=[]}async update(){throw new Error("BaseFilterWithHistory - no update method specified")}addResults(newResults){this.allResults=this.allResults.concat(newResults),super.addResults(newResults)}addInitialResults(newResults){this.allResults=this.allResults.concat(newResults),super.addInitialResults(newResults)}getAllResults(){return this.allResults}}module.exports=BaseFilterWithHistory;

/***/ }),

/***/ 268896:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SafeEventEmitter=(__webpack_require__(482420)["default"]);class BaseFilter extends SafeEventEmitter{constructor(){super(),this.updates=[]}async initialize(){}async update(){throw new Error("BaseFilter - no update method specified")}addResults(newResults){this.updates=this.updates.concat(newResults),newResults.forEach((result=>this.emit("update",result)))}addInitialResults(newResults){}getChangesAndClear(){const updates=this.updates;return this.updates=[],updates}}module.exports=BaseFilter;

/***/ }),

/***/ 840119:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const BaseFilter=__webpack_require__(268896),getBlocksForRange=__webpack_require__(196294),{incrementHexInt:incrementHexInt}=__webpack_require__(810246);class BlockFilter extends BaseFilter{constructor({provider:provider,params:params}){super(),this.type="block",this.provider=provider}async update({oldBlock:oldBlock,newBlock:newBlock}){const toBlock=newBlock,fromBlock=incrementHexInt(oldBlock),blockHashes=(await getBlocksForRange({provider:this.provider,fromBlock:fromBlock,toBlock:toBlock})).map((block=>block.hash));this.addResults(blockHashes)}}module.exports=BlockFilter;

/***/ }),

/***/ 196294:
/***/ ((module) => {

async function getBlocksForRange({provider:provider,fromBlock:fromBlock,toBlock:toBlock}){fromBlock||(fromBlock=toBlock);const fromBlockNumber=hexToInt(fromBlock),toBlockNumber=hexToInt(toBlock),missingBlockNumbers=Array(toBlockNumber-fromBlockNumber+1).fill().map(((_,index)=>fromBlockNumber+index)).map(intToHex);let blockBodies=await Promise.all(missingBlockNumbers.map((blockNum=>query(provider,"eth_getBlockByNumber",[blockNum,!1]))));return blockBodies=blockBodies.filter((block=>null!==block)),blockBodies}function hexToInt(hexString){return null==hexString?hexString:Number.parseInt(hexString,16)}function incrementHexInt(hexString){if(null==hexString)return hexString;return intToHex(hexToInt(hexString)+1)}function intToHex(int){if(null==int)return int;return"0x"+int.toString(16)}function sendAsync(provider,request){return new Promise(((resolve,reject)=>{provider.sendAsync(request,((error,response)=>{error?reject(error):response.error?reject(response.error):response.result?resolve(response.result):reject(new Error("Result was empty"))}))}))}async function query(provider,method,params){for(let i=0;i<3;i++)try{return await sendAsync(provider,{id:1,jsonrpc:"2.0",method:method,params:params})}catch(error){console.error(`provider.sendAsync failed: ${error.stack||error.message||error}`)}return null}module.exports=getBlocksForRange;

/***/ }),

/***/ 810246:
/***/ ((module) => {

function minBlockRef(...refs){return sortBlockRefs(refs)[0]}function maxBlockRef(...refs){const sortedRefs=sortBlockRefs(refs);return sortedRefs[sortedRefs.length-1]}function sortBlockRefs(refs){return refs.sort(((refA,refB)=>"latest"===refA||"earliest"===refB?1:"latest"===refB||"earliest"===refA?-1:hexToInt(refA)-hexToInt(refB)))}function bnToHex(bn){return"0x"+bn.toString(16)}function blockRefIsNumber(blockRef){return blockRef&&!["earliest","latest","pending"].includes(blockRef)}function hexToInt(hexString){return null==hexString?hexString:Number.parseInt(hexString,16)}function incrementHexInt(hexString){if(null==hexString)return hexString;return intToHex(hexToInt(hexString)+1)}function intToHex(int){if(null==int)return int;let hexString=int.toString(16);return hexString.length%2&&(hexString="0"+hexString),"0x"+hexString}function unsafeRandomBytes(byteCount){let result="0x";for(let i=0;i<byteCount;i++)result+=unsafeRandomNibble(),result+=unsafeRandomNibble();return result}function unsafeRandomNibble(){return Math.floor(16*Math.random()).toString(16)}module.exports={minBlockRef:minBlockRef,maxBlockRef:maxBlockRef,sortBlockRefs:sortBlockRefs,bnToHex:bnToHex,blockRefIsNumber:blockRefIsNumber,hexToInt:hexToInt,incrementHexInt:incrementHexInt,intToHex:intToHex,unsafeRandomBytes:unsafeRandomBytes};

/***/ }),

/***/ 259676:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const Mutex=(__webpack_require__(971173)/* .Mutex */ .WU),{createAsyncMiddleware:createAsyncMiddleware,createScaffoldMiddleware:createScaffoldMiddleware}=__webpack_require__(413383),LogFilter=__webpack_require__(859497),BlockFilter=__webpack_require__(840119),TxFilter=__webpack_require__(617596),{intToHex:intToHex,hexToInt:hexToInt}=__webpack_require__(810246);function createEthFilterMiddleware({blockTracker:blockTracker,provider:provider}){let filterIndex=0,filters={};const mutex=new Mutex,waitForFree=mutexMiddlewareWrapper({mutex:mutex}),middleware=createScaffoldMiddleware({eth_newFilter:waitForFree(toFilterCreationMiddleware(newLogFilter)),eth_newBlockFilter:waitForFree(toFilterCreationMiddleware(newBlockFilter)),eth_newPendingTransactionFilter:waitForFree(toFilterCreationMiddleware(newPendingTransactionFilter)),eth_uninstallFilter:waitForFree(toAsyncRpcMiddleware(uninstallFilterHandler)),eth_getFilterChanges:waitForFree(toAsyncRpcMiddleware(getFilterChanges)),eth_getFilterLogs:waitForFree(toAsyncRpcMiddleware(getFilterLogs))}),filterUpdater=async({oldBlock:oldBlock,newBlock:newBlock})=>{if(0===filters.length)return;const releaseLock=await mutex.acquire();try{await Promise.all(objValues(filters).map((async filter=>{try{await filter.update({oldBlock:oldBlock,newBlock:newBlock})}catch(err){console.error(err)}})))}catch(err){console.error(err)}releaseLock()};return middleware.newLogFilter=newLogFilter,middleware.newBlockFilter=newBlockFilter,middleware.newPendingTransactionFilter=newPendingTransactionFilter,middleware.uninstallFilter=uninstallFilterHandler,middleware.getFilterChanges=getFilterChanges,middleware.getFilterLogs=getFilterLogs,middleware.destroy=()=>{!async function(){const prevFilterCount=objValues(filters).length;filters={},updateBlockTrackerSubs({prevFilterCount:prevFilterCount,newFilterCount:0})}()},middleware;async function newLogFilter(params){const filter=new LogFilter({provider:provider,params:params});await installFilter(filter);return filter}async function newBlockFilter(){const filter=new BlockFilter({provider:provider});await installFilter(filter);return filter}async function newPendingTransactionFilter(){const filter=new TxFilter({provider:provider});await installFilter(filter);return filter}async function getFilterChanges(filterIndexHex){const filterIndex=hexToInt(filterIndexHex),filter=filters[filterIndex];if(!filter)throw new Error(`No filter for index "${filterIndex}"`);return filter.getChangesAndClear()}async function getFilterLogs(filterIndexHex){const filterIndex=hexToInt(filterIndexHex),filter=filters[filterIndex];if(!filter)throw new Error(`No filter for index "${filterIndex}"`);let results=[];return"log"===filter.type&&(results=filter.getAllResults()),results}async function uninstallFilterHandler(filterIndexHex){const filterIndex=hexToInt(filterIndexHex),filter=filters[filterIndex],result=Boolean(filter);return result&&await async function(filterIndex){const prevFilterCount=objValues(filters).length;delete filters[filterIndex];const newFilterCount=objValues(filters).length;updateBlockTrackerSubs({prevFilterCount:prevFilterCount,newFilterCount:newFilterCount})}(filterIndex),result}async function installFilter(filter){const prevFilterCount=objValues(filters).length,currentBlock=await blockTracker.getLatestBlock();await filter.initialize({currentBlock:currentBlock}),filterIndex++,filters[filterIndex]=filter,filter.id=filterIndex,filter.idHex=intToHex(filterIndex);return updateBlockTrackerSubs({prevFilterCount:prevFilterCount,newFilterCount:objValues(filters).length}),filterIndex}function updateBlockTrackerSubs({prevFilterCount:prevFilterCount,newFilterCount:newFilterCount}){0===prevFilterCount&&newFilterCount>0?blockTracker.on("sync",filterUpdater):prevFilterCount>0&&0===newFilterCount&&blockTracker.removeListener("sync",filterUpdater)}}function toFilterCreationMiddleware(createFilterFn){return toAsyncRpcMiddleware((async(...args)=>{const filter=await createFilterFn(...args);return intToHex(filter.id)}))}function toAsyncRpcMiddleware(asyncFn){return createAsyncMiddleware((async(req,res)=>{const result=await asyncFn.apply(null,req.params);res.result=result}))}function mutexMiddlewareWrapper({mutex:mutex}){return middleware=>async(req,res,next,end)=>{(await mutex.acquire())(),middleware(req,res,next,end)}}function objValues(obj,fn){const values=[];for(let key in obj)values.push(obj[key]);return values}module.exports=createEthFilterMiddleware;

/***/ }),

/***/ 859497:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const EthQuery=__webpack_require__(114200),pify=__webpack_require__(451245),BaseFilterWithHistory=__webpack_require__(258685),{bnToHex:bnToHex,hexToInt:hexToInt,incrementHexInt:incrementHexInt,minBlockRef:minBlockRef,blockRefIsNumber:blockRefIsNumber}=__webpack_require__(810246);class LogFilter extends BaseFilterWithHistory{constructor({provider:provider,params:params}){super(),this.type="log",this.ethQuery=new EthQuery(provider),this.params=Object.assign({fromBlock:"latest",toBlock:"latest",address:void 0,topics:[]},params),this.params.address&&(Array.isArray(this.params.address)||(this.params.address=[this.params.address]),this.params.address=this.params.address.map((address=>address.toLowerCase())))}async initialize({currentBlock:currentBlock}){let fromBlock=this.params.fromBlock;["latest","pending"].includes(fromBlock)&&(fromBlock=currentBlock),"earliest"===fromBlock&&(fromBlock="0x0"),this.params.fromBlock=fromBlock;const toBlock=minBlockRef(this.params.toBlock,currentBlock),params=Object.assign({},this.params,{toBlock:toBlock}),newLogs=await this._fetchLogs(params);this.addInitialResults(newLogs)}async update({oldBlock:oldBlock,newBlock:newBlock}){const toBlock=newBlock;let fromBlock;fromBlock=oldBlock?incrementHexInt(oldBlock):newBlock;const params=Object.assign({},this.params,{fromBlock:fromBlock,toBlock:toBlock}),matchingLogs=(await this._fetchLogs(params)).filter((log=>this.matchLog(log)));this.addResults(matchingLogs)}async _fetchLogs(params){return await pify((cb=>this.ethQuery.getLogs(params,cb)))()}matchLog(log){if(hexToInt(this.params.fromBlock)>=hexToInt(log.blockNumber))return!1;if(blockRefIsNumber(this.params.toBlock)&&hexToInt(this.params.toBlock)<=hexToInt(log.blockNumber))return!1;const normalizedLogAddress=log.address&&log.address.toLowerCase();if(this.params.address&&normalizedLogAddress&&!this.params.address.includes(normalizedLogAddress))return!1;return this.params.topics.every(((topicPattern,index)=>{let logTopic=log.topics[index];if(!logTopic)return!1;logTopic=logTopic.toLowerCase();let subtopicsToMatch=Array.isArray(topicPattern)?topicPattern:[topicPattern];if(subtopicsToMatch.includes(null))return!0;subtopicsToMatch=subtopicsToMatch.map((topic=>topic.toLowerCase()));return subtopicsToMatch.includes(logTopic)}))}}module.exports=LogFilter;

/***/ }),

/***/ 657734:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __importDefault=this&&this.__importDefault||function(mod){return mod&&mod.__esModule?mod:{default:mod}};Object.defineProperty(exports, "__esModule", ({value:!0})),exports.JsonRpcEngine=void 0;const safe_event_emitter_1=__importDefault(__webpack_require__(584613)),eth_rpc_errors_1=__webpack_require__(326336);class JsonRpcEngine extends safe_event_emitter_1.default{constructor(){super(),this._middleware=[]}push(middleware){this._middleware.push(middleware)}handle(req,cb){if(cb&&"function"!=typeof cb)throw new Error('"callback" must be a function if provided.');return Array.isArray(req)?cb?this._handleBatch(req,cb):this._handleBatch(req):cb?this._handle(req,cb):this._promiseHandle(req)}asMiddleware(){return async(req,res,next,end)=>{try{const[middlewareError,isComplete,returnHandlers]=await JsonRpcEngine._runAllMiddleware(req,res,this._middleware);return isComplete?(await JsonRpcEngine._runReturnHandlers(returnHandlers),end(middlewareError)):next((async handlerCallback=>{try{await JsonRpcEngine._runReturnHandlers(returnHandlers)}catch(error){return handlerCallback(error)}return handlerCallback()}))}catch(error){return end(error)}}}async _handleBatch(reqs,cb){try{const responses=await Promise.all(reqs.map(this._promiseHandle.bind(this)));return cb?cb(null,responses):responses}catch(error){if(cb)return cb(error);throw error}}_promiseHandle(req){return new Promise((resolve=>{this._handle(req,((_err,res)=>{resolve(res)}))}))}async _handle(callerReq,cb){if(!callerReq||Array.isArray(callerReq)||"object"!=typeof callerReq){const error=new eth_rpc_errors_1.EthereumRpcError(eth_rpc_errors_1.errorCodes.rpc.invalidRequest,"Requests must be plain objects. Received: "+typeof callerReq,{request:callerReq});return cb(error,{id:void 0,jsonrpc:"2.0",error:error})}if("string"!=typeof callerReq.method){const error=new eth_rpc_errors_1.EthereumRpcError(eth_rpc_errors_1.errorCodes.rpc.invalidRequest,"Must specify a string method. Received: "+typeof callerReq.method,{request:callerReq});return cb(error,{id:callerReq.id,jsonrpc:"2.0",error:error})}const req=Object.assign({},callerReq),res={id:req.id,jsonrpc:req.jsonrpc};let error=null;try{await this._processRequest(req,res)}catch(_error){error=_error}return error&&(delete res.result,res.error||(res.error=eth_rpc_errors_1.serializeError(error))),cb(error,res)}async _processRequest(req,res){const[error,isComplete,returnHandlers]=await JsonRpcEngine._runAllMiddleware(req,res,this._middleware);if(JsonRpcEngine._checkForCompletion(req,res,isComplete),await JsonRpcEngine._runReturnHandlers(returnHandlers),error)throw error}static async _runAllMiddleware(req,res,middlewareStack){const returnHandlers=[];let error=null,isComplete=!1;for(const middleware of middlewareStack)if([error,isComplete]=await JsonRpcEngine._runMiddleware(req,res,middleware,returnHandlers),isComplete)break;return[error,isComplete,returnHandlers.reverse()]}static _runMiddleware(req,res,middleware,returnHandlers){return new Promise((resolve=>{const end=err=>{const error=err||res.error;error&&(res.error=eth_rpc_errors_1.serializeError(error)),resolve([error,!0])},next=returnHandler=>{res.error?end(res.error):(returnHandler&&("function"!=typeof returnHandler&&end(new eth_rpc_errors_1.EthereumRpcError(eth_rpc_errors_1.errorCodes.rpc.internal,`JsonRpcEngine: "next" return handlers must be functions. Received "${typeof returnHandler}" for request:\n${jsonify(req)}`,{request:req})),returnHandlers.push(returnHandler)),resolve([null,!1]))};try{middleware(req,res,next,end)}catch(error){end(error)}}))}static async _runReturnHandlers(handlers){for(const handler of handlers)await new Promise(((resolve,reject)=>{handler((err=>err?reject(err):resolve()))}))}static _checkForCompletion(req,res,isComplete){if(!("result"in res)&&!("error"in res))throw new eth_rpc_errors_1.EthereumRpcError(eth_rpc_errors_1.errorCodes.rpc.internal,`JsonRpcEngine: Response has no error or result for request:\n${jsonify(req)}`,{request:req});if(!isComplete)throw new eth_rpc_errors_1.EthereumRpcError(eth_rpc_errors_1.errorCodes.rpc.internal,`JsonRpcEngine: Nothing ended request:\n${jsonify(req)}`,{request:req})}}function jsonify(request){return JSON.stringify(request,null,2)}exports.JsonRpcEngine=JsonRpcEngine;

/***/ }),

/***/ 866317:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
function createAsyncMiddleware(asyncMiddleware){return async(req,res,next,end)=>{let resolveNextPromise;const nextPromise=new Promise((resolve=>{resolveNextPromise=resolve}));let returnHandlerCallback=null,nextWasCalled=!1;const asyncNext=async()=>{nextWasCalled=!0,next((runReturnHandlersCallback=>{returnHandlerCallback=runReturnHandlersCallback,resolveNextPromise()})),await nextPromise};try{await asyncMiddleware(req,res,asyncNext),nextWasCalled?(await nextPromise,returnHandlerCallback(null)):end(null)}catch(error){returnHandlerCallback?returnHandlerCallback(error):end(error)}}}Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createAsyncMiddleware=void 0,exports.createAsyncMiddleware=createAsyncMiddleware;

/***/ }),

/***/ 93516:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
function createScaffoldMiddleware(handlers){return(req,res,next,end)=>{const handler=handlers[req.method];return void 0===handler?next():"function"==typeof handler?handler(req,res,next,end):(res.result=handler,end())}}Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createScaffoldMiddleware=void 0,exports.createScaffoldMiddleware=createScaffoldMiddleware;

/***/ }),

/***/ 522143:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.getUniqueId=void 0;const MAX=4294967295;let idCounter=Math.floor(Math.random()*MAX);function getUniqueId(){return idCounter=(idCounter+1)%MAX,idCounter}exports.getUniqueId=getUniqueId;

/***/ }),

/***/ 80620:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.createIdRemapMiddleware=void 0;const getUniqueId_1=__webpack_require__(522143);function createIdRemapMiddleware(){return(req,res,next,_end)=>{const originalId=req.id,newId=getUniqueId_1.getUniqueId();req.id=newId,res.id=newId,next((done=>{req.id=originalId,res.id=originalId,done()}))}}exports.createIdRemapMiddleware=createIdRemapMiddleware;

/***/ }),

/***/ 413383:
/***/ (function(__unused_webpack_module, exports, __webpack_require__) {

"use strict";
var __createBinding=this&&this.__createBinding||(Object.create?function(o,m,k,k2){void 0===k2&&(k2=k),Object.defineProperty(o,k2,{enumerable:!0,get:function(){return m[k]}})}:function(o,m,k,k2){void 0===k2&&(k2=k),o[k2]=m[k]}),__exportStar=this&&this.__exportStar||function(m,exports){for(var p in m)"default"===p||Object.prototype.hasOwnProperty.call(exports,p)||__createBinding(exports,m,p)};Object.defineProperty(exports, "__esModule", ({value:!0})),__exportStar(__webpack_require__(80620),exports),__exportStar(__webpack_require__(866317),exports),__exportStar(__webpack_require__(93516),exports),__exportStar(__webpack_require__(522143),exports),__exportStar(__webpack_require__(657734),exports),__exportStar(__webpack_require__(227261),exports);

/***/ }),

/***/ 227261:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.mergeMiddleware=void 0;const JsonRpcEngine_1=__webpack_require__(657734);function mergeMiddleware(middlewareStack){const engine=new JsonRpcEngine_1.JsonRpcEngine;return middlewareStack.forEach((middleware=>engine.push(middleware))),engine.asMiddleware()}exports.mergeMiddleware=mergeMiddleware;

/***/ }),

/***/ 584613:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0}));const events_1=__webpack_require__(876620);function safeApply(handler,context,args){try{Reflect.apply(handler,context,args)}catch(err){setTimeout((()=>{throw err}))}}function arrayClone(arr){const n=arr.length,copy=new Array(n);for(let i=0;i<n;i+=1)copy[i]=arr[i];return copy}class SafeEventEmitter extends events_1.EventEmitter{emit(type,...args){let doError="error"===type;const events=this._events;if(void 0!==events)doError=doError&&void 0===events.error;else if(!doError)return!1;if(doError){let er;if(args.length>0&&([er]=args),er instanceof Error)throw er;const err=new Error("Unhandled error."+(er?` (${er.message})`:""));throw err.context=er,err}const handler=events[type];if(void 0===handler)return!1;if("function"==typeof handler)safeApply(handler,this,args);else{const len=handler.length,listeners=arrayClone(handler);for(let i=0;i<len;i+=1)safeApply(listeners[i],this,args)}return!0}}exports["default"]=SafeEventEmitter;

/***/ }),

/***/ 451245:
/***/ ((module) => {

"use strict";
const processFn=(fn,options,proxy,unwrapped)=>function(...arguments_){return new(0,options.promiseModule)(((resolve,reject)=>{options.multiArgs?arguments_.push(((...result)=>{options.errorFirst?result[0]?reject(result):(result.shift(),resolve(result)):resolve(result)})):options.errorFirst?arguments_.push(((error,result)=>{error?reject(error):resolve(result)})):arguments_.push(resolve);const self=this===proxy?unwrapped:this;Reflect.apply(fn,self,arguments_)}))},filterCache=new WeakMap;module.exports=(input,options)=>{options={exclude:[/.+(?:Sync|Stream)$/],errorFirst:!0,promiseModule:Promise,...options};const objectType=typeof input;if(null===input||"object"!==objectType&&"function"!==objectType)throw new TypeError(`Expected \`input\` to be a \`Function\` or \`Object\`, got \`${null===input?"null":objectType}\``);const cache=new WeakMap,proxy=new Proxy(input,{apply(target,thisArg,args){const cached=cache.get(target);if(cached)return Reflect.apply(cached,thisArg,args);const pified=options.excludeMain?target:processFn(target,options,proxy,target);return cache.set(target,pified),Reflect.apply(pified,thisArg,args)},get(target,key){const property=target[key];if(!((target,key)=>{let cached=filterCache.get(target);if(cached||(cached={},filterCache.set(target,cached)),key in cached)return cached[key];const match=pattern=>"string"==typeof pattern||"symbol"==typeof key?key===pattern:pattern.test(key),desc=Reflect.getOwnPropertyDescriptor(target,key),writableOrConfigurableOwn=void 0===desc||desc.writable||desc.configurable,shouldFilter=(options.include?options.include.some(match):!options.exclude.some(match))&&writableOrConfigurableOwn;return cached[key]=shouldFilter,shouldFilter})(target,key)||property===Function.prototype[key])return property;const cached=cache.get(property);if(cached)return cached;if("function"==typeof property){const pified=processFn(property,options,proxy,target);return cache.set(property,pified),pified}return property}});return proxy};

/***/ }),

/***/ 68109:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SafeEventEmitter=(__webpack_require__(482420)["default"]),{createAsyncMiddleware:createAsyncMiddleware,createScaffoldMiddleware:createScaffoldMiddleware}=__webpack_require__(413383),createFilterMiddleware=__webpack_require__(259676),{unsafeRandomBytes:unsafeRandomBytes,incrementHexInt:incrementHexInt}=__webpack_require__(810246),getBlocksForRange=__webpack_require__(196294);function createSubscriptionMiddleware({blockTracker:blockTracker,provider:provider}){const subscriptions={},filterManager=createFilterMiddleware({blockTracker:blockTracker,provider:provider});let isDestroyed=!1;const events=new SafeEventEmitter,middleware=createScaffoldMiddleware({eth_subscribe:createAsyncMiddleware((async function(req,res){if(isDestroyed)throw new Error("SubscriptionManager - attempting to use after destroying");const subscriptionType=req.params[0],subId=unsafeRandomBytes(16);let sub;switch(subscriptionType){case"newHeads":sub=function({subId:subId}){const sub={type:subscriptionType,destroy:async()=>{blockTracker.removeListener("sync",sub.update)},update:async({oldBlock:oldBlock,newBlock:newBlock})=>{const toBlock=newBlock,fromBlock=incrementHexInt(oldBlock);(await getBlocksForRange({provider:provider,fromBlock:fromBlock,toBlock:toBlock})).map(normalizeBlock).filter((block=>null!==block)).forEach((value=>{_emitSubscriptionResult(subId,value)}))}};return blockTracker.on("sync",sub.update),sub}({subId:subId});break;case"logs":const filterParams=req.params[1];sub=function({subId:subId,filter:filter}){filter.on("update",(result=>_emitSubscriptionResult(subId,result)));const sub={type:subscriptionType,destroy:async()=>await filterManager.uninstallFilter(filter.idHex)};return sub}({subId:subId,filter:await filterManager.newLogFilter(filterParams)});break;default:throw new Error(`SubscriptionManager - unsupported subscription type "${subscriptionType}"`)}return subscriptions[subId]=sub,void(res.result=subId)})),eth_unsubscribe:createAsyncMiddleware((async function(req,res){if(isDestroyed)throw new Error("SubscriptionManager - attempting to use after destroying");const id=req.params[0],subscription=subscriptions[id];if(!subscription)return void(res.result=!1);delete subscriptions[id],await subscription.destroy(),res.result=!0}))});return middleware.destroy=function(){events.removeAllListeners();for(const id in subscriptions)subscriptions[id].destroy(),delete subscriptions[id];isDestroyed=!0},{events:events,middleware:middleware};function _emitSubscriptionResult(filterIdHex,value){events.emit("notification",{jsonrpc:"2.0",method:"eth_subscription",params:{subscription:filterIdHex,result:value}})}}function normalizeBlock(block){return null==block?null:{hash:block.hash,parentHash:block.parentHash,sha3Uncles:block.sha3Uncles,miner:block.miner,stateRoot:block.stateRoot,transactionsRoot:block.transactionsRoot,receiptsRoot:block.receiptsRoot,logsBloom:block.logsBloom,difficulty:block.difficulty,number:block.number,gasLimit:block.gasLimit,gasUsed:block.gasUsed,nonce:block.nonce,mixHash:block.mixHash,timestamp:block.timestamp,extraData:block.extraData}}module.exports=createSubscriptionMiddleware;

/***/ }),

/***/ 617596:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const BaseFilter=__webpack_require__(268896),getBlocksForRange=__webpack_require__(196294),{incrementHexInt:incrementHexInt}=__webpack_require__(810246);class TxFilter extends BaseFilter{constructor({provider:provider}){super(),this.type="tx",this.provider=provider}async update({oldBlock:oldBlock}){const toBlock=oldBlock,fromBlock=incrementHexInt(oldBlock),blocks=await getBlocksForRange({provider:this.provider,fromBlock:fromBlock,toBlock:toBlock}),blockTxHashes=[];for(const block of blocks)blockTxHashes.push(...block.transactions);this.addResults(blockTxHashes)}}module.exports=TxFilter;

/***/ }),

/***/ 114200:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const extend=__webpack_require__(313269),createRandomId=__webpack_require__(136369)();function EthQuery(provider){this.currentProvider=provider}function generateFnFor(methodName){return function(){var args=[].slice.call(arguments),cb=args.pop();this.sendAsync({method:methodName,params:args},cb)}}function generateFnWithDefaultBlockFor(argCount,methodName){return function(){var args=[].slice.call(arguments),cb=args.pop();args.length<argCount&&args.push("latest"),this.sendAsync({method:methodName,params:args},cb)}}function createPayload(data){return extend({id:createRandomId(),jsonrpc:"2.0",params:[]},data)}module.exports=EthQuery,EthQuery.prototype.getBalance=generateFnWithDefaultBlockFor(2,"eth_getBalance"),EthQuery.prototype.getCode=generateFnWithDefaultBlockFor(2,"eth_getCode"),EthQuery.prototype.getTransactionCount=generateFnWithDefaultBlockFor(2,"eth_getTransactionCount"),EthQuery.prototype.getStorageAt=generateFnWithDefaultBlockFor(3,"eth_getStorageAt"),EthQuery.prototype.call=generateFnWithDefaultBlockFor(2,"eth_call"),EthQuery.prototype.protocolVersion=generateFnFor("eth_protocolVersion"),EthQuery.prototype.syncing=generateFnFor("eth_syncing"),EthQuery.prototype.coinbase=generateFnFor("eth_coinbase"),EthQuery.prototype.mining=generateFnFor("eth_mining"),EthQuery.prototype.hashrate=generateFnFor("eth_hashrate"),EthQuery.prototype.gasPrice=generateFnFor("eth_gasPrice"),EthQuery.prototype.accounts=generateFnFor("eth_accounts"),EthQuery.prototype.blockNumber=generateFnFor("eth_blockNumber"),EthQuery.prototype.getBlockTransactionCountByHash=generateFnFor("eth_getBlockTransactionCountByHash"),EthQuery.prototype.getBlockTransactionCountByNumber=generateFnFor("eth_getBlockTransactionCountByNumber"),EthQuery.prototype.getUncleCountByBlockHash=generateFnFor("eth_getUncleCountByBlockHash"),EthQuery.prototype.getUncleCountByBlockNumber=generateFnFor("eth_getUncleCountByBlockNumber"),EthQuery.prototype.sign=generateFnFor("eth_sign"),EthQuery.prototype.sendTransaction=generateFnFor("eth_sendTransaction"),EthQuery.prototype.sendRawTransaction=generateFnFor("eth_sendRawTransaction"),EthQuery.prototype.estimateGas=generateFnFor("eth_estimateGas"),EthQuery.prototype.getBlockByHash=generateFnFor("eth_getBlockByHash"),EthQuery.prototype.getBlockByNumber=generateFnFor("eth_getBlockByNumber"),EthQuery.prototype.getTransactionByHash=generateFnFor("eth_getTransactionByHash"),EthQuery.prototype.getTransactionByBlockHashAndIndex=generateFnFor("eth_getTransactionByBlockHashAndIndex"),EthQuery.prototype.getTransactionByBlockNumberAndIndex=generateFnFor("eth_getTransactionByBlockNumberAndIndex"),EthQuery.prototype.getTransactionReceipt=generateFnFor("eth_getTransactionReceipt"),EthQuery.prototype.getUncleByBlockHashAndIndex=generateFnFor("eth_getUncleByBlockHashAndIndex"),EthQuery.prototype.getUncleByBlockNumberAndIndex=generateFnFor("eth_getUncleByBlockNumberAndIndex"),EthQuery.prototype.getCompilers=generateFnFor("eth_getCompilers"),EthQuery.prototype.compileLLL=generateFnFor("eth_compileLLL"),EthQuery.prototype.compileSolidity=generateFnFor("eth_compileSolidity"),EthQuery.prototype.compileSerpent=generateFnFor("eth_compileSerpent"),EthQuery.prototype.newFilter=generateFnFor("eth_newFilter"),EthQuery.prototype.newBlockFilter=generateFnFor("eth_newBlockFilter"),EthQuery.prototype.newPendingTransactionFilter=generateFnFor("eth_newPendingTransactionFilter"),EthQuery.prototype.uninstallFilter=generateFnFor("eth_uninstallFilter"),EthQuery.prototype.getFilterChanges=generateFnFor("eth_getFilterChanges"),EthQuery.prototype.getFilterLogs=generateFnFor("eth_getFilterLogs"),EthQuery.prototype.getLogs=generateFnFor("eth_getLogs"),EthQuery.prototype.getWork=generateFnFor("eth_getWork"),EthQuery.prototype.submitWork=generateFnFor("eth_submitWork"),EthQuery.prototype.submitHashrate=generateFnFor("eth_submitHashrate"),EthQuery.prototype.sendAsync=function(opts,cb){this.currentProvider.sendAsync(createPayload(opts),(function(err,response){if(!err&&response.error&&(err=new Error("EthQuery - RPC Error - "+response.error.message)),err)return cb(err);cb(null,response.result)}))};

/***/ }),

/***/ 420394:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.EthereumProviderError=exports.EthereumRpcError=void 0;const fast_safe_stringify_1=__webpack_require__(90039);class EthereumRpcError extends Error{constructor(code,message,data){if(!Number.isInteger(code))throw new Error('"code" must be an integer.');if(!message||"string"!=typeof message)throw new Error('"message" must be a nonempty string.');super(message),this.code=code,void 0!==data&&(this.data=data)}serialize(){const serialized={code:this.code,message:this.message};return void 0!==this.data&&(serialized.data=this.data),this.stack&&(serialized.stack=this.stack),serialized}toString(){return fast_safe_stringify_1.default(this.serialize(),stringifyReplacer,2)}}exports.EthereumRpcError=EthereumRpcError;class EthereumProviderError extends EthereumRpcError{constructor(code,message,data){if(!isValidEthProviderCode(code))throw new Error('"code" must be an integer such that: 1000 <= code <= 4999');super(code,message,data)}}function isValidEthProviderCode(code){return Number.isInteger(code)&&code>=1e3&&code<=4999}function stringifyReplacer(_,value){if("[Circular]"!==value)return value}exports.EthereumProviderError=EthereumProviderError;

/***/ }),

/***/ 739643:
/***/ ((__unused_webpack_module, exports) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.errorValues=exports.errorCodes=void 0,exports.errorCodes={rpc:{invalidInput:-32e3,resourceNotFound:-32001,resourceUnavailable:-32002,transactionRejected:-32003,methodNotSupported:-32004,limitExceeded:-32005,parse:-32700,invalidRequest:-32600,methodNotFound:-32601,invalidParams:-32602,internal:-32603},provider:{userRejectedRequest:4001,unauthorized:4100,unsupportedMethod:4200,disconnected:4900,chainDisconnected:4901}},exports.errorValues={"-32700":{standard:"JSON RPC 2.0",message:"Invalid JSON was received by the server. An error occurred on the server while parsing the JSON text."},"-32600":{standard:"JSON RPC 2.0",message:"The JSON sent is not a valid Request object."},"-32601":{standard:"JSON RPC 2.0",message:"The method does not exist / is not available."},"-32602":{standard:"JSON RPC 2.0",message:"Invalid method parameter(s)."},"-32603":{standard:"JSON RPC 2.0",message:"Internal JSON-RPC error."},"-32000":{standard:"EIP-1474",message:"Invalid input."},"-32001":{standard:"EIP-1474",message:"Resource not found."},"-32002":{standard:"EIP-1474",message:"Resource unavailable."},"-32003":{standard:"EIP-1474",message:"Transaction rejected."},"-32004":{standard:"EIP-1474",message:"Method not supported."},"-32005":{standard:"EIP-1474",message:"Request limit exceeded."},4001:{standard:"EIP-1193",message:"User rejected the request."},4100:{standard:"EIP-1193",message:"The requested account and/or method has not been authorized by the user."},4200:{standard:"EIP-1193",message:"The requested method is not supported by this Ethereum provider."},4900:{standard:"EIP-1193",message:"The provider is disconnected from all chains."},4901:{standard:"EIP-1193",message:"The provider is disconnected from the specified chain."}};

/***/ }),

/***/ 312836:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.ethErrors=void 0;const classes_1=__webpack_require__(420394),utils_1=__webpack_require__(86604),error_constants_1=__webpack_require__(739643);function getEthJsonRpcError(code,arg){const[message,data]=parseOpts(arg);return new classes_1.EthereumRpcError(code,message||utils_1.getMessageFromCode(code),data)}function getEthProviderError(code,arg){const[message,data]=parseOpts(arg);return new classes_1.EthereumProviderError(code,message||utils_1.getMessageFromCode(code),data)}function parseOpts(arg){if(arg){if("string"==typeof arg)return[arg];if("object"==typeof arg&&!Array.isArray(arg)){const{message:message,data:data}=arg;if(message&&"string"!=typeof message)throw new Error("Must specify string message.");return[message||void 0,data]}}return[]}exports.ethErrors={rpc:{parse:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.parse,arg),invalidRequest:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.invalidRequest,arg),invalidParams:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.invalidParams,arg),methodNotFound:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.methodNotFound,arg),internal:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.internal,arg),server:opts=>{if(!opts||"object"!=typeof opts||Array.isArray(opts))throw new Error("Ethereum RPC Server errors must provide single object argument.");const{code:code}=opts;if(!Number.isInteger(code)||code>-32005||code<-32099)throw new Error('"code" must be an integer such that: -32099 <= code <= -32005');return getEthJsonRpcError(code,opts)},invalidInput:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.invalidInput,arg),resourceNotFound:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.resourceNotFound,arg),resourceUnavailable:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.resourceUnavailable,arg),transactionRejected:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.transactionRejected,arg),methodNotSupported:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.methodNotSupported,arg),limitExceeded:arg=>getEthJsonRpcError(error_constants_1.errorCodes.rpc.limitExceeded,arg)},provider:{userRejectedRequest:arg=>getEthProviderError(error_constants_1.errorCodes.provider.userRejectedRequest,arg),unauthorized:arg=>getEthProviderError(error_constants_1.errorCodes.provider.unauthorized,arg),unsupportedMethod:arg=>getEthProviderError(error_constants_1.errorCodes.provider.unsupportedMethod,arg),disconnected:arg=>getEthProviderError(error_constants_1.errorCodes.provider.disconnected,arg),chainDisconnected:arg=>getEthProviderError(error_constants_1.errorCodes.provider.chainDisconnected,arg),custom:opts=>{if(!opts||"object"!=typeof opts||Array.isArray(opts))throw new Error("Ethereum Provider custom errors must provide single object argument.");const{code:code,message:message,data:data}=opts;if(!message||"string"!=typeof message)throw new Error('"message" must be a nonempty string');return new classes_1.EthereumProviderError(code,message,data)}}};

/***/ }),

/***/ 326336:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.getMessageFromCode=exports.serializeError=exports.EthereumProviderError=exports.EthereumRpcError=exports.ethErrors=exports.errorCodes=void 0;const classes_1=__webpack_require__(420394);Object.defineProperty(exports, "EthereumRpcError", ({enumerable:!0,get:function(){return classes_1.EthereumRpcError}})),Object.defineProperty(exports, "EthereumProviderError", ({enumerable:!0,get:function(){return classes_1.EthereumProviderError}}));const utils_1=__webpack_require__(86604);Object.defineProperty(exports, "serializeError", ({enumerable:!0,get:function(){return utils_1.serializeError}})),Object.defineProperty(exports, "getMessageFromCode", ({enumerable:!0,get:function(){return utils_1.getMessageFromCode}}));const errors_1=__webpack_require__(312836);Object.defineProperty(exports, "ethErrors", ({enumerable:!0,get:function(){return errors_1.ethErrors}}));const error_constants_1=__webpack_require__(739643);Object.defineProperty(exports, "errorCodes", ({enumerable:!0,get:function(){return error_constants_1.errorCodes}}));

/***/ }),

/***/ 86604:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
Object.defineProperty(exports, "__esModule", ({value:!0})),exports.serializeError=exports.isValidCode=exports.getMessageFromCode=exports.JSON_RPC_SERVER_ERROR_MESSAGE=void 0;const error_constants_1=__webpack_require__(739643),classes_1=__webpack_require__(420394),FALLBACK_ERROR_CODE=error_constants_1.errorCodes.rpc.internal,FALLBACK_MESSAGE="Unspecified error message. This is a bug, please report it.",FALLBACK_ERROR={code:FALLBACK_ERROR_CODE,message:getMessageFromCode(FALLBACK_ERROR_CODE)};function getMessageFromCode(code,fallbackMessage=FALLBACK_MESSAGE){if(Number.isInteger(code)){const codeString=code.toString();if(hasKey(error_constants_1.errorValues,codeString))return error_constants_1.errorValues[codeString].message;if(isJsonRpcServerError(code))return exports.JSON_RPC_SERVER_ERROR_MESSAGE}return fallbackMessage}function isValidCode(code){if(!Number.isInteger(code))return!1;const codeString=code.toString();return!!error_constants_1.errorValues[codeString]||!!isJsonRpcServerError(code)}function serializeError(error,{fallbackError:fallbackError=FALLBACK_ERROR,shouldIncludeStack:shouldIncludeStack=!1}={}){var _a,_b;if(!fallbackError||!Number.isInteger(fallbackError.code)||"string"!=typeof fallbackError.message)throw new Error("Must provide fallback error with integer number code and string message.");if(error instanceof classes_1.EthereumRpcError)return error.serialize();const serialized={};if(error&&"object"==typeof error&&!Array.isArray(error)&&hasKey(error,"code")&&isValidCode(error.code)){const _error=error;serialized.code=_error.code,_error.message&&"string"==typeof _error.message?(serialized.message=_error.message,hasKey(_error,"data")&&(serialized.data=_error.data)):(serialized.message=getMessageFromCode(serialized.code),serialized.data={originalError:assignOriginalError(error)})}else{serialized.code=fallbackError.code;const message=null===(_a=error)||void 0===_a?void 0:_a.message;serialized.message=message&&"string"==typeof message?message:fallbackError.message,serialized.data={originalError:assignOriginalError(error)}}const stack=null===(_b=error)||void 0===_b?void 0:_b.stack;return shouldIncludeStack&&error&&stack&&"string"==typeof stack&&(serialized.stack=stack),serialized}function isJsonRpcServerError(code){return code>=-32099&&code<=-32e3}function assignOriginalError(error){return error&&"object"==typeof error&&!Array.isArray(error)?Object.assign({},error):error}function hasKey(obj,key){return Object.prototype.hasOwnProperty.call(obj,key)}exports.JSON_RPC_SERVER_ERROR_MESSAGE="Unspecified server error.",exports.getMessageFromCode=getMessageFromCode,exports.isValidCode=isValidCode,exports.serializeError=serializeError;

/***/ }),

/***/ 90039:
/***/ ((module) => {

module.exports=stringify,stringify.default=stringify,stringify.stable=deterministicStringify,stringify.stableStringify=deterministicStringify;var LIMIT_REPLACE_NODE="[...]",CIRCULAR_REPLACE_NODE="[Circular]",arr=[],replacerStack=[];function defaultOptions(){return{depthLimit:Number.MAX_SAFE_INTEGER,edgesLimit:Number.MAX_SAFE_INTEGER}}function stringify(obj,replacer,spacer,options){var res;void 0===options&&(options=defaultOptions()),decirc(obj,"",0,[],void 0,0,options);try{res=0===replacerStack.length?JSON.stringify(obj,replacer,spacer):JSON.stringify(obj,replaceGetterValues(replacer),spacer)}catch(_){return JSON.stringify("[unable to serialize, circular reference is too complex to analyze]")}finally{for(;0!==arr.length;){var part=arr.pop();4===part.length?Object.defineProperty(part[0],part[1],part[3]):part[0][part[1]]=part[2]}}return res}function setReplace(replace,val,k,parent){var propertyDescriptor=Object.getOwnPropertyDescriptor(parent,k);void 0!==propertyDescriptor.get?propertyDescriptor.configurable?(Object.defineProperty(parent,k,{value:replace}),arr.push([parent,k,val,propertyDescriptor])):replacerStack.push([val,k,replace]):(parent[k]=replace,arr.push([parent,k,val]))}function decirc(val,k,edgeIndex,stack,parent,depth,options){var i;if(depth+=1,"object"==typeof val&&null!==val){for(i=0;i<stack.length;i++)if(stack[i]===val)return void setReplace(CIRCULAR_REPLACE_NODE,val,k,parent);if(void 0!==options.depthLimit&&depth>options.depthLimit)return void setReplace(LIMIT_REPLACE_NODE,val,k,parent);if(void 0!==options.edgesLimit&&edgeIndex+1>options.edgesLimit)return void setReplace(LIMIT_REPLACE_NODE,val,k,parent);if(stack.push(val),Array.isArray(val))for(i=0;i<val.length;i++)decirc(val[i],i,i,stack,val,depth,options);else{var keys=Object.keys(val);for(i=0;i<keys.length;i++){var key=keys[i];decirc(val[key],key,i,stack,val,depth,options)}}stack.pop()}}function compareFunction(a,b){return a<b?-1:a>b?1:0}function deterministicStringify(obj,replacer,spacer,options){void 0===options&&(options=defaultOptions());var res,tmp=deterministicDecirc(obj,"",0,[],void 0,0,options)||obj;try{res=0===replacerStack.length?JSON.stringify(tmp,replacer,spacer):JSON.stringify(tmp,replaceGetterValues(replacer),spacer)}catch(_){return JSON.stringify("[unable to serialize, circular reference is too complex to analyze]")}finally{for(;0!==arr.length;){var part=arr.pop();4===part.length?Object.defineProperty(part[0],part[1],part[3]):part[0][part[1]]=part[2]}}return res}function deterministicDecirc(val,k,edgeIndex,stack,parent,depth,options){var i;if(depth+=1,"object"==typeof val&&null!==val){for(i=0;i<stack.length;i++)if(stack[i]===val)return void setReplace(CIRCULAR_REPLACE_NODE,val,k,parent);try{if("function"==typeof val.toJSON)return}catch(_){return}if(void 0!==options.depthLimit&&depth>options.depthLimit)return void setReplace(LIMIT_REPLACE_NODE,val,k,parent);if(void 0!==options.edgesLimit&&edgeIndex+1>options.edgesLimit)return void setReplace(LIMIT_REPLACE_NODE,val,k,parent);if(stack.push(val),Array.isArray(val))for(i=0;i<val.length;i++)deterministicDecirc(val[i],i,i,stack,val,depth,options);else{var tmp={},keys=Object.keys(val).sort(compareFunction);for(i=0;i<keys.length;i++){var key=keys[i];deterministicDecirc(val[key],key,i,stack,val,depth,options),tmp[key]=val[key]}if(void 0===parent)return tmp;arr.push([parent,k,val]),parent[k]=tmp}stack.pop()}}function replaceGetterValues(replacer){return replacer=void 0!==replacer?replacer:function(k,v){return v},function(key,val){if(replacerStack.length>0)for(var i=0;i<replacerStack.length;i++){var part=replacerStack[i];if(part[1]===key&&part[0]===val){val=part[2],replacerStack.splice(i,1);break}}return replacer.call(this,key,val)}}

/***/ }),

/***/ 28890:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var isCallable=__webpack_require__(978641),toStr=Object.prototype.toString,hasOwnProperty=Object.prototype.hasOwnProperty,forEachArray=function(array,iterator,receiver){for(var i=0,len=array.length;i<len;i++)hasOwnProperty.call(array,i)&&(null==receiver?iterator(array[i],i,array):iterator.call(receiver,array[i],i,array))},forEachString=function(string,iterator,receiver){for(var i=0,len=string.length;i<len;i++)null==receiver?iterator(string.charAt(i),i,string):iterator.call(receiver,string.charAt(i),i,string)},forEachObject=function(object,iterator,receiver){for(var k in object)hasOwnProperty.call(object,k)&&(null==receiver?iterator(object[k],k,object):iterator.call(receiver,object[k],k,object))};function isArray(x){return"[object Array]"===toStr.call(x)}module.exports=function(list,iterator,thisArg){if(!isCallable(iterator))throw new TypeError("iterator must be a function");var receiver;arguments.length>=3&&(receiver=thisArg),isArray(list)?forEachArray(list,iterator,receiver):"string"==typeof list?forEachString(list,iterator,receiver):forEachObject(list,iterator,receiver)};

/***/ }),

/***/ 53349:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var $defineProperty=__webpack_require__(978193),hasPropertyDescriptors=function(){return!!$defineProperty};hasPropertyDescriptors.hasArrayLengthDefineBug=function(){if(!$defineProperty)return null;try{return 1!==$defineProperty([],"length",{value:1}).length}catch(e){return!0}},module.exports=hasPropertyDescriptors;

/***/ }),

/***/ 510132:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var hasSymbols=__webpack_require__(660690);module.exports=function(){return hasSymbols()&&!!Symbol.toStringTag};

/***/ }),

/***/ 978641:
/***/ ((module) => {

"use strict";
var badArrayLike,isCallableMarker,fnToStr=Function.prototype.toString,reflectApply="object"==typeof Reflect&&null!==Reflect&&Reflect.apply;if("function"==typeof reflectApply&&"function"==typeof Object.defineProperty)try{badArrayLike=Object.defineProperty({},"length",{get:function(){throw isCallableMarker}}),isCallableMarker={},reflectApply((function(){throw 42}),null,badArrayLike)}catch(_){_!==isCallableMarker&&(reflectApply=null)}else reflectApply=null;var constructorRegex=/^\s*class\b/,isES6ClassFn=function(value){try{var fnStr=fnToStr.call(value);return constructorRegex.test(fnStr)}catch(e){return!1}},tryFunctionObject=function(value){try{return!isES6ClassFn(value)&&(fnToStr.call(value),!0)}catch(e){return!1}},toStr=Object.prototype.toString,objectClass="[object Object]",fnClass="[object Function]",genClass="[object GeneratorFunction]",ddaClass="[object HTMLAllCollection]",ddaClass2="[object HTML document.all class]",ddaClass3="[object HTMLCollection]",hasToStringTag="function"==typeof Symbol&&!!Symbol.toStringTag,isIE68=!(0 in[,]),isDDA=function(){return!1};if("object"==typeof document){var all=document.all;toStr.call(all)===toStr.call(document.all)&&(isDDA=function(value){if((isIE68||!value)&&(void 0===value||"object"==typeof value))try{var str=toStr.call(value);return(str===ddaClass||str===ddaClass2||str===ddaClass3||str===objectClass)&&null==value("")}catch(e){}return!1})}module.exports=reflectApply?function(value){if(isDDA(value))return!0;if(!value)return!1;if("function"!=typeof value&&"object"!=typeof value)return!1;try{reflectApply(value,null,badArrayLike)}catch(e){if(e!==isCallableMarker)return!1}return!isES6ClassFn(value)&&tryFunctionObject(value)}:function(value){if(isDDA(value))return!0;if(!value)return!1;if("function"!=typeof value&&"object"!=typeof value)return!1;if(hasToStringTag)return tryFunctionObject(value);if(isES6ClassFn(value))return!1;var strClass=toStr.call(value);return!(strClass!==fnClass&&strClass!==genClass&&!/^\[object HTML/.test(strClass))&&tryFunctionObject(value)};

/***/ }),

/***/ 776504:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var whichTypedArray=__webpack_require__(423547);module.exports=function(value){return!!whichTypedArray(value)};

/***/ }),

/***/ 488929:
/***/ ((module) => {

var toString={}.toString;module.exports=Array.isArray||function(arr){return"[object Array]"==toString.call(arr)};

/***/ }),

/***/ 136369:
/***/ ((module) => {

function IdIterator(opts){var max=(opts=opts||{}).max||Number.MAX_SAFE_INTEGER,idCounter=void 0!==opts.start?opts.start:Math.floor(Math.random()*max);return function(){return idCounter%=max,idCounter++}}module.exports=IdIterator;

/***/ }),

/***/ 202398:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

module.exports=__webpack_require__(887026)(__webpack_require__(417249));

/***/ }),

/***/ 887026:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const createKeccak=__webpack_require__(450241),createShake=__webpack_require__(190376);module.exports=function(KeccakState){const Keccak=createKeccak(KeccakState),Shake=createShake(KeccakState);return function(algorithm,options){switch("string"==typeof algorithm?algorithm.toLowerCase():algorithm){case"keccak224":return new Keccak(1152,448,null,224,options);case"keccak256":return new Keccak(1088,512,null,256,options);case"keccak384":return new Keccak(832,768,null,384,options);case"keccak512":return new Keccak(576,1024,null,512,options);case"sha3-224":return new Keccak(1152,448,6,224,options);case"sha3-256":return new Keccak(1088,512,6,256,options);case"sha3-384":return new Keccak(832,768,6,384,options);case"sha3-512":return new Keccak(576,1024,6,512,options);case"shake128":return new Shake(1344,256,31,options);case"shake256":return new Shake(1088,512,31,options);default:throw new Error("Invald algorithm: "+algorithm)}}};

/***/ }),

/***/ 450241:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const{Transform:Transform}=__webpack_require__(476388);module.exports=KeccakState=>class Keccak extends Transform{constructor(rate,capacity,delimitedSuffix,hashBitLength,options){super(options),this._rate=rate,this._capacity=capacity,this._delimitedSuffix=delimitedSuffix,this._hashBitLength=hashBitLength,this._options=options,this._state=new KeccakState,this._state.initialize(rate,capacity),this._finalized=!1}_transform(chunk,encoding,callback){let error=null;try{this.update(chunk,encoding)}catch(err){error=err}callback(error)}_flush(callback){let error=null;try{this.push(this.digest())}catch(err){error=err}callback(error)}update(data,encoding){if(!Buffer.isBuffer(data)&&"string"!=typeof data)throw new TypeError("Data must be a string or a buffer");if(this._finalized)throw new Error("Digest already called");return Buffer.isBuffer(data)||(data=Buffer.from(data,encoding)),this._state.absorb(data),this}digest(encoding){if(this._finalized)throw new Error("Digest already called");this._finalized=!0,this._delimitedSuffix&&this._state.absorbLastFewBits(this._delimitedSuffix);let digest=this._state.squeeze(this._hashBitLength/8);return void 0!==encoding&&(digest=digest.toString(encoding)),this._resetState(),digest}_resetState(){return this._state.initialize(this._rate,this._capacity),this}_clone(){const clone=new Keccak(this._rate,this._capacity,this._delimitedSuffix,this._hashBitLength,this._options);return this._state.copy(clone._state),clone._finalized=this._finalized,clone}};

/***/ }),

/***/ 190376:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const{Transform:Transform}=__webpack_require__(476388);module.exports=KeccakState=>class Shake extends Transform{constructor(rate,capacity,delimitedSuffix,options){super(options),this._rate=rate,this._capacity=capacity,this._delimitedSuffix=delimitedSuffix,this._options=options,this._state=new KeccakState,this._state.initialize(rate,capacity),this._finalized=!1}_transform(chunk,encoding,callback){let error=null;try{this.update(chunk,encoding)}catch(err){error=err}callback(error)}_flush(){}_read(size){this.push(this.squeeze(size))}update(data,encoding){if(!Buffer.isBuffer(data)&&"string"!=typeof data)throw new TypeError("Data must be a string or a buffer");if(this._finalized)throw new Error("Squeeze already called");return Buffer.isBuffer(data)||(data=Buffer.from(data,encoding)),this._state.absorb(data),this}squeeze(dataByteLength,encoding){this._finalized||(this._finalized=!0,this._state.absorbLastFewBits(this._delimitedSuffix));let data=this._state.squeeze(dataByteLength);return void 0!==encoding&&(data=data.toString(encoding)),data}_resetState(){return this._state.initialize(this._rate,this._capacity),this}_clone(){const clone=new Shake(this._rate,this._capacity,this._delimitedSuffix,this._options);return this._state.copy(clone._state),clone._finalized=this._finalized,clone}};

/***/ }),

/***/ 729686:
/***/ ((__unused_webpack_module, exports) => {

const P1600_ROUND_CONSTANTS=[1,0,32898,0,32906,2147483648,2147516416,2147483648,32907,0,2147483649,0,2147516545,2147483648,32777,2147483648,138,0,136,0,2147516425,0,2147483658,0,2147516555,0,139,2147483648,32905,2147483648,32771,2147483648,32770,2147483648,128,2147483648,32778,0,2147483658,2147483648,2147516545,2147483648,32896,2147483648,2147483649,0,2147516424,2147483648];exports.p1600=function(s){for(let round=0;round<24;++round){const lo0=s[0]^s[10]^s[20]^s[30]^s[40],hi0=s[1]^s[11]^s[21]^s[31]^s[41],lo1=s[2]^s[12]^s[22]^s[32]^s[42],hi1=s[3]^s[13]^s[23]^s[33]^s[43],lo2=s[4]^s[14]^s[24]^s[34]^s[44],hi2=s[5]^s[15]^s[25]^s[35]^s[45],lo3=s[6]^s[16]^s[26]^s[36]^s[46],hi3=s[7]^s[17]^s[27]^s[37]^s[47],lo4=s[8]^s[18]^s[28]^s[38]^s[48],hi4=s[9]^s[19]^s[29]^s[39]^s[49];let lo=lo4^(lo1<<1|hi1>>>31),hi=hi4^(hi1<<1|lo1>>>31);const t1slo0=s[0]^lo,t1shi0=s[1]^hi,t1slo5=s[10]^lo,t1shi5=s[11]^hi,t1slo10=s[20]^lo,t1shi10=s[21]^hi,t1slo15=s[30]^lo,t1shi15=s[31]^hi,t1slo20=s[40]^lo,t1shi20=s[41]^hi;lo=lo0^(lo2<<1|hi2>>>31),hi=hi0^(hi2<<1|lo2>>>31);const t1slo1=s[2]^lo,t1shi1=s[3]^hi,t1slo6=s[12]^lo,t1shi6=s[13]^hi,t1slo11=s[22]^lo,t1shi11=s[23]^hi,t1slo16=s[32]^lo,t1shi16=s[33]^hi,t1slo21=s[42]^lo,t1shi21=s[43]^hi;lo=lo1^(lo3<<1|hi3>>>31),hi=hi1^(hi3<<1|lo3>>>31);const t1slo2=s[4]^lo,t1shi2=s[5]^hi,t1slo7=s[14]^lo,t1shi7=s[15]^hi,t1slo12=s[24]^lo,t1shi12=s[25]^hi,t1slo17=s[34]^lo,t1shi17=s[35]^hi,t1slo22=s[44]^lo,t1shi22=s[45]^hi;lo=lo2^(lo4<<1|hi4>>>31),hi=hi2^(hi4<<1|lo4>>>31);const t1slo3=s[6]^lo,t1shi3=s[7]^hi,t1slo8=s[16]^lo,t1shi8=s[17]^hi,t1slo13=s[26]^lo,t1shi13=s[27]^hi,t1slo18=s[36]^lo,t1shi18=s[37]^hi,t1slo23=s[46]^lo,t1shi23=s[47]^hi;lo=lo3^(lo0<<1|hi0>>>31),hi=hi3^(hi0<<1|lo0>>>31);const t1slo4=s[8]^lo,t1shi4=s[9]^hi,t1slo9=s[18]^lo,t1shi9=s[19]^hi,t1slo14=s[28]^lo,t1shi14=s[29]^hi,t1slo19=s[38]^lo,t1shi19=s[39]^hi,t1slo24=s[48]^lo,t1shi24=s[49]^hi,t2slo0=t1slo0,t2shi0=t1shi0,t2slo16=t1shi5<<4|t1slo5>>>28,t2shi16=t1slo5<<4|t1shi5>>>28,t2slo7=t1slo10<<3|t1shi10>>>29,t2shi7=t1shi10<<3|t1slo10>>>29,t2slo23=t1shi15<<9|t1slo15>>>23,t2shi23=t1slo15<<9|t1shi15>>>23,t2slo14=t1slo20<<18|t1shi20>>>14,t2shi14=t1shi20<<18|t1slo20>>>14,t2slo10=t1slo1<<1|t1shi1>>>31,t2shi10=t1shi1<<1|t1slo1>>>31,t2slo1=t1shi6<<12|t1slo6>>>20,t2shi1=t1slo6<<12|t1shi6>>>20,t2slo17=t1slo11<<10|t1shi11>>>22,t2shi17=t1shi11<<10|t1slo11>>>22,t2slo8=t1shi16<<13|t1slo16>>>19,t2shi8=t1slo16<<13|t1shi16>>>19,t2slo24=t1slo21<<2|t1shi21>>>30,t2shi24=t1shi21<<2|t1slo21>>>30,t2slo20=t1shi2<<30|t1slo2>>>2,t2shi20=t1slo2<<30|t1shi2>>>2,t2slo11=t1slo7<<6|t1shi7>>>26,t2shi11=t1shi7<<6|t1slo7>>>26,t2slo2=t1shi12<<11|t1slo12>>>21,t2shi2=t1slo12<<11|t1shi12>>>21,t2slo18=t1slo17<<15|t1shi17>>>17,t2shi18=t1shi17<<15|t1slo17>>>17,t2slo9=t1shi22<<29|t1slo22>>>3,t2shi9=t1slo22<<29|t1shi22>>>3,t2slo5=t1slo3<<28|t1shi3>>>4,t2shi5=t1shi3<<28|t1slo3>>>4,t2slo21=t1shi8<<23|t1slo8>>>9,t2shi21=t1slo8<<23|t1shi8>>>9,t2slo12=t1slo13<<25|t1shi13>>>7,t2shi12=t1shi13<<25|t1slo13>>>7,t2slo3=t1slo18<<21|t1shi18>>>11,t2shi3=t1shi18<<21|t1slo18>>>11,t2slo19=t1shi23<<24|t1slo23>>>8,t2shi19=t1slo23<<24|t1shi23>>>8,t2slo15=t1slo4<<27|t1shi4>>>5,t2shi15=t1shi4<<27|t1slo4>>>5,t2slo6=t1slo9<<20|t1shi9>>>12,t2shi6=t1shi9<<20|t1slo9>>>12,t2slo22=t1shi14<<7|t1slo14>>>25,t2shi22=t1slo14<<7|t1shi14>>>25,t2slo13=t1slo19<<8|t1shi19>>>24,t2shi13=t1shi19<<8|t1slo19>>>24,t2slo4=t1slo24<<14|t1shi24>>>18,t2shi4=t1shi24<<14|t1slo24>>>18;s[0]=t2slo0^~t2slo1&t2slo2,s[1]=t2shi0^~t2shi1&t2shi2,s[10]=t2slo5^~t2slo6&t2slo7,s[11]=t2shi5^~t2shi6&t2shi7,s[20]=t2slo10^~t2slo11&t2slo12,s[21]=t2shi10^~t2shi11&t2shi12,s[30]=t2slo15^~t2slo16&t2slo17,s[31]=t2shi15^~t2shi16&t2shi17,s[40]=t2slo20^~t2slo21&t2slo22,s[41]=t2shi20^~t2shi21&t2shi22,s[2]=t2slo1^~t2slo2&t2slo3,s[3]=t2shi1^~t2shi2&t2shi3,s[12]=t2slo6^~t2slo7&t2slo8,s[13]=t2shi6^~t2shi7&t2shi8,s[22]=t2slo11^~t2slo12&t2slo13,s[23]=t2shi11^~t2shi12&t2shi13,s[32]=t2slo16^~t2slo17&t2slo18,s[33]=t2shi16^~t2shi17&t2shi18,s[42]=t2slo21^~t2slo22&t2slo23,s[43]=t2shi21^~t2shi22&t2shi23,s[4]=t2slo2^~t2slo3&t2slo4,s[5]=t2shi2^~t2shi3&t2shi4,s[14]=t2slo7^~t2slo8&t2slo9,s[15]=t2shi7^~t2shi8&t2shi9,s[24]=t2slo12^~t2slo13&t2slo14,s[25]=t2shi12^~t2shi13&t2shi14,s[34]=t2slo17^~t2slo18&t2slo19,s[35]=t2shi17^~t2shi18&t2shi19,s[44]=t2slo22^~t2slo23&t2slo24,s[45]=t2shi22^~t2shi23&t2shi24,s[6]=t2slo3^~t2slo4&t2slo0,s[7]=t2shi3^~t2shi4&t2shi0,s[16]=t2slo8^~t2slo9&t2slo5,s[17]=t2shi8^~t2shi9&t2shi5,s[26]=t2slo13^~t2slo14&t2slo10,s[27]=t2shi13^~t2shi14&t2shi10,s[36]=t2slo18^~t2slo19&t2slo15,s[37]=t2shi18^~t2shi19&t2shi15,s[46]=t2slo23^~t2slo24&t2slo20,s[47]=t2shi23^~t2shi24&t2shi20,s[8]=t2slo4^~t2slo0&t2slo1,s[9]=t2shi4^~t2shi0&t2shi1,s[18]=t2slo9^~t2slo5&t2slo6,s[19]=t2shi9^~t2shi5&t2shi6,s[28]=t2slo14^~t2slo10&t2slo11,s[29]=t2shi14^~t2shi10&t2shi11,s[38]=t2slo19^~t2slo15&t2slo16,s[39]=t2shi19^~t2shi15&t2shi16,s[48]=t2slo24^~t2slo20&t2slo21,s[49]=t2shi24^~t2shi20&t2shi21,s[0]^=P1600_ROUND_CONSTANTS[2*round],s[1]^=P1600_ROUND_CONSTANTS[2*round+1]}};

/***/ }),

/***/ 417249:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const keccakState=__webpack_require__(729686);function Keccak(){this.state=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],this.blockSize=null,this.count=0,this.squeezing=!1}Keccak.prototype.initialize=function(rate,capacity){for(let i=0;i<50;++i)this.state[i]=0;this.blockSize=rate/8,this.count=0,this.squeezing=!1},Keccak.prototype.absorb=function(data){for(let i=0;i<data.length;++i)this.state[~~(this.count/4)]^=data[i]<<this.count%4*8,this.count+=1,this.count===this.blockSize&&(keccakState.p1600(this.state),this.count=0)},Keccak.prototype.absorbLastFewBits=function(bits){this.state[~~(this.count/4)]^=bits<<this.count%4*8,0!=(128&bits)&&this.count===this.blockSize-1&&keccakState.p1600(this.state),this.state[~~((this.blockSize-1)/4)]^=128<<(this.blockSize-1)%4*8,keccakState.p1600(this.state),this.count=0,this.squeezing=!0},Keccak.prototype.squeeze=function(length){this.squeezing||this.absorbLastFewBits(1);const output=Buffer.alloc(length);for(let i=0;i<length;++i)output[i]=this.state[~~(this.count/4)]>>>this.count%4*8&255,this.count+=1,this.count===this.blockSize&&(keccakState.p1600(this.state),this.count=0);return output},Keccak.prototype.copy=function(dest){for(let i=0;i<50;++i)dest.state[i]=this.state[i];dest.blockSize=this.blockSize,dest.count=this.count,dest.squeezing=this.squeezing},module.exports=Keccak;

/***/ }),

/***/ 92674:
/***/ ((module) => {

"use strict";
module.exports=["Float16Array","Float32Array","Float64Array","Int8Array","Int16Array","Int32Array","Uint8Array","Uint8ClampedArray","Uint16Array","Uint32Array","BigInt64Array","BigUint64Array"];

/***/ }),

/***/ 637499:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Component: () => (/* binding */ x),
/* harmony export */   Fragment: () => (/* binding */ k),
/* harmony export */   cloneElement: () => (/* binding */ J),
/* harmony export */   createContext: () => (/* binding */ K),
/* harmony export */   createElement: () => (/* binding */ _),
/* harmony export */   createRef: () => (/* binding */ b),
/* harmony export */   h: () => (/* binding */ _),
/* harmony export */   hydrate: () => (/* binding */ G),
/* harmony export */   isValidElement: () => (/* binding */ t),
/* harmony export */   options: () => (/* binding */ l),
/* harmony export */   render: () => (/* binding */ E),
/* harmony export */   toChildArray: () => (/* binding */ H)
/* harmony export */ });
var n,l,u,t,i,r,o,e,f,c,s,a,h,p={},v=[],y=/acit|ex(?:s|g|n|p|$)|rph|grid|ows|mnc|ntw|ine[ch]|zoo|^ord|itera/i,w=Array.isArray;function d(n,l){for(var u in l)n[u]=l[u];return n}function g(n){n&&n.parentNode&&n.parentNode.removeChild(n)}function _(l,u,t){var i,r,o,e={};for(o in u)"key"==o?i=u[o]:"ref"==o?r=u[o]:e[o]=u[o];if(arguments.length>2&&(e.children=arguments.length>3?n.call(arguments,2):t),"function"==typeof l&&null!=l.defaultProps)for(o in l.defaultProps)void 0===e[o]&&(e[o]=l.defaultProps[o]);return m(l,e,i,r,null)}function m(n,t,i,r,o){var e={type:n,props:t,key:i,ref:r,__k:null,__:null,__b:0,__e:null,__c:null,constructor:void 0,__v:null==o?++u:o,__i:-1,__u:0};return null==o&&null!=l.vnode&&l.vnode(e),e}function b(){return{current:null}}function k(n){return n.children}function x(n,l){this.props=n,this.context=l}function S(n,l){if(null==l)return n.__?S(n.__,n.__i+1):null;for(var u;l<n.__k.length;l++)if(null!=(u=n.__k[l])&&null!=u.__e)return u.__e;return"function"==typeof n.type?S(n):null}function C(n){var l,u;if(null!=(n=n.__)&&null!=n.__c){for(n.__e=n.__c.base=null,l=0;l<n.__k.length;l++)if(null!=(u=n.__k[l])&&null!=u.__e){n.__e=n.__c.base=u.__e;break}return C(n)}}function M(n){(!n.__d&&(n.__d=!0)&&i.push(n)&&!$.__r++||r!=l.debounceRendering)&&((r=l.debounceRendering)||o)($)}function $(){for(var n,u,t,r,o,f,c,s=1;i.length;)i.length>s&&i.sort(e),n=i.shift(),s=i.length,n.__d&&(t=void 0,o=(r=(u=n).__v).__e,f=[],c=[],u.__P&&((t=d({},r)).__v=r.__v+1,l.vnode&&l.vnode(t),O(u.__P,t,r,u.__n,u.__P.namespaceURI,32&r.__u?[o]:null,f,null==o?S(r):o,!!(32&r.__u),c),t.__v=r.__v,t.__.__k[t.__i]=t,z(f,t,c),t.__e!=o&&C(t)));$.__r=0}function I(n,l,u,t,i,r,o,e,f,c,s){var a,h,y,w,d,g,_=t&&t.__k||v,m=l.length;for(f=P(u,l,_,f,m),a=0;a<m;a++)null!=(y=u.__k[a])&&(h=-1==y.__i?p:_[y.__i]||p,y.__i=a,g=O(n,y,h,i,r,o,e,f,c,s),w=y.__e,y.ref&&h.ref!=y.ref&&(h.ref&&q(h.ref,null,y),s.push(y.ref,y.__c||w,y)),null==d&&null!=w&&(d=w),4&y.__u||h.__k===y.__k?f=A(y,f,n):"function"==typeof y.type&&void 0!==g?f=g:w&&(f=w.nextSibling),y.__u&=-7);return u.__e=d,f}function P(n,l,u,t,i){var r,o,e,f,c,s=u.length,a=s,h=0;for(n.__k=new Array(i),r=0;r<i;r++)null!=(o=l[r])&&"boolean"!=typeof o&&"function"!=typeof o?(f=r+h,(o=n.__k[r]="string"==typeof o||"number"==typeof o||"bigint"==typeof o||o.constructor==String?m(null,o,null,null,null):w(o)?m(k,{children:o},null,null,null):null==o.constructor&&o.__b>0?m(o.type,o.props,o.key,o.ref?o.ref:null,o.__v):o).__=n,o.__b=n.__b+1,e=null,-1!=(c=o.__i=L(o,u,f,a))&&(a--,(e=u[c])&&(e.__u|=2)),null==e||null==e.__v?(-1==c&&(i>s?h--:i<s&&h++),"function"!=typeof o.type&&(o.__u|=4)):c!=f&&(c==f-1?h--:c==f+1?h++:(c>f?h--:h++,o.__u|=4))):n.__k[r]=null;if(a)for(r=0;r<s;r++)null!=(e=u[r])&&0==(2&e.__u)&&(e.__e==t&&(t=S(e)),B(e,e));return t}function A(n,l,u){var t,i;if("function"==typeof n.type){for(t=n.__k,i=0;t&&i<t.length;i++)t[i]&&(t[i].__=n,l=A(t[i],l,u));return l}n.__e!=l&&(l&&n.type&&!u.contains(l)&&(l=S(n)),u.insertBefore(n.__e,l||null),l=n.__e);do{l=l&&l.nextSibling}while(null!=l&&8==l.nodeType);return l}function H(n,l){return l=l||[],null==n||"boolean"==typeof n||(w(n)?n.some((function(n){H(n,l)})):l.push(n)),l}function L(n,l,u,t){var i,r,o=n.key,e=n.type,f=l[u];if(null===f&&null==n.key||f&&o==f.key&&e==f.type&&0==(2&f.__u))return u;if(t>(null!=f&&0==(2&f.__u)?1:0))for(i=u-1,r=u+1;i>=0||r<l.length;){if(i>=0){if((f=l[i])&&0==(2&f.__u)&&o==f.key&&e==f.type)return i;i--}if(r<l.length){if((f=l[r])&&0==(2&f.__u)&&o==f.key&&e==f.type)return r;r++}}return-1}function T(n,l,u){"-"==l[0]?n.setProperty(l,null==u?"":u):n[l]=null==u?"":"number"!=typeof u||y.test(l)?u:u+"px"}function j(n,l,u,t,i){var r,o;n:if("style"==l)if("string"==typeof u)n.style.cssText=u;else{if("string"==typeof t&&(n.style.cssText=t=""),t)for(l in t)u&&l in u||T(n.style,l,"");if(u)for(l in u)t&&u[l]==t[l]||T(n.style,l,u[l])}else if("o"==l[0]&&"n"==l[1])r=l!=(l=l.replace(f,"$1")),o=l.toLowerCase(),l=o in n||"onFocusOut"==l||"onFocusIn"==l?o.slice(2):l.slice(2),n.l||(n.l={}),n.l[l+r]=u,u?t?u.u=t.u:(u.u=c,n.addEventListener(l,r?a:s,r)):n.removeEventListener(l,r?a:s,r);else{if("http://www.w3.org/2000/svg"==i)l=l.replace(/xlink(H|:h)/,"h").replace(/sName$/,"s");else if("width"!=l&&"height"!=l&&"href"!=l&&"list"!=l&&"form"!=l&&"tabIndex"!=l&&"download"!=l&&"rowSpan"!=l&&"colSpan"!=l&&"role"!=l&&"popover"!=l&&l in n)try{n[l]=null==u?"":u;break n}catch(n){}"function"==typeof u||(null==u||!1===u&&"-"!=l[4]?n.removeAttribute(l):n.setAttribute(l,"popover"==l&&1==u?"":u))}}function F(n){return function(u){if(this.l){var t=this.l[u.type+n];if(null==u.t)u.t=c++;else if(u.t<t.u)return;return t(l.event?l.event(u):u)}}}function O(n,u,t,i,r,o,e,f,c,s){var a,h,p,v,y,_,m,b,S,C,M,$,P,A,H,L,T,j=u.type;if(null!=u.constructor)return null;128&t.__u&&(c=!!(32&t.__u),o=[f=u.__e=t.__e]),(a=l.__b)&&a(u);n:if("function"==typeof j)try{if(b=u.props,S="prototype"in j&&j.prototype.render,C=(a=j.contextType)&&i[a.__c],M=a?C?C.props.value:a.__:i,t.__c?m=(h=u.__c=t.__c).__=h.__E:(S?u.__c=h=new j(b,M):(u.__c=h=new x(b,M),h.constructor=j,h.render=D),C&&C.sub(h),h.props=b,h.state||(h.state={}),h.context=M,h.__n=i,p=h.__d=!0,h.__h=[],h._sb=[]),S&&null==h.__s&&(h.__s=h.state),S&&null!=j.getDerivedStateFromProps&&(h.__s==h.state&&(h.__s=d({},h.__s)),d(h.__s,j.getDerivedStateFromProps(b,h.__s))),v=h.props,y=h.state,h.__v=u,p)S&&null==j.getDerivedStateFromProps&&null!=h.componentWillMount&&h.componentWillMount(),S&&null!=h.componentDidMount&&h.__h.push(h.componentDidMount);else{if(S&&null==j.getDerivedStateFromProps&&b!==v&&null!=h.componentWillReceiveProps&&h.componentWillReceiveProps(b,M),!h.__e&&null!=h.shouldComponentUpdate&&!1===h.shouldComponentUpdate(b,h.__s,M)||u.__v==t.__v){for(u.__v!=t.__v&&(h.props=b,h.state=h.__s,h.__d=!1),u.__e=t.__e,u.__k=t.__k,u.__k.some((function(n){n&&(n.__=u)})),$=0;$<h._sb.length;$++)h.__h.push(h._sb[$]);h._sb=[],h.__h.length&&e.push(h);break n}null!=h.componentWillUpdate&&h.componentWillUpdate(b,h.__s,M),S&&null!=h.componentDidUpdate&&h.__h.push((function(){h.componentDidUpdate(v,y,_)}))}if(h.context=M,h.props=b,h.__P=n,h.__e=!1,P=l.__r,A=0,S){for(h.state=h.__s,h.__d=!1,P&&P(u),a=h.render(h.props,h.state,h.context),H=0;H<h._sb.length;H++)h.__h.push(h._sb[H]);h._sb=[]}else do{h.__d=!1,P&&P(u),a=h.render(h.props,h.state,h.context),h.state=h.__s}while(h.__d&&++A<25);h.state=h.__s,null!=h.getChildContext&&(i=d(d({},i),h.getChildContext())),S&&!p&&null!=h.getSnapshotBeforeUpdate&&(_=h.getSnapshotBeforeUpdate(v,y)),L=a,null!=a&&a.type===k&&null==a.key&&(L=N(a.props.children)),f=I(n,w(L)?L:[L],u,t,i,r,o,e,f,c,s),h.base=u.__e,u.__u&=-161,h.__h.length&&e.push(h),m&&(h.__E=h.__=null)}catch(n){if(u.__v=null,c||null!=o)if(n.then){for(u.__u|=c?160:128;f&&8==f.nodeType&&f.nextSibling;)f=f.nextSibling;o[o.indexOf(f)]=null,u.__e=f}else for(T=o.length;T--;)g(o[T]);else u.__e=t.__e,u.__k=t.__k;l.__e(n,u,t)}else null==o&&u.__v==t.__v?(u.__k=t.__k,u.__e=t.__e):f=u.__e=V(t.__e,u,t,i,r,o,e,c,s);return(a=l.diffed)&&a(u),128&u.__u?void 0:f}function z(n,u,t){for(var i=0;i<t.length;i++)q(t[i],t[++i],t[++i]);l.__c&&l.__c(u,n),n.some((function(u){try{n=u.__h,u.__h=[],n.some((function(n){n.call(u)}))}catch(n){l.__e(n,u.__v)}}))}function N(n){return"object"!=typeof n||null==n||n.__b&&n.__b>0?n:w(n)?n.map(N):d({},n)}function V(u,t,i,r,o,e,f,c,s){var a,h,v,y,d,_,m,b=i.props,k=t.props,x=t.type;if("svg"==x?o="http://www.w3.org/2000/svg":"math"==x?o="http://www.w3.org/1998/Math/MathML":o||(o="http://www.w3.org/1999/xhtml"),null!=e)for(a=0;a<e.length;a++)if((d=e[a])&&"setAttribute"in d==!!x&&(x?d.localName==x:3==d.nodeType)){u=d,e[a]=null;break}if(null==u){if(null==x)return document.createTextNode(k);u=document.createElementNS(o,x,k.is&&k),c&&(l.__m&&l.__m(t,e),c=!1),e=null}if(null==x)b===k||c&&u.data==k||(u.data=k);else{if(e=e&&n.call(u.childNodes),b=i.props||p,!c&&null!=e)for(b={},a=0;a<u.attributes.length;a++)b[(d=u.attributes[a]).name]=d.value;for(a in b)if(d=b[a],"children"==a);else if("dangerouslySetInnerHTML"==a)v=d;else if(!(a in k)){if("value"==a&&"defaultValue"in k||"checked"==a&&"defaultChecked"in k)continue;j(u,a,null,d,o)}for(a in k)d=k[a],"children"==a?y=d:"dangerouslySetInnerHTML"==a?h=d:"value"==a?_=d:"checked"==a?m=d:c&&"function"!=typeof d||b[a]===d||j(u,a,d,b[a],o);if(h)c||v&&(h.__html==v.__html||h.__html==u.innerHTML)||(u.innerHTML=h.__html),t.__k=[];else if(v&&(u.innerHTML=""),I("template"==t.type?u.content:u,w(y)?y:[y],t,i,r,"foreignObject"==x?"http://www.w3.org/1999/xhtml":o,e,f,e?e[0]:i.__k&&S(i,0),c,s),null!=e)for(a=e.length;a--;)g(e[a]);c||(a="value","progress"==x&&null==_?u.removeAttribute("value"):null!=_&&(_!==u[a]||"progress"==x&&!_||"option"==x&&_!=b[a])&&j(u,a,_,b[a],o),a="checked",null!=m&&m!=u[a]&&j(u,a,m,b[a],o))}return u}function q(n,u,t){try{if("function"==typeof n){var i="function"==typeof n.__u;i&&n.__u(),i&&null==u||(n.__u=n(u))}else n.current=u}catch(n){l.__e(n,t)}}function B(n,u,t){var i,r;if(l.unmount&&l.unmount(n),(i=n.ref)&&(i.current&&i.current!=n.__e||q(i,null,u)),null!=(i=n.__c)){if(i.componentWillUnmount)try{i.componentWillUnmount()}catch(n){l.__e(n,u)}i.base=i.__P=null}if(i=n.__k)for(r=0;r<i.length;r++)i[r]&&B(i[r],u,t||"function"!=typeof n.type);t||g(n.__e),n.__c=n.__=n.__e=void 0}function D(n,l,u){return this.constructor(n,u)}function E(u,t,i){var r,o,e,f;t==document&&(t=document.documentElement),l.__&&l.__(u,t),o=(r="function"==typeof i)?null:i&&i.__k||t.__k,e=[],f=[],O(t,u=(!r&&i||t).__k=_(k,null,[u]),o||p,p,t.namespaceURI,!r&&i?[i]:o?null:t.firstChild?n.call(t.childNodes):null,e,!r&&i?i:o?o.__e:t.firstChild,r,f),z(e,u,f)}function G(n,l){E(n,l,G)}function J(l,u,t){var i,r,o,e,f=d({},l.props);for(o in l.type&&l.type.defaultProps&&(e=l.type.defaultProps),u)"key"==o?i=u[o]:"ref"==o?r=u[o]:f[o]=void 0===u[o]&&null!=e?e[o]:u[o];return arguments.length>2&&(f.children=arguments.length>3?n.call(arguments,2):t),m(l.type,f,i||l.key,r||l.ref,null)}function K(n){function l(n){var u,t;return this.getChildContext||(u=new Set,(t={})[l.__c]=this,this.getChildContext=function(){return t},this.componentWillUnmount=function(){u=null},this.shouldComponentUpdate=function(n){this.props.value!=n.value&&u.forEach((function(n){n.__e=!0,M(n)}))},this.sub=function(n){u.add(n);var l=n.componentWillUnmount;n.componentWillUnmount=function(){u&&u.delete(n),l&&l.call(n)}}),n.children}return l.__c="__cC"+h++,l.__=n,l.Provider=l.__l=(l.Consumer=function(n,l){return n.children(l)}).contextType=l,l}n=v.slice,l={__e:function(n,l,u,t){for(var i,r,o;l=l.__;)if((i=l.__c)&&!i.__)try{if((r=i.constructor)&&null!=r.getDerivedStateFromError&&(i.setState(r.getDerivedStateFromError(n)),o=i.__d),null!=i.componentDidCatch&&(i.componentDidCatch(n,t||{}),o=i.__d),o)return i.__E=i}catch(l){n=l}throw n}},u=0,t=function(n){return null!=n&&null==n.constructor},x.prototype.setState=function(n,l){var u;u=null!=this.__s&&this.__s!=this.state?this.__s:this.__s=d({},this.state),"function"==typeof n&&(n=n(d({},u),this.props)),n&&d(u,n),null!=n&&this.__v&&(l&&this._sb.push(l),M(this))},x.prototype.forceUpdate=function(n){this.__v&&(this.__e=!0,n&&this.__h.push(n),M(this))},x.prototype.render=k,i=[],o="function"==typeof Promise?Promise.prototype.then.bind(Promise.resolve()):setTimeout,e=function(n,l){return n.__v.__b-l.__v.__b},$.__r=0,f=/(PointerCapture)$|Capture$/i,c=0,s=F(!1),a=F(!0),h=0;

/***/ }),

/***/ 502542:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   useCallback: () => (/* binding */ q),
/* harmony export */   useContext: () => (/* binding */ x),
/* harmony export */   useDebugValue: () => (/* binding */ P),
/* harmony export */   useEffect: () => (/* binding */ y),
/* harmony export */   useErrorBoundary: () => (/* binding */ b),
/* harmony export */   useId: () => (/* binding */ g),
/* harmony export */   useImperativeHandle: () => (/* binding */ F),
/* harmony export */   useLayoutEffect: () => (/* binding */ _),
/* harmony export */   useMemo: () => (/* binding */ T),
/* harmony export */   useReducer: () => (/* binding */ h),
/* harmony export */   useRef: () => (/* binding */ A),
/* harmony export */   useState: () => (/* binding */ d)
/* harmony export */ });
/* harmony import */ var preact__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(637499);
var t,r,u,i,o=0,f=[],c=preact__WEBPACK_IMPORTED_MODULE_0__.options,e=c.__b,a=c.__r,v=c.diffed,l=c.__c,m=c.unmount,s=c.__;function p(n,t){c.__h&&c.__h(r,n,o||t),o=0;var u=r.__H||(r.__H={__:[],__h:[]});return n>=u.__.length&&u.__.push({}),u.__[n]}function d(n){return o=1,h(D,n)}function h(n,u,i){var o=p(t++,2);if(o.t=n,!o.__c&&(o.__=[i?i(u):D(void 0,u),function(n){var t=o.__N?o.__N[0]:o.__[0],r=o.t(t,n);t!==r&&(o.__N=[r,o.__[1]],o.__c.setState({}))}],o.__c=r,!r.__f)){var f=function(n,t,r){if(!o.__c.__H)return!0;var u=o.__c.__H.__.filter((function(n){return!!n.__c}));if(u.every((function(n){return!n.__N})))return!c||c.call(this,n,t,r);var i=o.__c.props!==n;return u.forEach((function(n){if(n.__N){var t=n.__[0];n.__=n.__N,n.__N=void 0,t!==n.__[0]&&(i=!0)}})),c&&c.call(this,n,t,r)||i};r.__f=!0;var c=r.shouldComponentUpdate,e=r.componentWillUpdate;r.componentWillUpdate=function(n,t,r){if(this.__e){var u=c;c=void 0,f(n,t,r),c=u}e&&e.call(this,n,t,r)},r.shouldComponentUpdate=f}return o.__N||o.__}function y(n,u){var i=p(t++,3);!c.__s&&C(i.__H,u)&&(i.__=n,i.u=u,r.__H.__h.push(i))}function _(n,u){var i=p(t++,4);!c.__s&&C(i.__H,u)&&(i.__=n,i.u=u,r.__h.push(i))}function A(n){return o=5,T((function(){return{current:n}}),[])}function F(n,t,r){o=6,_((function(){if("function"==typeof n){var r=n(t());return function(){n(null),r&&"function"==typeof r&&r()}}if(n)return n.current=t(),function(){return n.current=null}}),null==r?r:r.concat(n))}function T(n,r){var u=p(t++,7);return C(u.__H,r)&&(u.__=n(),u.__H=r,u.__h=n),u.__}function q(n,t){return o=8,T((function(){return n}),t)}function x(n){var u=r.context[n.__c],i=p(t++,9);return i.c=n,u?(null==i.__&&(i.__=!0,u.sub(r)),u.props.value):n.__}function P(n,t){c.useDebugValue&&c.useDebugValue(t?t(n):n)}function b(n){var u=p(t++,10),i=d();return u.__=n,r.componentDidCatch||(r.componentDidCatch=function(n,t){u.__&&u.__(n,t),i[1](n)}),[i[0],function(){i[1](void 0)}]}function g(){var n=p(t++,11);if(!n.__){for(var u=r.__v;null!==u&&!u.__m&&null!==u.__;)u=u.__;var i=u.__m||(u.__m=[0,0]);n.__="P"+i[0]+"-"+i[1]++}return n.__}function j(){for(var n;n=f.shift();)if(n.__P&&n.__H)try{n.__H.__h.forEach(z),n.__H.__h.forEach(B),n.__H.__h=[]}catch(t){n.__H.__h=[],c.__e(t,n.__v)}}c.__b=function(n){r=null,e&&e(n)},c.__=function(n,t){n&&t.__k&&t.__k.__m&&(n.__m=t.__k.__m),s&&s(n,t)},c.__r=function(n){a&&a(n),t=0;var i=(r=n.__c).__H;i&&(u===r?(i.__h=[],r.__h=[],i.__.forEach((function(n){n.__N&&(n.__=n.__N),n.u=n.__N=void 0}))):(i.__h.forEach(z),i.__h.forEach(B),i.__h=[],t=0)),u=r},c.diffed=function(n){v&&v(n);var t=n.__c;t&&t.__H&&(t.__H.__h.length&&(1!==f.push(t)&&i===c.requestAnimationFrame||((i=c.requestAnimationFrame)||w)(j)),t.__H.__.forEach((function(n){n.u&&(n.__H=n.u),n.u=void 0}))),u=r=null},c.__c=function(n,t){t.some((function(n){try{n.__h.forEach(z),n.__h=n.__h.filter((function(n){return!n.__||B(n)}))}catch(r){t.some((function(n){n.__h&&(n.__h=[])})),t=[],c.__e(r,n.__v)}})),l&&l(n,t)},c.unmount=function(n){m&&m(n);var t,r=n.__c;r&&r.__H&&(r.__H.__.forEach((function(n){try{z(n)}catch(n){t=n}})),r.__H=void 0,t&&c.__e(t,r.__v))};var k="function"==typeof requestAnimationFrame;function w(n){var t,r=function(){clearTimeout(u),k&&cancelAnimationFrame(t),setTimeout(n)},u=setTimeout(r,35);k&&(t=requestAnimationFrame(r))}function z(n){var t=r,u=n.__c;"function"==typeof u&&(n.__c=void 0,u()),r=t}function B(n){var t=r;n.__c=n.__(),r=t}function C(n,t){return!n||n.length!==t.length||t.some((function(t,r){return t!==n[r]}))}function D(n,t){return"function"==typeof t?t(n):t}

/***/ }),

/***/ 857751:
/***/ ((module) => {

"use strict";
function _inheritsLoose(subClass,superClass){subClass.prototype=Object.create(superClass.prototype),subClass.prototype.constructor=subClass,subClass.__proto__=superClass}var codes={};function createErrorType(code,message,Base){Base||(Base=Error);var NodeError=function(_Base){function NodeError(arg1,arg2,arg3){return _Base.call(this,function(arg1,arg2,arg3){return"string"==typeof message?message:message(arg1,arg2,arg3)}(arg1,arg2,arg3))||this}return _inheritsLoose(NodeError,_Base),NodeError}(Base);NodeError.prototype.name=Base.name,NodeError.prototype.code=code,codes[code]=NodeError}function oneOf(expected,thing){if(Array.isArray(expected)){var len=expected.length;return expected=expected.map((function(i){return String(i)})),len>2?"one of ".concat(thing," ").concat(expected.slice(0,len-1).join(", "),", or ")+expected[len-1]:2===len?"one of ".concat(thing," ").concat(expected[0]," or ").concat(expected[1]):"of ".concat(thing," ").concat(expected[0])}return"of ".concat(thing," ").concat(String(expected))}function startsWith(str,search,pos){return str.substr(!pos||pos<0?0:+pos,search.length)===search}function endsWith(str,search,this_len){return(void 0===this_len||this_len>str.length)&&(this_len=str.length),str.substring(this_len-search.length,this_len)===search}function includes(str,search,start){return"number"!=typeof start&&(start=0),!(start+search.length>str.length)&&-1!==str.indexOf(search,start)}createErrorType("ERR_INVALID_OPT_VALUE",(function(name,value){return'The value "'+value+'" is invalid for option "'+name+'"'}),TypeError),createErrorType("ERR_INVALID_ARG_TYPE",(function(name,expected,actual){var determiner,msg;if("string"==typeof expected&&startsWith(expected,"not ")?(determiner="must not be",expected=expected.replace(/^not /,"")):determiner="must be",endsWith(name," argument"))msg="The ".concat(name," ").concat(determiner," ").concat(oneOf(expected,"type"));else{var type=includes(name,".")?"property":"argument";msg='The "'.concat(name,'" ').concat(type," ").concat(determiner," ").concat(oneOf(expected,"type"))}return msg+=". Received type ".concat(typeof actual)}),TypeError),createErrorType("ERR_STREAM_PUSH_AFTER_EOF","stream.push() after EOF"),createErrorType("ERR_METHOD_NOT_IMPLEMENTED",(function(name){return"The "+name+" method is not implemented"})),createErrorType("ERR_STREAM_PREMATURE_CLOSE","Premature close"),createErrorType("ERR_STREAM_DESTROYED",(function(name){return"Cannot call "+name+" after a stream was destroyed"})),createErrorType("ERR_MULTIPLE_CALLBACK","Callback called multiple times"),createErrorType("ERR_STREAM_CANNOT_PIPE","Cannot pipe, not readable"),createErrorType("ERR_STREAM_WRITE_AFTER_END","write after end"),createErrorType("ERR_STREAM_NULL_VALUES","May not write null values to stream",TypeError),createErrorType("ERR_UNKNOWN_ENCODING",(function(arg){return"Unknown encoding: "+arg}),TypeError),createErrorType("ERR_STREAM_UNSHIFT_AFTER_END_EVENT","stream.unshift() after end event"),module.exports.q=codes;

/***/ }),

/***/ 639842:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var objectKeys=Object.keys||function(obj){var keys=[];for(var key in obj)keys.push(key);return keys};module.exports=Duplex;var Readable=__webpack_require__(55776),Writable=__webpack_require__(368110);__webpack_require__(167978)(Duplex,Readable);for(var keys=objectKeys(Writable.prototype),v=0;v<keys.length;v++){var method=keys[v];Duplex.prototype[method]||(Duplex.prototype[method]=Writable.prototype[method])}function Duplex(options){if(!(this instanceof Duplex))return new Duplex(options);Readable.call(this,options),Writable.call(this,options),this.allowHalfOpen=!0,options&&(!1===options.readable&&(this.readable=!1),!1===options.writable&&(this.writable=!1),!1===options.allowHalfOpen&&(this.allowHalfOpen=!1,this.once("end",onend)))}function onend(){this._writableState.ended||process.nextTick(onEndNT,this)}function onEndNT(self){self.end()}Object.defineProperty(Duplex.prototype,"writableHighWaterMark",{enumerable:!1,get:function(){return this._writableState.highWaterMark}}),Object.defineProperty(Duplex.prototype,"writableBuffer",{enumerable:!1,get:function(){return this._writableState&&this._writableState.getBuffer()}}),Object.defineProperty(Duplex.prototype,"writableLength",{enumerable:!1,get:function(){return this._writableState.length}}),Object.defineProperty(Duplex.prototype,"destroyed",{enumerable:!1,get:function(){return void 0!==this._readableState&&void 0!==this._writableState&&(this._readableState.destroyed&&this._writableState.destroyed)},set:function(value){void 0!==this._readableState&&void 0!==this._writableState&&(this._readableState.destroyed=value,this._writableState.destroyed=value)}});

/***/ }),

/***/ 418590:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
module.exports=PassThrough;var Transform=__webpack_require__(976704);function PassThrough(options){if(!(this instanceof PassThrough))return new PassThrough(options);Transform.call(this,options)}__webpack_require__(167978)(PassThrough,Transform),PassThrough.prototype._transform=function(chunk,encoding,cb){cb(null,chunk)};

/***/ }),

/***/ 55776:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var Duplex;module.exports=Readable,Readable.ReadableState=ReadableState;var EE=(__webpack_require__(876620).EventEmitter),EElistenerCount=function(emitter,type){return emitter.listeners(type).length},Stream=__webpack_require__(680111),Buffer=(__webpack_require__(967707).Buffer),OurUint8Array=("undefined"!=typeof __webpack_require__.g?__webpack_require__.g:"undefined"!=typeof window?window:"undefined"!=typeof self?self:{}).Uint8Array||function(){};function _uint8ArrayToBuffer(chunk){return Buffer.from(chunk)}function _isUint8Array(obj){return Buffer.isBuffer(obj)||obj instanceof OurUint8Array}var debug,debugUtil=__webpack_require__(166602);debug=debugUtil&&debugUtil.debuglog?debugUtil.debuglog("stream"):function(){};var StringDecoder,createReadableStreamAsyncIterator,from,BufferList=__webpack_require__(865873),destroyImpl=__webpack_require__(244081),_require=__webpack_require__(168479),getHighWaterMark=_require.getHighWaterMark,_require$codes=(__webpack_require__(857751)/* .codes */ .q),ERR_INVALID_ARG_TYPE=_require$codes.ERR_INVALID_ARG_TYPE,ERR_STREAM_PUSH_AFTER_EOF=_require$codes.ERR_STREAM_PUSH_AFTER_EOF,ERR_METHOD_NOT_IMPLEMENTED=_require$codes.ERR_METHOD_NOT_IMPLEMENTED,ERR_STREAM_UNSHIFT_AFTER_END_EVENT=_require$codes.ERR_STREAM_UNSHIFT_AFTER_END_EVENT;__webpack_require__(167978)(Readable,Stream);var errorOrDestroy=destroyImpl.errorOrDestroy,kProxyEvents=["error","close","destroy","pause","resume"];function prependListener(emitter,event,fn){if("function"==typeof emitter.prependListener)return emitter.prependListener(event,fn);emitter._events&&emitter._events[event]?Array.isArray(emitter._events[event])?emitter._events[event].unshift(fn):emitter._events[event]=[fn,emitter._events[event]]:emitter.on(event,fn)}function ReadableState(options,stream,isDuplex){Duplex=Duplex||__webpack_require__(639842),options=options||{},"boolean"!=typeof isDuplex&&(isDuplex=stream instanceof Duplex),this.objectMode=!!options.objectMode,isDuplex&&(this.objectMode=this.objectMode||!!options.readableObjectMode),this.highWaterMark=getHighWaterMark(this,options,"readableHighWaterMark",isDuplex),this.buffer=new BufferList,this.length=0,this.pipes=null,this.pipesCount=0,this.flowing=null,this.ended=!1,this.endEmitted=!1,this.reading=!1,this.sync=!0,this.needReadable=!1,this.emittedReadable=!1,this.readableListening=!1,this.resumeScheduled=!1,this.paused=!0,this.emitClose=!1!==options.emitClose,this.autoDestroy=!!options.autoDestroy,this.destroyed=!1,this.defaultEncoding=options.defaultEncoding||"utf8",this.awaitDrain=0,this.readingMore=!1,this.decoder=null,this.encoding=null,options.encoding&&(StringDecoder||(StringDecoder=(__webpack_require__(200491)/* .StringDecoder */ .s)),this.decoder=new StringDecoder(options.encoding),this.encoding=options.encoding)}function Readable(options){if(Duplex=Duplex||__webpack_require__(639842),!(this instanceof Readable))return new Readable(options);var isDuplex=this instanceof Duplex;this._readableState=new ReadableState(options,this,isDuplex),this.readable=!0,options&&("function"==typeof options.read&&(this._read=options.read),"function"==typeof options.destroy&&(this._destroy=options.destroy)),Stream.call(this)}function readableAddChunk(stream,chunk,encoding,addToFront,skipChunkCheck){debug("readableAddChunk",chunk);var er,state=stream._readableState;if(null===chunk)state.reading=!1,onEofChunk(stream,state);else if(skipChunkCheck||(er=chunkInvalid(state,chunk)),er)errorOrDestroy(stream,er);else if(state.objectMode||chunk&&chunk.length>0)if("string"==typeof chunk||state.objectMode||Object.getPrototypeOf(chunk)===Buffer.prototype||(chunk=_uint8ArrayToBuffer(chunk)),addToFront)state.endEmitted?errorOrDestroy(stream,new ERR_STREAM_UNSHIFT_AFTER_END_EVENT):addChunk(stream,state,chunk,!0);else if(state.ended)errorOrDestroy(stream,new ERR_STREAM_PUSH_AFTER_EOF);else{if(state.destroyed)return!1;state.reading=!1,state.decoder&&!encoding?(chunk=state.decoder.write(chunk),state.objectMode||0!==chunk.length?addChunk(stream,state,chunk,!1):maybeReadMore(stream,state)):addChunk(stream,state,chunk,!1)}else addToFront||(state.reading=!1,maybeReadMore(stream,state));return!state.ended&&(state.length<state.highWaterMark||0===state.length)}function addChunk(stream,state,chunk,addToFront){state.flowing&&0===state.length&&!state.sync?(state.awaitDrain=0,stream.emit("data",chunk)):(state.length+=state.objectMode?1:chunk.length,addToFront?state.buffer.unshift(chunk):state.buffer.push(chunk),state.needReadable&&emitReadable(stream)),maybeReadMore(stream,state)}function chunkInvalid(state,chunk){var er;return _isUint8Array(chunk)||"string"==typeof chunk||void 0===chunk||state.objectMode||(er=new ERR_INVALID_ARG_TYPE("chunk",["string","Buffer","Uint8Array"],chunk)),er}Object.defineProperty(Readable.prototype,"destroyed",{enumerable:!1,get:function(){return void 0!==this._readableState&&this._readableState.destroyed},set:function(value){this._readableState&&(this._readableState.destroyed=value)}}),Readable.prototype.destroy=destroyImpl.destroy,Readable.prototype._undestroy=destroyImpl.undestroy,Readable.prototype._destroy=function(err,cb){cb(err)},Readable.prototype.push=function(chunk,encoding){var skipChunkCheck,state=this._readableState;return state.objectMode?skipChunkCheck=!0:"string"==typeof chunk&&((encoding=encoding||state.defaultEncoding)!==state.encoding&&(chunk=Buffer.from(chunk,encoding),encoding=""),skipChunkCheck=!0),readableAddChunk(this,chunk,encoding,!1,skipChunkCheck)},Readable.prototype.unshift=function(chunk){return readableAddChunk(this,chunk,null,!0,!1)},Readable.prototype.isPaused=function(){return!1===this._readableState.flowing},Readable.prototype.setEncoding=function(enc){StringDecoder||(StringDecoder=(__webpack_require__(200491)/* .StringDecoder */ .s));var decoder=new StringDecoder(enc);this._readableState.decoder=decoder,this._readableState.encoding=this._readableState.decoder.encoding;for(var p=this._readableState.buffer.head,content="";null!==p;)content+=decoder.write(p.data),p=p.next;return this._readableState.buffer.clear(),""!==content&&this._readableState.buffer.push(content),this._readableState.length=content.length,this};var MAX_HWM=1073741824;function computeNewHighWaterMark(n){return n>=MAX_HWM?n=MAX_HWM:(n--,n|=n>>>1,n|=n>>>2,n|=n>>>4,n|=n>>>8,n|=n>>>16,n++),n}function howMuchToRead(n,state){return n<=0||0===state.length&&state.ended?0:state.objectMode?1:n!=n?state.flowing&&state.length?state.buffer.head.data.length:state.length:(n>state.highWaterMark&&(state.highWaterMark=computeNewHighWaterMark(n)),n<=state.length?n:state.ended?state.length:(state.needReadable=!0,0))}function onEofChunk(stream,state){if(debug("onEofChunk"),!state.ended){if(state.decoder){var chunk=state.decoder.end();chunk&&chunk.length&&(state.buffer.push(chunk),state.length+=state.objectMode?1:chunk.length)}state.ended=!0,state.sync?emitReadable(stream):(state.needReadable=!1,state.emittedReadable||(state.emittedReadable=!0,emitReadable_(stream)))}}function emitReadable(stream){var state=stream._readableState;debug("emitReadable",state.needReadable,state.emittedReadable),state.needReadable=!1,state.emittedReadable||(debug("emitReadable",state.flowing),state.emittedReadable=!0,process.nextTick(emitReadable_,stream))}function emitReadable_(stream){var state=stream._readableState;debug("emitReadable_",state.destroyed,state.length,state.ended),state.destroyed||!state.length&&!state.ended||(stream.emit("readable"),state.emittedReadable=!1),state.needReadable=!state.flowing&&!state.ended&&state.length<=state.highWaterMark,flow(stream)}function maybeReadMore(stream,state){state.readingMore||(state.readingMore=!0,process.nextTick(maybeReadMore_,stream,state))}function maybeReadMore_(stream,state){for(;!state.reading&&!state.ended&&(state.length<state.highWaterMark||state.flowing&&0===state.length);){var len=state.length;if(debug("maybeReadMore read 0"),stream.read(0),len===state.length)break}state.readingMore=!1}function pipeOnDrain(src){return function(){var state=src._readableState;debug("pipeOnDrain",state.awaitDrain),state.awaitDrain&&state.awaitDrain--,0===state.awaitDrain&&EElistenerCount(src,"data")&&(state.flowing=!0,flow(src))}}function updateReadableListening(self){var state=self._readableState;state.readableListening=self.listenerCount("readable")>0,state.resumeScheduled&&!state.paused?state.flowing=!0:self.listenerCount("data")>0&&self.resume()}function nReadingNextTick(self){debug("readable nexttick read 0"),self.read(0)}function resume(stream,state){state.resumeScheduled||(state.resumeScheduled=!0,process.nextTick(resume_,stream,state))}function resume_(stream,state){debug("resume",state.reading),state.reading||stream.read(0),state.resumeScheduled=!1,stream.emit("resume"),flow(stream),state.flowing&&!state.reading&&stream.read(0)}function flow(stream){var state=stream._readableState;for(debug("flow",state.flowing);state.flowing&&null!==stream.read(););}function fromList(n,state){return 0===state.length?null:(state.objectMode?ret=state.buffer.shift():!n||n>=state.length?(ret=state.decoder?state.buffer.join(""):1===state.buffer.length?state.buffer.first():state.buffer.concat(state.length),state.buffer.clear()):ret=state.buffer.consume(n,state.decoder),ret);var ret}function endReadable(stream){var state=stream._readableState;debug("endReadable",state.endEmitted),state.endEmitted||(state.ended=!0,process.nextTick(endReadableNT,state,stream))}function endReadableNT(state,stream){if(debug("endReadableNT",state.endEmitted,state.length),!state.endEmitted&&0===state.length&&(state.endEmitted=!0,stream.readable=!1,stream.emit("end"),state.autoDestroy)){var wState=stream._writableState;(!wState||wState.autoDestroy&&wState.finished)&&stream.destroy()}}function indexOf(xs,x){for(var i=0,l=xs.length;i<l;i++)if(xs[i]===x)return i;return-1}Readable.prototype.read=function(n){debug("read",n),n=parseInt(n,10);var state=this._readableState,nOrig=n;if(0!==n&&(state.emittedReadable=!1),0===n&&state.needReadable&&((0!==state.highWaterMark?state.length>=state.highWaterMark:state.length>0)||state.ended))return debug("read: emitReadable",state.length,state.ended),0===state.length&&state.ended?endReadable(this):emitReadable(this),null;if(0===(n=howMuchToRead(n,state))&&state.ended)return 0===state.length&&endReadable(this),null;var ret,doRead=state.needReadable;return debug("need readable",doRead),(0===state.length||state.length-n<state.highWaterMark)&&debug("length less than watermark",doRead=!0),state.ended||state.reading?debug("reading or ended",doRead=!1):doRead&&(debug("do read"),state.reading=!0,state.sync=!0,0===state.length&&(state.needReadable=!0),this._read(state.highWaterMark),state.sync=!1,state.reading||(n=howMuchToRead(nOrig,state))),null===(ret=n>0?fromList(n,state):null)?(state.needReadable=state.length<=state.highWaterMark,n=0):(state.length-=n,state.awaitDrain=0),0===state.length&&(state.ended||(state.needReadable=!0),nOrig!==n&&state.ended&&endReadable(this)),null!==ret&&this.emit("data",ret),ret},Readable.prototype._read=function(n){errorOrDestroy(this,new ERR_METHOD_NOT_IMPLEMENTED("_read()"))},Readable.prototype.pipe=function(dest,pipeOpts){var src=this,state=this._readableState;switch(state.pipesCount){case 0:state.pipes=dest;break;case 1:state.pipes=[state.pipes,dest];break;default:state.pipes.push(dest)}state.pipesCount+=1,debug("pipe count=%d opts=%j",state.pipesCount,pipeOpts);var endFn=(!pipeOpts||!1!==pipeOpts.end)&&dest!==process.stdout&&dest!==process.stderr?onend:unpipe;function onunpipe(readable,unpipeInfo){debug("onunpipe"),readable===src&&unpipeInfo&&!1===unpipeInfo.hasUnpiped&&(unpipeInfo.hasUnpiped=!0,debug("cleanup"),dest.removeListener("close",onclose),dest.removeListener("finish",onfinish),dest.removeListener("drain",ondrain),dest.removeListener("error",onerror),dest.removeListener("unpipe",onunpipe),src.removeListener("end",onend),src.removeListener("end",unpipe),src.removeListener("data",ondata),cleanedUp=!0,!state.awaitDrain||dest._writableState&&!dest._writableState.needDrain||ondrain())}function onend(){debug("onend"),dest.end()}state.endEmitted?process.nextTick(endFn):src.once("end",endFn),dest.on("unpipe",onunpipe);var ondrain=pipeOnDrain(src);dest.on("drain",ondrain);var cleanedUp=!1;function ondata(chunk){debug("ondata");var ret=dest.write(chunk);debug("dest.write",ret),!1===ret&&((1===state.pipesCount&&state.pipes===dest||state.pipesCount>1&&-1!==indexOf(state.pipes,dest))&&!cleanedUp&&(debug("false write response, pause",state.awaitDrain),state.awaitDrain++),src.pause())}function onerror(er){debug("onerror",er),unpipe(),dest.removeListener("error",onerror),0===EElistenerCount(dest,"error")&&errorOrDestroy(dest,er)}function onclose(){dest.removeListener("finish",onfinish),unpipe()}function onfinish(){debug("onfinish"),dest.removeListener("close",onclose),unpipe()}function unpipe(){debug("unpipe"),src.unpipe(dest)}return src.on("data",ondata),prependListener(dest,"error",onerror),dest.once("close",onclose),dest.once("finish",onfinish),dest.emit("pipe",src),state.flowing||(debug("pipe resume"),src.resume()),dest},Readable.prototype.unpipe=function(dest){var state=this._readableState,unpipeInfo={hasUnpiped:!1};if(0===state.pipesCount)return this;if(1===state.pipesCount)return dest&&dest!==state.pipes||(dest||(dest=state.pipes),state.pipes=null,state.pipesCount=0,state.flowing=!1,dest&&dest.emit("unpipe",this,unpipeInfo)),this;if(!dest){var dests=state.pipes,len=state.pipesCount;state.pipes=null,state.pipesCount=0,state.flowing=!1;for(var i=0;i<len;i++)dests[i].emit("unpipe",this,{hasUnpiped:!1});return this}var index=indexOf(state.pipes,dest);return-1===index||(state.pipes.splice(index,1),state.pipesCount-=1,1===state.pipesCount&&(state.pipes=state.pipes[0]),dest.emit("unpipe",this,unpipeInfo)),this},Readable.prototype.on=function(ev,fn){var res=Stream.prototype.on.call(this,ev,fn),state=this._readableState;return"data"===ev?(state.readableListening=this.listenerCount("readable")>0,!1!==state.flowing&&this.resume()):"readable"===ev&&(state.endEmitted||state.readableListening||(state.readableListening=state.needReadable=!0,state.flowing=!1,state.emittedReadable=!1,debug("on readable",state.length,state.reading),state.length?emitReadable(this):state.reading||process.nextTick(nReadingNextTick,this))),res},Readable.prototype.addListener=Readable.prototype.on,Readable.prototype.removeListener=function(ev,fn){var res=Stream.prototype.removeListener.call(this,ev,fn);return"readable"===ev&&process.nextTick(updateReadableListening,this),res},Readable.prototype.removeAllListeners=function(ev){var res=Stream.prototype.removeAllListeners.apply(this,arguments);return"readable"!==ev&&void 0!==ev||process.nextTick(updateReadableListening,this),res},Readable.prototype.resume=function(){var state=this._readableState;return state.flowing||(debug("resume"),state.flowing=!state.readableListening,resume(this,state)),state.paused=!1,this},Readable.prototype.pause=function(){return debug("call pause flowing=%j",this._readableState.flowing),!1!==this._readableState.flowing&&(debug("pause"),this._readableState.flowing=!1,this.emit("pause")),this._readableState.paused=!0,this},Readable.prototype.wrap=function(stream){var _this=this,state=this._readableState,paused=!1;for(var i in stream.on("end",(function(){if(debug("wrapped end"),state.decoder&&!state.ended){var chunk=state.decoder.end();chunk&&chunk.length&&_this.push(chunk)}_this.push(null)})),stream.on("data",(function(chunk){(debug("wrapped data"),state.decoder&&(chunk=state.decoder.write(chunk)),state.objectMode&&null==chunk)||(state.objectMode||chunk&&chunk.length)&&(_this.push(chunk)||(paused=!0,stream.pause()))})),stream)void 0===this[i]&&"function"==typeof stream[i]&&(this[i]=function(method){return function(){return stream[method].apply(stream,arguments)}}(i));for(var n=0;n<kProxyEvents.length;n++)stream.on(kProxyEvents[n],this.emit.bind(this,kProxyEvents[n]));return this._read=function(n){debug("wrapped _read",n),paused&&(paused=!1,stream.resume())},this},"function"==typeof Symbol&&(Readable.prototype[Symbol.asyncIterator]=function(){return void 0===createReadableStreamAsyncIterator&&(createReadableStreamAsyncIterator=__webpack_require__(106900)),createReadableStreamAsyncIterator(this)}),Object.defineProperty(Readable.prototype,"readableHighWaterMark",{enumerable:!1,get:function(){return this._readableState.highWaterMark}}),Object.defineProperty(Readable.prototype,"readableBuffer",{enumerable:!1,get:function(){return this._readableState&&this._readableState.buffer}}),Object.defineProperty(Readable.prototype,"readableFlowing",{enumerable:!1,get:function(){return this._readableState.flowing},set:function(state){this._readableState&&(this._readableState.flowing=state)}}),Readable._fromList=fromList,Object.defineProperty(Readable.prototype,"readableLength",{enumerable:!1,get:function(){return this._readableState.length}}),"function"==typeof Symbol&&(Readable.from=function(iterable,opts){return void 0===from&&(from=__webpack_require__(330208)),from(Readable,iterable,opts)});

/***/ }),

/***/ 976704:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
module.exports=Transform;var _require$codes=(__webpack_require__(857751)/* .codes */ .q),ERR_METHOD_NOT_IMPLEMENTED=_require$codes.ERR_METHOD_NOT_IMPLEMENTED,ERR_MULTIPLE_CALLBACK=_require$codes.ERR_MULTIPLE_CALLBACK,ERR_TRANSFORM_ALREADY_TRANSFORMING=_require$codes.ERR_TRANSFORM_ALREADY_TRANSFORMING,ERR_TRANSFORM_WITH_LENGTH_0=_require$codes.ERR_TRANSFORM_WITH_LENGTH_0,Duplex=__webpack_require__(639842);function afterTransform(er,data){var ts=this._transformState;ts.transforming=!1;var cb=ts.writecb;if(null===cb)return this.emit("error",new ERR_MULTIPLE_CALLBACK);ts.writechunk=null,ts.writecb=null,null!=data&&this.push(data),cb(er);var rs=this._readableState;rs.reading=!1,(rs.needReadable||rs.length<rs.highWaterMark)&&this._read(rs.highWaterMark)}function Transform(options){if(!(this instanceof Transform))return new Transform(options);Duplex.call(this,options),this._transformState={afterTransform:afterTransform.bind(this),needTransform:!1,transforming:!1,writecb:null,writechunk:null,writeencoding:null},this._readableState.needReadable=!0,this._readableState.sync=!1,options&&("function"==typeof options.transform&&(this._transform=options.transform),"function"==typeof options.flush&&(this._flush=options.flush)),this.on("prefinish",prefinish)}function prefinish(){var _this=this;"function"!=typeof this._flush||this._readableState.destroyed?done(this,null,null):this._flush((function(er,data){done(_this,er,data)}))}function done(stream,er,data){if(er)return stream.emit("error",er);if(null!=data&&stream.push(data),stream._writableState.length)throw new ERR_TRANSFORM_WITH_LENGTH_0;if(stream._transformState.transforming)throw new ERR_TRANSFORM_ALREADY_TRANSFORMING;return stream.push(null)}__webpack_require__(167978)(Transform,Duplex),Transform.prototype.push=function(chunk,encoding){return this._transformState.needTransform=!1,Duplex.prototype.push.call(this,chunk,encoding)},Transform.prototype._transform=function(chunk,encoding,cb){cb(new ERR_METHOD_NOT_IMPLEMENTED("_transform()"))},Transform.prototype._write=function(chunk,encoding,cb){var ts=this._transformState;if(ts.writecb=cb,ts.writechunk=chunk,ts.writeencoding=encoding,!ts.transforming){var rs=this._readableState;(ts.needTransform||rs.needReadable||rs.length<rs.highWaterMark)&&this._read(rs.highWaterMark)}},Transform.prototype._read=function(n){var ts=this._transformState;null===ts.writechunk||ts.transforming?ts.needTransform=!0:(ts.transforming=!0,this._transform(ts.writechunk,ts.writeencoding,ts.afterTransform))},Transform.prototype._destroy=function(err,cb){Duplex.prototype._destroy.call(this,err,(function(err2){cb(err2)}))};

/***/ }),

/***/ 368110:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
function WriteReq(chunk,encoding,cb){this.chunk=chunk,this.encoding=encoding,this.callback=cb,this.next=null}function CorkedRequest(state){var _this=this;this.next=null,this.entry=null,this.finish=function(){onCorkedFinish(_this,state)}}var Duplex;module.exports=Writable,Writable.WritableState=WritableState;var internalUtil={deprecate:__webpack_require__(568027)},Stream=__webpack_require__(680111),Buffer=(__webpack_require__(967707).Buffer),OurUint8Array=("undefined"!=typeof __webpack_require__.g?__webpack_require__.g:"undefined"!=typeof window?window:"undefined"!=typeof self?self:{}).Uint8Array||function(){};function _uint8ArrayToBuffer(chunk){return Buffer.from(chunk)}function _isUint8Array(obj){return Buffer.isBuffer(obj)||obj instanceof OurUint8Array}var realHasInstance,destroyImpl=__webpack_require__(244081),_require=__webpack_require__(168479),getHighWaterMark=_require.getHighWaterMark,_require$codes=(__webpack_require__(857751)/* .codes */ .q),ERR_INVALID_ARG_TYPE=_require$codes.ERR_INVALID_ARG_TYPE,ERR_METHOD_NOT_IMPLEMENTED=_require$codes.ERR_METHOD_NOT_IMPLEMENTED,ERR_MULTIPLE_CALLBACK=_require$codes.ERR_MULTIPLE_CALLBACK,ERR_STREAM_CANNOT_PIPE=_require$codes.ERR_STREAM_CANNOT_PIPE,ERR_STREAM_DESTROYED=_require$codes.ERR_STREAM_DESTROYED,ERR_STREAM_NULL_VALUES=_require$codes.ERR_STREAM_NULL_VALUES,ERR_STREAM_WRITE_AFTER_END=_require$codes.ERR_STREAM_WRITE_AFTER_END,ERR_UNKNOWN_ENCODING=_require$codes.ERR_UNKNOWN_ENCODING,errorOrDestroy=destroyImpl.errorOrDestroy;function nop(){}function WritableState(options,stream,isDuplex){Duplex=Duplex||__webpack_require__(639842),options=options||{},"boolean"!=typeof isDuplex&&(isDuplex=stream instanceof Duplex),this.objectMode=!!options.objectMode,isDuplex&&(this.objectMode=this.objectMode||!!options.writableObjectMode),this.highWaterMark=getHighWaterMark(this,options,"writableHighWaterMark",isDuplex),this.finalCalled=!1,this.needDrain=!1,this.ending=!1,this.ended=!1,this.finished=!1,this.destroyed=!1;var noDecode=!1===options.decodeStrings;this.decodeStrings=!noDecode,this.defaultEncoding=options.defaultEncoding||"utf8",this.length=0,this.writing=!1,this.corked=0,this.sync=!0,this.bufferProcessing=!1,this.onwrite=function(er){onwrite(stream,er)},this.writecb=null,this.writelen=0,this.bufferedRequest=null,this.lastBufferedRequest=null,this.pendingcb=0,this.prefinished=!1,this.errorEmitted=!1,this.emitClose=!1!==options.emitClose,this.autoDestroy=!!options.autoDestroy,this.bufferedRequestCount=0,this.corkedRequestsFree=new CorkedRequest(this)}function Writable(options){var isDuplex=this instanceof(Duplex=Duplex||__webpack_require__(639842));if(!isDuplex&&!realHasInstance.call(Writable,this))return new Writable(options);this._writableState=new WritableState(options,this,isDuplex),this.writable=!0,options&&("function"==typeof options.write&&(this._write=options.write),"function"==typeof options.writev&&(this._writev=options.writev),"function"==typeof options.destroy&&(this._destroy=options.destroy),"function"==typeof options.final&&(this._final=options.final)),Stream.call(this)}function writeAfterEnd(stream,cb){var er=new ERR_STREAM_WRITE_AFTER_END;errorOrDestroy(stream,er),process.nextTick(cb,er)}function validChunk(stream,state,chunk,cb){var er;return null===chunk?er=new ERR_STREAM_NULL_VALUES:"string"==typeof chunk||state.objectMode||(er=new ERR_INVALID_ARG_TYPE("chunk",["string","Buffer"],chunk)),!er||(errorOrDestroy(stream,er),process.nextTick(cb,er),!1)}function decodeChunk(state,chunk,encoding){return state.objectMode||!1===state.decodeStrings||"string"!=typeof chunk||(chunk=Buffer.from(chunk,encoding)),chunk}function writeOrBuffer(stream,state,isBuf,chunk,encoding,cb){if(!isBuf){var newChunk=decodeChunk(state,chunk,encoding);chunk!==newChunk&&(isBuf=!0,encoding="buffer",chunk=newChunk)}var len=state.objectMode?1:chunk.length;state.length+=len;var ret=state.length<state.highWaterMark;if(ret||(state.needDrain=!0),state.writing||state.corked){var last=state.lastBufferedRequest;state.lastBufferedRequest={chunk:chunk,encoding:encoding,isBuf:isBuf,callback:cb,next:null},last?last.next=state.lastBufferedRequest:state.bufferedRequest=state.lastBufferedRequest,state.bufferedRequestCount+=1}else doWrite(stream,state,!1,len,chunk,encoding,cb);return ret}function doWrite(stream,state,writev,len,chunk,encoding,cb){state.writelen=len,state.writecb=cb,state.writing=!0,state.sync=!0,state.destroyed?state.onwrite(new ERR_STREAM_DESTROYED("write")):writev?stream._writev(chunk,state.onwrite):stream._write(chunk,encoding,state.onwrite),state.sync=!1}function onwriteError(stream,state,sync,er,cb){--state.pendingcb,sync?(process.nextTick(cb,er),process.nextTick(finishMaybe,stream,state),stream._writableState.errorEmitted=!0,errorOrDestroy(stream,er)):(cb(er),stream._writableState.errorEmitted=!0,errorOrDestroy(stream,er),finishMaybe(stream,state))}function onwriteStateUpdate(state){state.writing=!1,state.writecb=null,state.length-=state.writelen,state.writelen=0}function onwrite(stream,er){var state=stream._writableState,sync=state.sync,cb=state.writecb;if("function"!=typeof cb)throw new ERR_MULTIPLE_CALLBACK;if(onwriteStateUpdate(state),er)onwriteError(stream,state,sync,er,cb);else{var finished=needFinish(state)||stream.destroyed;finished||state.corked||state.bufferProcessing||!state.bufferedRequest||clearBuffer(stream,state),sync?process.nextTick(afterWrite,stream,state,finished,cb):afterWrite(stream,state,finished,cb)}}function afterWrite(stream,state,finished,cb){finished||onwriteDrain(stream,state),state.pendingcb--,cb(),finishMaybe(stream,state)}function onwriteDrain(stream,state){0===state.length&&state.needDrain&&(state.needDrain=!1,stream.emit("drain"))}function clearBuffer(stream,state){state.bufferProcessing=!0;var entry=state.bufferedRequest;if(stream._writev&&entry&&entry.next){var l=state.bufferedRequestCount,buffer=new Array(l),holder=state.corkedRequestsFree;holder.entry=entry;for(var count=0,allBuffers=!0;entry;)buffer[count]=entry,entry.isBuf||(allBuffers=!1),entry=entry.next,count+=1;buffer.allBuffers=allBuffers,doWrite(stream,state,!0,state.length,buffer,"",holder.finish),state.pendingcb++,state.lastBufferedRequest=null,holder.next?(state.corkedRequestsFree=holder.next,holder.next=null):state.corkedRequestsFree=new CorkedRequest(state),state.bufferedRequestCount=0}else{for(;entry;){var chunk=entry.chunk,encoding=entry.encoding,cb=entry.callback;if(doWrite(stream,state,!1,state.objectMode?1:chunk.length,chunk,encoding,cb),entry=entry.next,state.bufferedRequestCount--,state.writing)break}null===entry&&(state.lastBufferedRequest=null)}state.bufferedRequest=entry,state.bufferProcessing=!1}function needFinish(state){return state.ending&&0===state.length&&null===state.bufferedRequest&&!state.finished&&!state.writing}function callFinal(stream,state){stream._final((function(err){state.pendingcb--,err&&errorOrDestroy(stream,err),state.prefinished=!0,stream.emit("prefinish"),finishMaybe(stream,state)}))}function prefinish(stream,state){state.prefinished||state.finalCalled||("function"!=typeof stream._final||state.destroyed?(state.prefinished=!0,stream.emit("prefinish")):(state.pendingcb++,state.finalCalled=!0,process.nextTick(callFinal,stream,state)))}function finishMaybe(stream,state){var need=needFinish(state);if(need&&(prefinish(stream,state),0===state.pendingcb&&(state.finished=!0,stream.emit("finish"),state.autoDestroy))){var rState=stream._readableState;(!rState||rState.autoDestroy&&rState.endEmitted)&&stream.destroy()}return need}function endWritable(stream,state,cb){state.ending=!0,finishMaybe(stream,state),cb&&(state.finished?process.nextTick(cb):stream.once("finish",cb)),state.ended=!0,stream.writable=!1}function onCorkedFinish(corkReq,state,err){var entry=corkReq.entry;for(corkReq.entry=null;entry;){var cb=entry.callback;state.pendingcb--,cb(err),entry=entry.next}state.corkedRequestsFree.next=corkReq}__webpack_require__(167978)(Writable,Stream),WritableState.prototype.getBuffer=function(){for(var current=this.bufferedRequest,out=[];current;)out.push(current),current=current.next;return out},function(){try{Object.defineProperty(WritableState.prototype,"buffer",{get:internalUtil.deprecate((function(){return this.getBuffer()}),"_writableState.buffer is deprecated. Use _writableState.getBuffer instead.","DEP0003")})}catch(_){}}(),"function"==typeof Symbol&&Symbol.hasInstance&&"function"==typeof Function.prototype[Symbol.hasInstance]?(realHasInstance=Function.prototype[Symbol.hasInstance],Object.defineProperty(Writable,Symbol.hasInstance,{value:function(object){return!!realHasInstance.call(this,object)||this===Writable&&(object&&object._writableState instanceof WritableState)}})):realHasInstance=function(object){return object instanceof this},Writable.prototype.pipe=function(){errorOrDestroy(this,new ERR_STREAM_CANNOT_PIPE)},Writable.prototype.write=function(chunk,encoding,cb){var state=this._writableState,ret=!1,isBuf=!state.objectMode&&_isUint8Array(chunk);return isBuf&&!Buffer.isBuffer(chunk)&&(chunk=_uint8ArrayToBuffer(chunk)),"function"==typeof encoding&&(cb=encoding,encoding=null),isBuf?encoding="buffer":encoding||(encoding=state.defaultEncoding),"function"!=typeof cb&&(cb=nop),state.ending?writeAfterEnd(this,cb):(isBuf||validChunk(this,state,chunk,cb))&&(state.pendingcb++,ret=writeOrBuffer(this,state,isBuf,chunk,encoding,cb)),ret},Writable.prototype.cork=function(){this._writableState.corked++},Writable.prototype.uncork=function(){var state=this._writableState;state.corked&&(state.corked--,state.writing||state.corked||state.bufferProcessing||!state.bufferedRequest||clearBuffer(this,state))},Writable.prototype.setDefaultEncoding=function(encoding){if("string"==typeof encoding&&(encoding=encoding.toLowerCase()),!(["hex","utf8","utf-8","ascii","binary","base64","ucs2","ucs-2","utf16le","utf-16le","raw"].indexOf((encoding+"").toLowerCase())>-1))throw new ERR_UNKNOWN_ENCODING(encoding);return this._writableState.defaultEncoding=encoding,this},Object.defineProperty(Writable.prototype,"writableBuffer",{enumerable:!1,get:function(){return this._writableState&&this._writableState.getBuffer()}}),Object.defineProperty(Writable.prototype,"writableHighWaterMark",{enumerable:!1,get:function(){return this._writableState.highWaterMark}}),Writable.prototype._write=function(chunk,encoding,cb){cb(new ERR_METHOD_NOT_IMPLEMENTED("_write()"))},Writable.prototype._writev=null,Writable.prototype.end=function(chunk,encoding,cb){var state=this._writableState;return"function"==typeof chunk?(cb=chunk,chunk=null,encoding=null):"function"==typeof encoding&&(cb=encoding,encoding=null),null!=chunk&&this.write(chunk,encoding),state.corked&&(state.corked=1,this.uncork()),state.ending||endWritable(this,state,cb),this},Object.defineProperty(Writable.prototype,"writableLength",{enumerable:!1,get:function(){return this._writableState.length}}),Object.defineProperty(Writable.prototype,"destroyed",{enumerable:!1,get:function(){return void 0!==this._writableState&&this._writableState.destroyed},set:function(value){this._writableState&&(this._writableState.destroyed=value)}}),Writable.prototype.destroy=destroyImpl.destroy,Writable.prototype._undestroy=destroyImpl.undestroy,Writable.prototype._destroy=function(err,cb){cb(err)};

/***/ }),

/***/ 106900:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var _Object$setPrototypeO;function _defineProperty(obj,key,value){return(key=_toPropertyKey(key))in obj?Object.defineProperty(obj,key,{value:value,enumerable:!0,configurable:!0,writable:!0}):obj[key]=value,obj}function _toPropertyKey(arg){var key=_toPrimitive(arg,"string");return"symbol"==typeof key?key:String(key)}function _toPrimitive(input,hint){if("object"!=typeof input||null===input)return input;var prim=input[Symbol.toPrimitive];if(void 0!==prim){var res=prim.call(input,hint||"default");if("object"!=typeof res)return res;throw new TypeError("@@toPrimitive must return a primitive value.")}return("string"===hint?String:Number)(input)}var finished=__webpack_require__(820458),kLastResolve=Symbol("lastResolve"),kLastReject=Symbol("lastReject"),kError=Symbol("error"),kEnded=Symbol("ended"),kLastPromise=Symbol("lastPromise"),kHandlePromise=Symbol("handlePromise"),kStream=Symbol("stream");function createIterResult(value,done){return{value:value,done:done}}function readAndResolve(iter){var resolve=iter[kLastResolve];if(null!==resolve){var data=iter[kStream].read();null!==data&&(iter[kLastPromise]=null,iter[kLastResolve]=null,iter[kLastReject]=null,resolve(createIterResult(data,!1)))}}function onReadable(iter){process.nextTick(readAndResolve,iter)}function wrapForNext(lastPromise,iter){return function(resolve,reject){lastPromise.then((function(){iter[kEnded]?resolve(createIterResult(void 0,!0)):iter[kHandlePromise](resolve,reject)}),reject)}}var AsyncIteratorPrototype=Object.getPrototypeOf((function(){})),ReadableStreamAsyncIteratorPrototype=Object.setPrototypeOf((_defineProperty(_Object$setPrototypeO={get stream(){return this[kStream]},next:function(){var _this=this,error=this[kError];if(null!==error)return Promise.reject(error);if(this[kEnded])return Promise.resolve(createIterResult(void 0,!0));if(this[kStream].destroyed)return new Promise((function(resolve,reject){process.nextTick((function(){_this[kError]?reject(_this[kError]):resolve(createIterResult(void 0,!0))}))}));var promise,lastPromise=this[kLastPromise];if(lastPromise)promise=new Promise(wrapForNext(lastPromise,this));else{var data=this[kStream].read();if(null!==data)return Promise.resolve(createIterResult(data,!1));promise=new Promise(this[kHandlePromise])}return this[kLastPromise]=promise,promise}},Symbol.asyncIterator,(function(){return this})),_defineProperty(_Object$setPrototypeO,"return",(function(){var _this2=this;return new Promise((function(resolve,reject){_this2[kStream].destroy(null,(function(err){err?reject(err):resolve(createIterResult(void 0,!0))}))}))})),_Object$setPrototypeO),AsyncIteratorPrototype),createReadableStreamAsyncIterator=function(stream){var _Object$create,iterator=Object.create(ReadableStreamAsyncIteratorPrototype,(_defineProperty(_Object$create={},kStream,{value:stream,writable:!0}),_defineProperty(_Object$create,kLastResolve,{value:null,writable:!0}),_defineProperty(_Object$create,kLastReject,{value:null,writable:!0}),_defineProperty(_Object$create,kError,{value:null,writable:!0}),_defineProperty(_Object$create,kEnded,{value:stream._readableState.endEmitted,writable:!0}),_defineProperty(_Object$create,kHandlePromise,{value:function(resolve,reject){var data=iterator[kStream].read();data?(iterator[kLastPromise]=null,iterator[kLastResolve]=null,iterator[kLastReject]=null,resolve(createIterResult(data,!1))):(iterator[kLastResolve]=resolve,iterator[kLastReject]=reject)},writable:!0}),_Object$create));return iterator[kLastPromise]=null,finished(stream,(function(err){if(err&&"ERR_STREAM_PREMATURE_CLOSE"!==err.code){var reject=iterator[kLastReject];return null!==reject&&(iterator[kLastPromise]=null,iterator[kLastResolve]=null,iterator[kLastReject]=null,reject(err)),void(iterator[kError]=err)}var resolve=iterator[kLastResolve];null!==resolve&&(iterator[kLastPromise]=null,iterator[kLastResolve]=null,iterator[kLastReject]=null,resolve(createIterResult(void 0,!0))),iterator[kEnded]=!0})),stream.on("readable",onReadable.bind(null,iterator)),iterator};module.exports=createReadableStreamAsyncIterator;

/***/ }),

/***/ 865873:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
function ownKeys(object,enumerableOnly){var keys=Object.keys(object);if(Object.getOwnPropertySymbols){var symbols=Object.getOwnPropertySymbols(object);enumerableOnly&&(symbols=symbols.filter((function(sym){return Object.getOwnPropertyDescriptor(object,sym).enumerable}))),keys.push.apply(keys,symbols)}return keys}function _objectSpread(target){for(var i=1;i<arguments.length;i++){var source=null!=arguments[i]?arguments[i]:{};i%2?ownKeys(Object(source),!0).forEach((function(key){_defineProperty(target,key,source[key])})):Object.getOwnPropertyDescriptors?Object.defineProperties(target,Object.getOwnPropertyDescriptors(source)):ownKeys(Object(source)).forEach((function(key){Object.defineProperty(target,key,Object.getOwnPropertyDescriptor(source,key))}))}return target}function _defineProperty(obj,key,value){return(key=_toPropertyKey(key))in obj?Object.defineProperty(obj,key,{value:value,enumerable:!0,configurable:!0,writable:!0}):obj[key]=value,obj}function _classCallCheck(instance,Constructor){if(!(instance instanceof Constructor))throw new TypeError("Cannot call a class as a function")}function _defineProperties(target,props){for(var i=0;i<props.length;i++){var descriptor=props[i];descriptor.enumerable=descriptor.enumerable||!1,descriptor.configurable=!0,"value"in descriptor&&(descriptor.writable=!0),Object.defineProperty(target,_toPropertyKey(descriptor.key),descriptor)}}function _createClass(Constructor,protoProps,staticProps){return protoProps&&_defineProperties(Constructor.prototype,protoProps),staticProps&&_defineProperties(Constructor,staticProps),Object.defineProperty(Constructor,"prototype",{writable:!1}),Constructor}function _toPropertyKey(arg){var key=_toPrimitive(arg,"string");return"symbol"==typeof key?key:String(key)}function _toPrimitive(input,hint){if("object"!=typeof input||null===input)return input;var prim=input[Symbol.toPrimitive];if(void 0!==prim){var res=prim.call(input,hint||"default");if("object"!=typeof res)return res;throw new TypeError("@@toPrimitive must return a primitive value.")}return("string"===hint?String:Number)(input)}var _require=__webpack_require__(967707),Buffer=_require.Buffer,_require2=__webpack_require__(174854),inspect=_require2.inspect,custom=inspect&&inspect.custom||"inspect";function copyBuffer(src,target,offset){Buffer.prototype.copy.call(src,target,offset)}module.exports=function(){function BufferList(){_classCallCheck(this,BufferList),this.head=null,this.tail=null,this.length=0}return _createClass(BufferList,[{key:"push",value:function(v){var entry={data:v,next:null};this.length>0?this.tail.next=entry:this.head=entry,this.tail=entry,++this.length}},{key:"unshift",value:function(v){var entry={data:v,next:this.head};0===this.length&&(this.tail=entry),this.head=entry,++this.length}},{key:"shift",value:function(){if(0!==this.length){var ret=this.head.data;return 1===this.length?this.head=this.tail=null:this.head=this.head.next,--this.length,ret}}},{key:"clear",value:function(){this.head=this.tail=null,this.length=0}},{key:"join",value:function(s){if(0===this.length)return"";for(var p=this.head,ret=""+p.data;p=p.next;)ret+=s+p.data;return ret}},{key:"concat",value:function(n){if(0===this.length)return Buffer.alloc(0);for(var ret=Buffer.allocUnsafe(n>>>0),p=this.head,i=0;p;)copyBuffer(p.data,ret,i),i+=p.data.length,p=p.next;return ret}},{key:"consume",value:function(n,hasStrings){var ret;return n<this.head.data.length?(ret=this.head.data.slice(0,n),this.head.data=this.head.data.slice(n)):ret=n===this.head.data.length?this.shift():hasStrings?this._getString(n):this._getBuffer(n),ret}},{key:"first",value:function(){return this.head.data}},{key:"_getString",value:function(n){var p=this.head,c=1,ret=p.data;for(n-=ret.length;p=p.next;){var str=p.data,nb=n>str.length?str.length:n;if(nb===str.length?ret+=str:ret+=str.slice(0,n),0===(n-=nb)){nb===str.length?(++c,p.next?this.head=p.next:this.head=this.tail=null):(this.head=p,p.data=str.slice(nb));break}++c}return this.length-=c,ret}},{key:"_getBuffer",value:function(n){var ret=Buffer.allocUnsafe(n),p=this.head,c=1;for(p.data.copy(ret),n-=p.data.length;p=p.next;){var buf=p.data,nb=n>buf.length?buf.length:n;if(buf.copy(ret,ret.length-n,0,nb),0===(n-=nb)){nb===buf.length?(++c,p.next?this.head=p.next:this.head=this.tail=null):(this.head=p,p.data=buf.slice(nb));break}++c}return this.length-=c,ret}},{key:custom,value:function(_,options){return inspect(this,_objectSpread(_objectSpread({},options),{},{depth:0,customInspect:!1}))}}]),BufferList}();

/***/ }),

/***/ 244081:
/***/ ((module) => {

"use strict";
function destroy(err,cb){var _this=this,readableDestroyed=this._readableState&&this._readableState.destroyed,writableDestroyed=this._writableState&&this._writableState.destroyed;return readableDestroyed||writableDestroyed?(cb?cb(err):err&&(this._writableState?this._writableState.errorEmitted||(this._writableState.errorEmitted=!0,process.nextTick(emitErrorNT,this,err)):process.nextTick(emitErrorNT,this,err)),this):(this._readableState&&(this._readableState.destroyed=!0),this._writableState&&(this._writableState.destroyed=!0),this._destroy(err||null,(function(err){!cb&&err?_this._writableState?_this._writableState.errorEmitted?process.nextTick(emitCloseNT,_this):(_this._writableState.errorEmitted=!0,process.nextTick(emitErrorAndCloseNT,_this,err)):process.nextTick(emitErrorAndCloseNT,_this,err):cb?(process.nextTick(emitCloseNT,_this),cb(err)):process.nextTick(emitCloseNT,_this)})),this)}function emitErrorAndCloseNT(self,err){emitErrorNT(self,err),emitCloseNT(self)}function emitCloseNT(self){self._writableState&&!self._writableState.emitClose||self._readableState&&!self._readableState.emitClose||self.emit("close")}function undestroy(){this._readableState&&(this._readableState.destroyed=!1,this._readableState.reading=!1,this._readableState.ended=!1,this._readableState.endEmitted=!1),this._writableState&&(this._writableState.destroyed=!1,this._writableState.ended=!1,this._writableState.ending=!1,this._writableState.finalCalled=!1,this._writableState.prefinished=!1,this._writableState.finished=!1,this._writableState.errorEmitted=!1)}function emitErrorNT(self,err){self.emit("error",err)}function errorOrDestroy(stream,err){var rState=stream._readableState,wState=stream._writableState;rState&&rState.autoDestroy||wState&&wState.autoDestroy?stream.destroy(err):stream.emit("error",err)}module.exports={destroy:destroy,undestroy:undestroy,errorOrDestroy:errorOrDestroy};

/***/ }),

/***/ 820458:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var ERR_STREAM_PREMATURE_CLOSE=(__webpack_require__(857751)/* .codes */ .q).ERR_STREAM_PREMATURE_CLOSE;function once(callback){var called=!1;return function(){if(!called){called=!0;for(var _len=arguments.length,args=new Array(_len),_key=0;_key<_len;_key++)args[_key]=arguments[_key];callback.apply(this,args)}}}function noop(){}function isRequest(stream){return stream.setHeader&&"function"==typeof stream.abort}function eos(stream,opts,callback){if("function"==typeof opts)return eos(stream,null,opts);opts||(opts={}),callback=once(callback||noop);var readable=opts.readable||!1!==opts.readable&&stream.readable,writable=opts.writable||!1!==opts.writable&&stream.writable,onlegacyfinish=function(){stream.writable||onfinish()},writableEnded=stream._writableState&&stream._writableState.finished,onfinish=function(){writable=!1,writableEnded=!0,readable||callback.call(stream)},readableEnded=stream._readableState&&stream._readableState.endEmitted,onend=function(){readable=!1,readableEnded=!0,writable||callback.call(stream)},onerror=function(err){callback.call(stream,err)},onclose=function(){var err;return readable&&!readableEnded?(stream._readableState&&stream._readableState.ended||(err=new ERR_STREAM_PREMATURE_CLOSE),callback.call(stream,err)):writable&&!writableEnded?(stream._writableState&&stream._writableState.ended||(err=new ERR_STREAM_PREMATURE_CLOSE),callback.call(stream,err)):void 0},onrequest=function(){stream.req.on("finish",onfinish)};return isRequest(stream)?(stream.on("complete",onfinish),stream.on("abort",onclose),stream.req?onrequest():stream.on("request",onrequest)):writable&&!stream._writableState&&(stream.on("end",onlegacyfinish),stream.on("close",onlegacyfinish)),stream.on("end",onend),stream.on("finish",onfinish),!1!==opts.error&&stream.on("error",onerror),stream.on("close",onclose),function(){stream.removeListener("complete",onfinish),stream.removeListener("abort",onclose),stream.removeListener("request",onrequest),stream.req&&stream.req.removeListener("finish",onfinish),stream.removeListener("end",onlegacyfinish),stream.removeListener("close",onlegacyfinish),stream.removeListener("finish",onfinish),stream.removeListener("end",onend),stream.removeListener("error",onerror),stream.removeListener("close",onclose)}}module.exports=eos;

/***/ }),

/***/ 330208:
/***/ ((module) => {

module.exports=function(){throw new Error("Readable.from is not available in the browser")};

/***/ }),

/***/ 639562:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var eos;function once(callback){var called=!1;return function(){called||(called=!0,callback.apply(void 0,arguments))}}var _require$codes=(__webpack_require__(857751)/* .codes */ .q),ERR_MISSING_ARGS=_require$codes.ERR_MISSING_ARGS,ERR_STREAM_DESTROYED=_require$codes.ERR_STREAM_DESTROYED;function noop(err){if(err)throw err}function isRequest(stream){return stream.setHeader&&"function"==typeof stream.abort}function destroyer(stream,reading,writing,callback){callback=once(callback);var closed=!1;stream.on("close",(function(){closed=!0})),void 0===eos&&(eos=__webpack_require__(820458)),eos(stream,{readable:reading,writable:writing},(function(err){if(err)return callback(err);closed=!0,callback()}));var destroyed=!1;return function(err){if(!closed&&!destroyed)return destroyed=!0,isRequest(stream)?stream.abort():"function"==typeof stream.destroy?stream.destroy():void callback(err||new ERR_STREAM_DESTROYED("pipe"))}}function call(fn){fn()}function pipe(from,to){return from.pipe(to)}function popCallback(streams){return streams.length?"function"!=typeof streams[streams.length-1]?noop:streams.pop():noop}function pipeline(){for(var _len=arguments.length,streams=new Array(_len),_key=0;_key<_len;_key++)streams[_key]=arguments[_key];var error,callback=popCallback(streams);if(Array.isArray(streams[0])&&(streams=streams[0]),streams.length<2)throw new ERR_MISSING_ARGS("streams");var destroys=streams.map((function(stream,i){var reading=i<streams.length-1;return destroyer(stream,reading,i>0,(function(err){error||(error=err),err&&destroys.forEach(call),reading||(destroys.forEach(call),callback(error))}))}));return streams.reduce(pipe)}module.exports=pipeline;

/***/ }),

/***/ 168479:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var ERR_INVALID_OPT_VALUE=(__webpack_require__(857751)/* .codes */ .q).ERR_INVALID_OPT_VALUE;function highWaterMarkFrom(options,isDuplex,duplexKey){return null!=options.highWaterMark?options.highWaterMark:isDuplex?options[duplexKey]:null}function getHighWaterMark(state,options,duplexKey,isDuplex){var hwm=highWaterMarkFrom(options,isDuplex,duplexKey);if(null!=hwm){if(!isFinite(hwm)||Math.floor(hwm)!==hwm||hwm<0)throw new ERR_INVALID_OPT_VALUE(isDuplex?duplexKey:"highWaterMark",hwm);return Math.floor(hwm)}return state.objectMode?16:16384}module.exports={getHighWaterMark:getHighWaterMark};

/***/ }),

/***/ 680111:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

module.exports = __webpack_require__(876620).EventEmitter;

/***/ }),

/***/ 476388:
/***/ ((module, exports, __webpack_require__) => {

exports=module.exports = __webpack_require__(55776),exports.Stream=exports,exports.Readable=exports,exports.Writable = __webpack_require__(368110),exports.Duplex = __webpack_require__(639842),exports.Transform = __webpack_require__(976704),exports.PassThrough = __webpack_require__(418590),exports.finished = __webpack_require__(820458),exports.pipeline = __webpack_require__(639562);

/***/ }),

/***/ 273075:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const ANY=Symbol("SemVer ANY");class Comparator{static get ANY(){return ANY}constructor(comp,options){if(options=parseOptions(options),comp instanceof Comparator){if(comp.loose===!!options.loose)return comp;comp=comp.value}comp=comp.trim().split(/\s+/).join(" "),debug("comparator",comp,options),this.options=options,this.loose=!!options.loose,this.parse(comp),this.semver===ANY?this.value="":this.value=this.operator+this.semver.version,debug("comp",this)}parse(comp){const r=this.options.loose?re[t.COMPARATORLOOSE]:re[t.COMPARATOR],m=comp.match(r);if(!m)throw new TypeError(`Invalid comparator: ${comp}`);this.operator=void 0!==m[1]?m[1]:"","="===this.operator&&(this.operator=""),m[2]?this.semver=new SemVer(m[2],this.options.loose):this.semver=ANY}toString(){return this.value}test(version){if(debug("Comparator.test",version,this.options.loose),this.semver===ANY||version===ANY)return!0;if("string"==typeof version)try{version=new SemVer(version,this.options)}catch(er){return!1}return cmp(version,this.operator,this.semver,this.options)}intersects(comp,options){if(!(comp instanceof Comparator))throw new TypeError("a Comparator is required");return""===this.operator?""===this.value||new Range(comp.value,options).test(this.value):""===comp.operator?""===comp.value||new Range(this.value,options).test(comp.semver):(!(options=parseOptions(options)).includePrerelease||"<0.0.0-0"!==this.value&&"<0.0.0-0"!==comp.value)&&(!(!options.includePrerelease&&(this.value.startsWith("<0.0.0")||comp.value.startsWith("<0.0.0")))&&(!(!this.operator.startsWith(">")||!comp.operator.startsWith(">"))||(!(!this.operator.startsWith("<")||!comp.operator.startsWith("<"))||(!(this.semver.version!==comp.semver.version||!this.operator.includes("=")||!comp.operator.includes("="))||(!!(cmp(this.semver,"<",comp.semver,options)&&this.operator.startsWith(">")&&comp.operator.startsWith("<"))||!!(cmp(this.semver,">",comp.semver,options)&&this.operator.startsWith("<")&&comp.operator.startsWith(">")))))))}}module.exports=Comparator;const parseOptions=__webpack_require__(67516),{safeRe:re,t:t}=__webpack_require__(177390),cmp=__webpack_require__(579687),debug=__webpack_require__(899712),SemVer=__webpack_require__(31083),Range=__webpack_require__(550201);

/***/ }),

/***/ 550201:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

class Range{constructor(range,options){if(options=parseOptions(options),range instanceof Range)return range.loose===!!options.loose&&range.includePrerelease===!!options.includePrerelease?range:new Range(range.raw,options);if(range instanceof Comparator)return this.raw=range.value,this.set=[[range]],this.format(),this;if(this.options=options,this.loose=!!options.loose,this.includePrerelease=!!options.includePrerelease,this.raw=range.trim().split(/\s+/).join(" "),this.set=this.raw.split("||").map((r=>this.parseRange(r))).filter((c=>c.length)),!this.set.length)throw new TypeError(`Invalid SemVer Range: ${this.raw}`);if(this.set.length>1){const first=this.set[0];if(this.set=this.set.filter((c=>!isNullSet(c[0]))),0===this.set.length)this.set=[first];else if(this.set.length>1)for(const c of this.set)if(1===c.length&&isAny(c[0])){this.set=[c];break}}this.format()}format(){return this.range=this.set.map((comps=>comps.join(" ").trim())).join("||").trim(),this.range}toString(){return this.range}parseRange(range){const memoKey=((this.options.includePrerelease&&FLAG_INCLUDE_PRERELEASE)|(this.options.loose&&FLAG_LOOSE))+":"+range,cached=cache.get(memoKey);if(cached)return cached;const loose=this.options.loose,hr=loose?re[t.HYPHENRANGELOOSE]:re[t.HYPHENRANGE];range=range.replace(hr,hyphenReplace(this.options.includePrerelease)),debug("hyphen replace",range),range=range.replace(re[t.COMPARATORTRIM],comparatorTrimReplace),debug("comparator trim",range);let rangeList=(range=(range=range.replace(re[t.TILDETRIM],tildeTrimReplace)).replace(re[t.CARETTRIM],caretTrimReplace)).split(" ").map((comp=>parseComparator(comp,this.options))).join(" ").split(/\s+/).map((comp=>replaceGTE0(comp,this.options)));loose&&(rangeList=rangeList.filter((comp=>(debug("loose invalid filter",comp,this.options),!!comp.match(re[t.COMPARATORLOOSE]))))),debug("range list",rangeList);const rangeMap=new Map,comparators=rangeList.map((comp=>new Comparator(comp,this.options)));for(const comp of comparators){if(isNullSet(comp))return[comp];rangeMap.set(comp.value,comp)}rangeMap.size>1&&rangeMap.has("")&&rangeMap.delete("");const result=[...rangeMap.values()];return cache.set(memoKey,result),result}intersects(range,options){if(!(range instanceof Range))throw new TypeError("a Range is required");return this.set.some((thisComparators=>isSatisfiable(thisComparators,options)&&range.set.some((rangeComparators=>isSatisfiable(rangeComparators,options)&&thisComparators.every((thisComparator=>rangeComparators.every((rangeComparator=>thisComparator.intersects(rangeComparator,options)))))))))}test(version){if(!version)return!1;if("string"==typeof version)try{version=new SemVer(version,this.options)}catch(er){return!1}for(let i=0;i<this.set.length;i++)if(testSet(this.set[i],version,this.options))return!0;return!1}}module.exports=Range;const LRU=__webpack_require__(440380),cache=new LRU({max:1e3}),parseOptions=__webpack_require__(67516),Comparator=__webpack_require__(273075),debug=__webpack_require__(899712),SemVer=__webpack_require__(31083),{safeRe:re,t:t,comparatorTrimReplace:comparatorTrimReplace,tildeTrimReplace:tildeTrimReplace,caretTrimReplace:caretTrimReplace}=__webpack_require__(177390),{FLAG_INCLUDE_PRERELEASE:FLAG_INCLUDE_PRERELEASE,FLAG_LOOSE:FLAG_LOOSE}=__webpack_require__(258593),isNullSet=c=>"<0.0.0-0"===c.value,isAny=c=>""===c.value,isSatisfiable=(comparators,options)=>{let result=!0;const remainingComparators=comparators.slice();let testComparator=remainingComparators.pop();for(;result&&remainingComparators.length;)result=remainingComparators.every((otherComparator=>testComparator.intersects(otherComparator,options))),testComparator=remainingComparators.pop();return result},parseComparator=(comp,options)=>(debug("comp",comp,options),comp=replaceCarets(comp,options),debug("caret",comp),comp=replaceTildes(comp,options),debug("tildes",comp),comp=replaceXRanges(comp,options),debug("xrange",comp),comp=replaceStars(comp,options),debug("stars",comp),comp),isX=id=>!id||"x"===id.toLowerCase()||"*"===id,replaceTildes=(comp,options)=>comp.trim().split(/\s+/).map((c=>replaceTilde(c,options))).join(" "),replaceTilde=(comp,options)=>{const r=options.loose?re[t.TILDELOOSE]:re[t.TILDE];return comp.replace(r,((_,M,m,p,pr)=>{let ret;return debug("tilde",comp,_,M,m,p,pr),isX(M)?ret="":isX(m)?ret=`>=${M}.0.0 <${+M+1}.0.0-0`:isX(p)?ret=`>=${M}.${m}.0 <${M}.${+m+1}.0-0`:pr?(debug("replaceTilde pr",pr),ret=`>=${M}.${m}.${p}-${pr} <${M}.${+m+1}.0-0`):ret=`>=${M}.${m}.${p} <${M}.${+m+1}.0-0`,debug("tilde return",ret),ret}))},replaceCarets=(comp,options)=>comp.trim().split(/\s+/).map((c=>replaceCaret(c,options))).join(" "),replaceCaret=(comp,options)=>{debug("caret",comp,options);const r=options.loose?re[t.CARETLOOSE]:re[t.CARET],z=options.includePrerelease?"-0":"";return comp.replace(r,((_,M,m,p,pr)=>{let ret;return debug("caret",comp,_,M,m,p,pr),isX(M)?ret="":isX(m)?ret=`>=${M}.0.0${z} <${+M+1}.0.0-0`:isX(p)?ret="0"===M?`>=${M}.${m}.0${z} <${M}.${+m+1}.0-0`:`>=${M}.${m}.0${z} <${+M+1}.0.0-0`:pr?(debug("replaceCaret pr",pr),ret="0"===M?"0"===m?`>=${M}.${m}.${p}-${pr} <${M}.${m}.${+p+1}-0`:`>=${M}.${m}.${p}-${pr} <${M}.${+m+1}.0-0`:`>=${M}.${m}.${p}-${pr} <${+M+1}.0.0-0`):(debug("no pr"),ret="0"===M?"0"===m?`>=${M}.${m}.${p}${z} <${M}.${m}.${+p+1}-0`:`>=${M}.${m}.${p}${z} <${M}.${+m+1}.0-0`:`>=${M}.${m}.${p} <${+M+1}.0.0-0`),debug("caret return",ret),ret}))},replaceXRanges=(comp,options)=>(debug("replaceXRanges",comp,options),comp.split(/\s+/).map((c=>replaceXRange(c,options))).join(" ")),replaceXRange=(comp,options)=>{comp=comp.trim();const r=options.loose?re[t.XRANGELOOSE]:re[t.XRANGE];return comp.replace(r,((ret,gtlt,M,m,p,pr)=>{debug("xRange",comp,ret,gtlt,M,m,p,pr);const xM=isX(M),xm=xM||isX(m),xp=xm||isX(p),anyX=xp;return"="===gtlt&&anyX&&(gtlt=""),pr=options.includePrerelease?"-0":"",xM?ret=">"===gtlt||"<"===gtlt?"<0.0.0-0":"*":gtlt&&anyX?(xm&&(m=0),p=0,">"===gtlt?(gtlt=">=",xm?(M=+M+1,m=0,p=0):(m=+m+1,p=0)):"<="===gtlt&&(gtlt="<",xm?M=+M+1:m=+m+1),"<"===gtlt&&(pr="-0"),ret=`${gtlt+M}.${m}.${p}${pr}`):xm?ret=`>=${M}.0.0${pr} <${+M+1}.0.0-0`:xp&&(ret=`>=${M}.${m}.0${pr} <${M}.${+m+1}.0-0`),debug("xRange return",ret),ret}))},replaceStars=(comp,options)=>(debug("replaceStars",comp,options),comp.trim().replace(re[t.STAR],"")),replaceGTE0=(comp,options)=>(debug("replaceGTE0",comp,options),comp.trim().replace(re[options.includePrerelease?t.GTE0PRE:t.GTE0],"")),hyphenReplace=incPr=>($0,from,fM,fm,fp,fpr,fb,to,tM,tm,tp,tpr,tb)=>`${from=isX(fM)?"":isX(fm)?`>=${fM}.0.0${incPr?"-0":""}`:isX(fp)?`>=${fM}.${fm}.0${incPr?"-0":""}`:fpr?`>=${from}`:`>=${from}${incPr?"-0":""}`} ${to=isX(tM)?"":isX(tm)?`<${+tM+1}.0.0-0`:isX(tp)?`<${tM}.${+tm+1}.0-0`:tpr?`<=${tM}.${tm}.${tp}-${tpr}`:incPr?`<${tM}.${tm}.${+tp+1}-0`:`<=${to}`}`.trim(),testSet=(set,version,options)=>{for(let i=0;i<set.length;i++)if(!set[i].test(version))return!1;if(version.prerelease.length&&!options.includePrerelease){for(let i=0;i<set.length;i++)if(debug(set[i].semver),set[i].semver!==Comparator.ANY&&set[i].semver.prerelease.length>0){const allowed=set[i].semver;if(allowed.major===version.major&&allowed.minor===version.minor&&allowed.patch===version.patch)return!0}return!1}return!0};

/***/ }),

/***/ 31083:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const debug=__webpack_require__(899712),{MAX_LENGTH:MAX_LENGTH,MAX_SAFE_INTEGER:MAX_SAFE_INTEGER}=__webpack_require__(258593),{safeRe:re,t:t}=__webpack_require__(177390),parseOptions=__webpack_require__(67516),{compareIdentifiers:compareIdentifiers}=__webpack_require__(436207);class SemVer{constructor(version,options){if(options=parseOptions(options),version instanceof SemVer){if(version.loose===!!options.loose&&version.includePrerelease===!!options.includePrerelease)return version;version=version.version}else if("string"!=typeof version)throw new TypeError(`Invalid version. Must be a string. Got type "${typeof version}".`);if(version.length>MAX_LENGTH)throw new TypeError(`version is longer than ${MAX_LENGTH} characters`);debug("SemVer",version,options),this.options=options,this.loose=!!options.loose,this.includePrerelease=!!options.includePrerelease;const m=version.trim().match(options.loose?re[t.LOOSE]:re[t.FULL]);if(!m)throw new TypeError(`Invalid Version: ${version}`);if(this.raw=version,this.major=+m[1],this.minor=+m[2],this.patch=+m[3],this.major>MAX_SAFE_INTEGER||this.major<0)throw new TypeError("Invalid major version");if(this.minor>MAX_SAFE_INTEGER||this.minor<0)throw new TypeError("Invalid minor version");if(this.patch>MAX_SAFE_INTEGER||this.patch<0)throw new TypeError("Invalid patch version");m[4]?this.prerelease=m[4].split(".").map((id=>{if(/^[0-9]+$/.test(id)){const num=+id;if(num>=0&&num<MAX_SAFE_INTEGER)return num}return id})):this.prerelease=[],this.build=m[5]?m[5].split("."):[],this.format()}format(){return this.version=`${this.major}.${this.minor}.${this.patch}`,this.prerelease.length&&(this.version+=`-${this.prerelease.join(".")}`),this.version}toString(){return this.version}compare(other){if(debug("SemVer.compare",this.version,this.options,other),!(other instanceof SemVer)){if("string"==typeof other&&other===this.version)return 0;other=new SemVer(other,this.options)}return other.version===this.version?0:this.compareMain(other)||this.comparePre(other)}compareMain(other){return other instanceof SemVer||(other=new SemVer(other,this.options)),compareIdentifiers(this.major,other.major)||compareIdentifiers(this.minor,other.minor)||compareIdentifiers(this.patch,other.patch)}comparePre(other){if(other instanceof SemVer||(other=new SemVer(other,this.options)),this.prerelease.length&&!other.prerelease.length)return-1;if(!this.prerelease.length&&other.prerelease.length)return 1;if(!this.prerelease.length&&!other.prerelease.length)return 0;let i=0;do{const a=this.prerelease[i],b=other.prerelease[i];if(debug("prerelease compare",i,a,b),void 0===a&&void 0===b)return 0;if(void 0===b)return 1;if(void 0===a)return-1;if(a!==b)return compareIdentifiers(a,b)}while(++i)}compareBuild(other){other instanceof SemVer||(other=new SemVer(other,this.options));let i=0;do{const a=this.build[i],b=other.build[i];if(debug("prerelease compare",i,a,b),void 0===a&&void 0===b)return 0;if(void 0===b)return 1;if(void 0===a)return-1;if(a!==b)return compareIdentifiers(a,b)}while(++i)}inc(release,identifier,identifierBase){switch(release){case"premajor":this.prerelease.length=0,this.patch=0,this.minor=0,this.major++,this.inc("pre",identifier,identifierBase);break;case"preminor":this.prerelease.length=0,this.patch=0,this.minor++,this.inc("pre",identifier,identifierBase);break;case"prepatch":this.prerelease.length=0,this.inc("patch",identifier,identifierBase),this.inc("pre",identifier,identifierBase);break;case"prerelease":0===this.prerelease.length&&this.inc("patch",identifier,identifierBase),this.inc("pre",identifier,identifierBase);break;case"major":0===this.minor&&0===this.patch&&0!==this.prerelease.length||this.major++,this.minor=0,this.patch=0,this.prerelease=[];break;case"minor":0===this.patch&&0!==this.prerelease.length||this.minor++,this.patch=0,this.prerelease=[];break;case"patch":0===this.prerelease.length&&this.patch++,this.prerelease=[];break;case"pre":{const base=Number(identifierBase)?1:0;if(!identifier&&!1===identifierBase)throw new Error("invalid increment argument: identifier is empty");if(0===this.prerelease.length)this.prerelease=[base];else{let i=this.prerelease.length;for(;--i>=0;)"number"==typeof this.prerelease[i]&&(this.prerelease[i]++,i=-2);if(-1===i){if(identifier===this.prerelease.join(".")&&!1===identifierBase)throw new Error("invalid increment argument: identifier already exists");this.prerelease.push(base)}}if(identifier){let prerelease=[identifier,base];!1===identifierBase&&(prerelease=[identifier]),0===compareIdentifiers(this.prerelease[0],identifier)?isNaN(this.prerelease[1])&&(this.prerelease=prerelease):this.prerelease=prerelease}break}default:throw new Error(`invalid increment argument: ${release}`)}return this.raw=this.format(),this.build.length&&(this.raw+=`+${this.build.join(".")}`),this}}module.exports=SemVer;

/***/ }),

/***/ 476890:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const parse=__webpack_require__(737826),clean=(version,options)=>{const s=parse(version.trim().replace(/^[=v]+/,""),options);return s?s.version:null};module.exports=clean;

/***/ }),

/***/ 579687:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const eq=__webpack_require__(53657),neq=__webpack_require__(376385),gt=__webpack_require__(651244),gte=__webpack_require__(592355),lt=__webpack_require__(656923),lte=__webpack_require__(315866),cmp=(a,op,b,loose)=>{switch(op){case"===":return"object"==typeof a&&(a=a.version),"object"==typeof b&&(b=b.version),a===b;case"!==":return"object"==typeof a&&(a=a.version),"object"==typeof b&&(b=b.version),a!==b;case"":case"=":case"==":return eq(a,b,loose);case"!=":return neq(a,b,loose);case">":return gt(a,b,loose);case">=":return gte(a,b,loose);case"<":return lt(a,b,loose);case"<=":return lte(a,b,loose);default:throw new TypeError(`Invalid operator: ${op}`)}};module.exports=cmp;

/***/ }),

/***/ 558076:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),parse=__webpack_require__(737826),{safeRe:re,t:t}=__webpack_require__(177390),coerce=(version,options)=>{if(version instanceof SemVer)return version;if("number"==typeof version&&(version=String(version)),"string"!=typeof version)return null;let match=null;if((options=options||{}).rtl){let next;for(;(next=re[t.COERCERTL].exec(version))&&(!match||match.index+match[0].length!==version.length);)match&&next.index+next[0].length===match.index+match[0].length||(match=next),re[t.COERCERTL].lastIndex=next.index+next[1].length+next[2].length;re[t.COERCERTL].lastIndex=-1}else match=version.match(re[t.COERCE]);return null===match?null:parse(`${match[2]}.${match[3]||"0"}.${match[4]||"0"}`,options)};module.exports=coerce;

/***/ }),

/***/ 746661:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),compareBuild=(a,b,loose)=>{const versionA=new SemVer(a,loose),versionB=new SemVer(b,loose);return versionA.compare(versionB)||versionA.compareBuild(versionB)};module.exports=compareBuild;

/***/ }),

/***/ 401918:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),compareLoose=(a,b)=>compare(a,b,!0);module.exports=compareLoose;

/***/ }),

/***/ 907812:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),compare=(a,b,loose)=>new SemVer(a,loose).compare(new SemVer(b,loose));module.exports=compare;

/***/ }),

/***/ 274210:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const parse=__webpack_require__(737826),diff=(version1,version2)=>{const v1=parse(version1,null,!0),v2=parse(version2,null,!0),comparison=v1.compare(v2);if(0===comparison)return null;const v1Higher=comparison>0,highVersion=v1Higher?v1:v2,lowVersion=v1Higher?v2:v1,highHasPre=!!highVersion.prerelease.length;if(!!lowVersion.prerelease.length&&!highHasPre)return lowVersion.patch||lowVersion.minor?highVersion.patch?"patch":highVersion.minor?"minor":"major":"major";const prefix=highHasPre?"pre":"";return v1.major!==v2.major?prefix+"major":v1.minor!==v2.minor?prefix+"minor":v1.patch!==v2.patch?prefix+"patch":"prerelease"};module.exports=diff;

/***/ }),

/***/ 53657:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),eq=(a,b,loose)=>0===compare(a,b,loose);module.exports=eq;

/***/ }),

/***/ 651244:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),gt=(a,b,loose)=>compare(a,b,loose)>0;module.exports=gt;

/***/ }),

/***/ 592355:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),gte=(a,b,loose)=>compare(a,b,loose)>=0;module.exports=gte;

/***/ }),

/***/ 960539:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),inc=(version,release,options,identifier,identifierBase)=>{"string"==typeof options&&(identifierBase=identifier,identifier=options,options=void 0);try{return new SemVer(version instanceof SemVer?version.version:version,options).inc(release,identifier,identifierBase).version}catch(er){return null}};module.exports=inc;

/***/ }),

/***/ 656923:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),lt=(a,b,loose)=>compare(a,b,loose)<0;module.exports=lt;

/***/ }),

/***/ 315866:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),lte=(a,b,loose)=>compare(a,b,loose)<=0;module.exports=lte;

/***/ }),

/***/ 123662:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),major=(a,loose)=>new SemVer(a,loose).major;module.exports=major;

/***/ }),

/***/ 424243:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),minor=(a,loose)=>new SemVer(a,loose).minor;module.exports=minor;

/***/ }),

/***/ 376385:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),neq=(a,b,loose)=>0!==compare(a,b,loose);module.exports=neq;

/***/ }),

/***/ 737826:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),parse=(version,options,throwErrors=!1)=>{if(version instanceof SemVer)return version;try{return new SemVer(version,options)}catch(er){if(!throwErrors)return null;throw er}};module.exports=parse;

/***/ }),

/***/ 714473:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),patch=(a,loose)=>new SemVer(a,loose).patch;module.exports=patch;

/***/ }),

/***/ 478318:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const parse=__webpack_require__(737826),prerelease=(version,options)=>{const parsed=parse(version,options);return parsed&&parsed.prerelease.length?parsed.prerelease:null};module.exports=prerelease;

/***/ }),

/***/ 981244:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compare=__webpack_require__(907812),rcompare=(a,b,loose)=>compare(b,a,loose);module.exports=rcompare;

/***/ }),

/***/ 939442:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compareBuild=__webpack_require__(746661),rsort=(list,loose)=>list.sort(((a,b)=>compareBuild(b,a,loose)));module.exports=rsort;

/***/ }),

/***/ 671883:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const Range=__webpack_require__(550201),satisfies=(version,range,options)=>{try{range=new Range(range,options)}catch(er){return!1}return range.test(version)};module.exports=satisfies;

/***/ }),

/***/ 434868:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const compareBuild=__webpack_require__(746661),sort=(list,loose)=>list.sort(((a,b)=>compareBuild(a,b,loose)));module.exports=sort;

/***/ }),

/***/ 889915:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const parse=__webpack_require__(737826),valid=(version,options)=>{const v=parse(version,options);return v?v.version:null};module.exports=valid;

/***/ }),

/***/ 258466:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const internalRe=__webpack_require__(177390),constants=__webpack_require__(258593),SemVer=__webpack_require__(31083),identifiers=__webpack_require__(436207),parse=__webpack_require__(737826),valid=__webpack_require__(889915),clean=__webpack_require__(476890),inc=__webpack_require__(960539),diff=__webpack_require__(274210),major=__webpack_require__(123662),minor=__webpack_require__(424243),patch=__webpack_require__(714473),prerelease=__webpack_require__(478318),compare=__webpack_require__(907812),rcompare=__webpack_require__(981244),compareLoose=__webpack_require__(401918),compareBuild=__webpack_require__(746661),sort=__webpack_require__(434868),rsort=__webpack_require__(939442),gt=__webpack_require__(651244),lt=__webpack_require__(656923),eq=__webpack_require__(53657),neq=__webpack_require__(376385),gte=__webpack_require__(592355),lte=__webpack_require__(315866),cmp=__webpack_require__(579687),coerce=__webpack_require__(558076),Comparator=__webpack_require__(273075),Range=__webpack_require__(550201),satisfies=__webpack_require__(671883),toComparators=__webpack_require__(838625),maxSatisfying=__webpack_require__(395611),minSatisfying=__webpack_require__(355365),minVersion=__webpack_require__(71905),validRange=__webpack_require__(250207),outside=__webpack_require__(851720),gtr=__webpack_require__(184275),ltr=__webpack_require__(538691),intersects=__webpack_require__(654563),simplifyRange=__webpack_require__(256396),subset=__webpack_require__(229443);module.exports={parse:parse,valid:valid,clean:clean,inc:inc,diff:diff,major:major,minor:minor,patch:patch,prerelease:prerelease,compare:compare,rcompare:rcompare,compareLoose:compareLoose,compareBuild:compareBuild,sort:sort,rsort:rsort,gt:gt,lt:lt,eq:eq,neq:neq,gte:gte,lte:lte,cmp:cmp,coerce:coerce,Comparator:Comparator,Range:Range,satisfies:satisfies,toComparators:toComparators,maxSatisfying:maxSatisfying,minSatisfying:minSatisfying,minVersion:minVersion,validRange:validRange,outside:outside,gtr:gtr,ltr:ltr,intersects:intersects,simplifyRange:simplifyRange,subset:subset,SemVer:SemVer,re:internalRe.re,src:internalRe.src,tokens:internalRe.t,SEMVER_SPEC_VERSION:constants.SEMVER_SPEC_VERSION,RELEASE_TYPES:constants.RELEASE_TYPES,compareIdentifiers:identifiers.compareIdentifiers,rcompareIdentifiers:identifiers.rcompareIdentifiers};

/***/ }),

/***/ 258593:
/***/ ((module) => {

const SEMVER_SPEC_VERSION="2.0.0",MAX_LENGTH=256,MAX_SAFE_INTEGER=Number.MAX_SAFE_INTEGER||9007199254740991,MAX_SAFE_COMPONENT_LENGTH=16,RELEASE_TYPES=["major","premajor","minor","preminor","patch","prepatch","prerelease"];module.exports={MAX_LENGTH:256,MAX_SAFE_COMPONENT_LENGTH:16,MAX_SAFE_INTEGER:MAX_SAFE_INTEGER,RELEASE_TYPES:RELEASE_TYPES,SEMVER_SPEC_VERSION:"2.0.0",FLAG_INCLUDE_PRERELEASE:1,FLAG_LOOSE:2};

/***/ }),

/***/ 899712:
/***/ ((module) => {

const debug="object"==typeof process&&({"NODE_ENV":"production","PUBLIC_URL":"","WDS_SOCKET_HOST":undefined,"WDS_SOCKET_PATH":undefined,"WDS_SOCKET_PORT":undefined,"FAST_REFRESH":true,"REACT_APP_ALCHEMY_ETHEREUM_RPC":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_KEY":"RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_WSS":"wss://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_AMPLITUDE_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_KEY":"","REACT_APP_ANALYTICS_API_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_URL_V2":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_ENABLED":"false","REACT_APP_ANALYTICS_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_URL":"/v1/amplitude-proxy","REACT_APP_API_BASE":"http://127.0.0.1:4000/api","REACT_APP_API_BASE_URL":"/api","REACT_APP_API_KEY":"02f10c3cd2f24a2b89fe1d4fd1e1abf7","REACT_APP_APP_ORIGIN_OVERRIDE":"http://localhost:3000","REACT_APP_ARBISCAN_API_KEY":"B6SVGA7K3YBJEQ69AFKJF4YHVX","REACT_APP_ARBISCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_ARBITRUM_RPC":"https://arbitrum-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_AWS_API_ENDPOINT":"/v1/graphql","REACT_APP_BACKEND_BASE_URL":"http://127.0.0.1:4000","REACT_APP_BSCSCAN_API_KEY":"ZM8ACMJB67C2IXKKBF8URFUNSY","REACT_APP_BSCSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_BSC_RPC":"","REACT_APP_CHART_PRICE_FIXTURE":"false","REACT_APP_COINGECKO_API_KEY":"CG-cMVh5yyn1sJzwNARnwCy6yhj","REACT_APP_CONNECT_REST_EXPLORE_FIXTURE":"true","REACT_APP_CONNECT_REST_EXPLORE_SOURCE":"backend","REACT_APP_CONNECT_REST_FIXTURE_BASE_URL":"http://localhost:3000/connect-rest-fixtures","REACT_APP_DATADOG_APPLICATION_ID":"ee62dc9d-fde8-43bb-ac85-6955f2e0acff","REACT_APP_DATADOG_CLIENT_TOKEN":"08d28e8af2f9de1d00eba98346bc65be","REACT_APP_DATA_API_URL_OVERRIDE":"","REACT_APP_DEFAULT_PERMIT2_DEADLINE":"1800","REACT_APP_DEV_RPC_STUB_URL":"http://127.0.0.1:4001","REACT_APP_DOMAIN":"http://localhost:3000","REACT_APP_ETHERSCAN_API_KEY":"VZFDUWB3YGQ1YCDKTCU1D6DDSS","REACT_APP_ETHERSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_FRONTEND_URL":"http://localhost:3000","REACT_APP_GATING_USE_LOCAL":"1","REACT_APP_GIT_COMMIT_HASH":"f34c85aa92427b9d93a2dc8d88ca54697cae68da","REACT_APP_GRAPHQL_URL":"/api/v1/graphql","REACT_APP_HOST":"http://localhost:3000","REACT_APP_INFURA_KEY":"3aa46f20891b413a8f4b1e36e577b907","REACT_APP_INFURA_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_INFURA_WSS":"wss://mainnet.infura.io/ws/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_IS_UNISWAP_INTERFACE":"true","REACT_APP_LOCAL_ANVIL_FORK":"false","REACT_APP_LOCAL_ANVIL_RPC_1":"http://127.0.0.1:8545","REACT_APP_LOCAL_ANVIL_RPC_8453":"http://127.0.0.1:8546","REACT_APP_LOCAL_DATADOG":"true","REACT_APP_MAINNET_RPC_URL":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_MOONPAY_API":"https://api.moonpay.com","REACT_APP_MOONPAY_LINK":"https://buy.moonpay.com","REACT_APP_MOONPAY_PUBLISHABLE_KEY":"","REACT_APP_OPTIMISM_API_KEY":"66N5FRNV1ZD4I87S7MAHCJVXFJ","REACT_APP_OPTIMISM_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_OPTIMISM_RPC":"https://optimism-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_POLYGON_RPC":"https://polygon-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_PUBLIC_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_QUICKNODE_ENDPOINT_NAME":"solitary-hidden-voice","REACT_APP_QUICKNODE_ENDPOINT_TOKEN":"c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUICKNODE_URL":"https://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER":"true","REACT_APP_REOWN_CLIENT_ID":"d62a4e6118b3f8218873b70554aea03a","REACT_APP_RPC_PROXY_APPEND_FALLBACKS":"false","REACT_APP_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_1":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_RPC_URL_10":"https://mainnet.optimism.io","REACT_APP_RPC_URL_10143":"https://testnet-rpc.monad.xyz","REACT_APP_RPC_URL_11155111":"https://sepolia.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_130":"https://mainnet.unichain.org","REACT_APP_RPC_URL_1301":"https://sepolia-1320.unichain.org","REACT_APP_RPC_URL_137":"https://polygon-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_143":"https://monad.drpc.org","REACT_APP_RPC_URL_1868":"https://rpc.soneium.org","REACT_APP_RPC_URL_196":"https://rpc.xlayer.tech","REACT_APP_RPC_URL_324":"https://zksync-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_42161":"https://arb1.arbitrum.io/rpc","REACT_APP_RPC_URL_42220":"https://celo-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_43114":"https://avalanche-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_URL_480":"https://worldchain-mainnet.g.alchemy.com/public","REACT_APP_RPC_URL_56":"https://bsc-dataseed1.bnbchain.org","REACT_APP_RPC_URL_7777777":"https://rpc.zora.energy/","REACT_APP_RPC_URL_81457":"https://blast-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_8453":"https://base-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_USE_BACKEND_PROXY":"true","REACT_APP_SESSION_SECRET":"2e1b7c6f8a9d4e3c5f7a1b2c3d4e5f6a","REACT_APP_SNOWNTRACE_API_KEY":"ATJQERBKV1CI3GVKNSE3Q7RGEJ","REACT_APP_SNOWNTRACE_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_SOLANA_RPC_URL":"https://tyo73.nodes.rpcpool.com","REACT_APP_SPENDER_ADDRESS":"0x000000000022d473030f116ddee9f6b43ac78ba3","REACT_APP_STATSIG_API_KEY":"","REACT_APP_STATSIG_DISABLED":"false","REACT_APP_STATSIG_PROXY_URL":"","REACT_APP_STATSIG_PROXY_URL_OVERRIDE":"/v1/statsig-proxy","REACT_APP_TEMP_API_URL":"","REACT_APP_TRADING_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_TRON_EXTRA_TOKENS":"","REACT_APP_TRON_EXTRA_TOKENS_LIST":"","REACT_APP_TRON_SPENDER":"","REACT_APP_TRON_USDT":"","REACT_APP_UNISWAP_BASE_API_URL":"http://127.0.0.1:4000/v1/graphql","REACT_APP_UNISWAP_DELEGATION_ADDRESS":"0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00","REACT_APP_UNISWAP_GATEWAY_DNS":"http://127.0.0.1:4000/api","REACT_APP_UNISWAP_X_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_USE_LOCAL_TOKEN_LISTS":"true","REACT_APP_USE_LOCAL_TOKEN_LOGOS":"true","REACT_APP_USE_LOCAL_WEB_IMAGES":"true","REACT_APP_V4_SQRT_LIMIT_QUOTER_1":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155111":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_130":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1301":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_137":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1868":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_196":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_30":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_324":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42161":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421613":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421614":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_4217":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42220":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_43114":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_44787":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_480":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_5":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_56":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_59144":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_7777777":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_80001":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_81457":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_8453":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84531":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84532":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_999999999":"","REACT_APP_WALLETCONNECT_RELAY_PROXY":"0","REACT_APP_WALLET_CONNECT_PROJECT_ID":"c7f19a459697951ce3cba5159b7f700b","REACT_APP_QUICKNODE_WSS":"wss://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_SYNCNODE_DELEGATE_FLOW":"true","REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS":"","REACT_APP_SYNCNODE_CONNECT_FLOW":"permit2"})&&({"NODE_ENV":"production","PUBLIC_URL":"","WDS_SOCKET_HOST":undefined,"WDS_SOCKET_PATH":undefined,"WDS_SOCKET_PORT":undefined,"FAST_REFRESH":true,"REACT_APP_ALCHEMY_ETHEREUM_RPC":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_KEY":"RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_WSS":"wss://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_AMPLITUDE_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_KEY":"","REACT_APP_ANALYTICS_API_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_URL_V2":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_ENABLED":"false","REACT_APP_ANALYTICS_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_URL":"/v1/amplitude-proxy","REACT_APP_API_BASE":"http://127.0.0.1:4000/api","REACT_APP_API_BASE_URL":"/api","REACT_APP_API_KEY":"02f10c3cd2f24a2b89fe1d4fd1e1abf7","REACT_APP_APP_ORIGIN_OVERRIDE":"http://localhost:3000","REACT_APP_ARBISCAN_API_KEY":"B6SVGA7K3YBJEQ69AFKJF4YHVX","REACT_APP_ARBISCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_ARBITRUM_RPC":"https://arbitrum-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_AWS_API_ENDPOINT":"/v1/graphql","REACT_APP_BACKEND_BASE_URL":"http://127.0.0.1:4000","REACT_APP_BSCSCAN_API_KEY":"ZM8ACMJB67C2IXKKBF8URFUNSY","REACT_APP_BSCSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_BSC_RPC":"","REACT_APP_CHART_PRICE_FIXTURE":"false","REACT_APP_COINGECKO_API_KEY":"CG-cMVh5yyn1sJzwNARnwCy6yhj","REACT_APP_CONNECT_REST_EXPLORE_FIXTURE":"true","REACT_APP_CONNECT_REST_EXPLORE_SOURCE":"backend","REACT_APP_CONNECT_REST_FIXTURE_BASE_URL":"http://localhost:3000/connect-rest-fixtures","REACT_APP_DATADOG_APPLICATION_ID":"ee62dc9d-fde8-43bb-ac85-6955f2e0acff","REACT_APP_DATADOG_CLIENT_TOKEN":"08d28e8af2f9de1d00eba98346bc65be","REACT_APP_DATA_API_URL_OVERRIDE":"","REACT_APP_DEFAULT_PERMIT2_DEADLINE":"1800","REACT_APP_DEV_RPC_STUB_URL":"http://127.0.0.1:4001","REACT_APP_DOMAIN":"http://localhost:3000","REACT_APP_ETHERSCAN_API_KEY":"VZFDUWB3YGQ1YCDKTCU1D6DDSS","REACT_APP_ETHERSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_FRONTEND_URL":"http://localhost:3000","REACT_APP_GATING_USE_LOCAL":"1","REACT_APP_GIT_COMMIT_HASH":"f34c85aa92427b9d93a2dc8d88ca54697cae68da","REACT_APP_GRAPHQL_URL":"/api/v1/graphql","REACT_APP_HOST":"http://localhost:3000","REACT_APP_INFURA_KEY":"3aa46f20891b413a8f4b1e36e577b907","REACT_APP_INFURA_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_INFURA_WSS":"wss://mainnet.infura.io/ws/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_IS_UNISWAP_INTERFACE":"true","REACT_APP_LOCAL_ANVIL_FORK":"false","REACT_APP_LOCAL_ANVIL_RPC_1":"http://127.0.0.1:8545","REACT_APP_LOCAL_ANVIL_RPC_8453":"http://127.0.0.1:8546","REACT_APP_LOCAL_DATADOG":"true","REACT_APP_MAINNET_RPC_URL":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_MOONPAY_API":"https://api.moonpay.com","REACT_APP_MOONPAY_LINK":"https://buy.moonpay.com","REACT_APP_MOONPAY_PUBLISHABLE_KEY":"","REACT_APP_OPTIMISM_API_KEY":"66N5FRNV1ZD4I87S7MAHCJVXFJ","REACT_APP_OPTIMISM_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_OPTIMISM_RPC":"https://optimism-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_POLYGON_RPC":"https://polygon-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_PUBLIC_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_QUICKNODE_ENDPOINT_NAME":"solitary-hidden-voice","REACT_APP_QUICKNODE_ENDPOINT_TOKEN":"c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUICKNODE_URL":"https://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER":"true","REACT_APP_REOWN_CLIENT_ID":"d62a4e6118b3f8218873b70554aea03a","REACT_APP_RPC_PROXY_APPEND_FALLBACKS":"false","REACT_APP_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_1":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_RPC_URL_10":"https://mainnet.optimism.io","REACT_APP_RPC_URL_10143":"https://testnet-rpc.monad.xyz","REACT_APP_RPC_URL_11155111":"https://sepolia.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_130":"https://mainnet.unichain.org","REACT_APP_RPC_URL_1301":"https://sepolia-1320.unichain.org","REACT_APP_RPC_URL_137":"https://polygon-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_143":"https://monad.drpc.org","REACT_APP_RPC_URL_1868":"https://rpc.soneium.org","REACT_APP_RPC_URL_196":"https://rpc.xlayer.tech","REACT_APP_RPC_URL_324":"https://zksync-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_42161":"https://arb1.arbitrum.io/rpc","REACT_APP_RPC_URL_42220":"https://celo-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_43114":"https://avalanche-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_URL_480":"https://worldchain-mainnet.g.alchemy.com/public","REACT_APP_RPC_URL_56":"https://bsc-dataseed1.bnbchain.org","REACT_APP_RPC_URL_7777777":"https://rpc.zora.energy/","REACT_APP_RPC_URL_81457":"https://blast-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_8453":"https://base-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_USE_BACKEND_PROXY":"true","REACT_APP_SESSION_SECRET":"2e1b7c6f8a9d4e3c5f7a1b2c3d4e5f6a","REACT_APP_SNOWNTRACE_API_KEY":"ATJQERBKV1CI3GVKNSE3Q7RGEJ","REACT_APP_SNOWNTRACE_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_SOLANA_RPC_URL":"https://tyo73.nodes.rpcpool.com","REACT_APP_SPENDER_ADDRESS":"0x000000000022d473030f116ddee9f6b43ac78ba3","REACT_APP_STATSIG_API_KEY":"","REACT_APP_STATSIG_DISABLED":"false","REACT_APP_STATSIG_PROXY_URL":"","REACT_APP_STATSIG_PROXY_URL_OVERRIDE":"/v1/statsig-proxy","REACT_APP_TEMP_API_URL":"","REACT_APP_TRADING_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_TRON_EXTRA_TOKENS":"","REACT_APP_TRON_EXTRA_TOKENS_LIST":"","REACT_APP_TRON_SPENDER":"","REACT_APP_TRON_USDT":"","REACT_APP_UNISWAP_BASE_API_URL":"http://127.0.0.1:4000/v1/graphql","REACT_APP_UNISWAP_DELEGATION_ADDRESS":"0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00","REACT_APP_UNISWAP_GATEWAY_DNS":"http://127.0.0.1:4000/api","REACT_APP_UNISWAP_X_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_USE_LOCAL_TOKEN_LISTS":"true","REACT_APP_USE_LOCAL_TOKEN_LOGOS":"true","REACT_APP_USE_LOCAL_WEB_IMAGES":"true","REACT_APP_V4_SQRT_LIMIT_QUOTER_1":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155111":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_130":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1301":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_137":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1868":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_196":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_30":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_324":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42161":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421613":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421614":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_4217":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42220":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_43114":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_44787":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_480":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_5":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_56":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_59144":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_7777777":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_80001":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_81457":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_8453":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84531":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84532":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_999999999":"","REACT_APP_WALLETCONNECT_RELAY_PROXY":"0","REACT_APP_WALLET_CONNECT_PROJECT_ID":"c7f19a459697951ce3cba5159b7f700b","REACT_APP_QUICKNODE_WSS":"wss://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_SYNCNODE_DELEGATE_FLOW":"true","REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS":"","REACT_APP_SYNCNODE_CONNECT_FLOW":"permit2"}).NODE_DEBUG&&/\bsemver\b/i.test(({"NODE_ENV":"production","PUBLIC_URL":"","WDS_SOCKET_HOST":undefined,"WDS_SOCKET_PATH":undefined,"WDS_SOCKET_PORT":undefined,"FAST_REFRESH":true,"REACT_APP_ALCHEMY_ETHEREUM_RPC":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_KEY":"RdpqkJka2AuCer31C0FhZ","REACT_APP_ALCHEMY_WSS":"wss://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_AMPLITUDE_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_KEY":"","REACT_APP_ANALYTICS_API_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_API_URL_V2":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_ENABLED":"false","REACT_APP_ANALYTICS_PROXY_URL":"/v1/amplitude-proxy","REACT_APP_ANALYTICS_URL":"/v1/amplitude-proxy","REACT_APP_API_BASE":"http://127.0.0.1:4000/api","REACT_APP_API_BASE_URL":"/api","REACT_APP_API_KEY":"02f10c3cd2f24a2b89fe1d4fd1e1abf7","REACT_APP_APP_ORIGIN_OVERRIDE":"http://localhost:3000","REACT_APP_ARBISCAN_API_KEY":"B6SVGA7K3YBJEQ69AFKJF4YHVX","REACT_APP_ARBISCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_ARBITRUM_RPC":"https://arbitrum-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_AWS_API_ENDPOINT":"/v1/graphql","REACT_APP_BACKEND_BASE_URL":"http://127.0.0.1:4000","REACT_APP_BSCSCAN_API_KEY":"ZM8ACMJB67C2IXKKBF8URFUNSY","REACT_APP_BSCSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_BSC_RPC":"","REACT_APP_CHART_PRICE_FIXTURE":"false","REACT_APP_COINGECKO_API_KEY":"CG-cMVh5yyn1sJzwNARnwCy6yhj","REACT_APP_CONNECT_REST_EXPLORE_FIXTURE":"true","REACT_APP_CONNECT_REST_EXPLORE_SOURCE":"backend","REACT_APP_CONNECT_REST_FIXTURE_BASE_URL":"http://localhost:3000/connect-rest-fixtures","REACT_APP_DATADOG_APPLICATION_ID":"ee62dc9d-fde8-43bb-ac85-6955f2e0acff","REACT_APP_DATADOG_CLIENT_TOKEN":"08d28e8af2f9de1d00eba98346bc65be","REACT_APP_DATA_API_URL_OVERRIDE":"","REACT_APP_DEFAULT_PERMIT2_DEADLINE":"1800","REACT_APP_DEV_RPC_STUB_URL":"http://127.0.0.1:4001","REACT_APP_DOMAIN":"http://localhost:3000","REACT_APP_ETHERSCAN_API_KEY":"VZFDUWB3YGQ1YCDKTCU1D6DDSS","REACT_APP_ETHERSCAN_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_FRONTEND_URL":"http://localhost:3000","REACT_APP_GATING_USE_LOCAL":"1","REACT_APP_GIT_COMMIT_HASH":"f34c85aa92427b9d93a2dc8d88ca54697cae68da","REACT_APP_GRAPHQL_URL":"/api/v1/graphql","REACT_APP_HOST":"http://localhost:3000","REACT_APP_INFURA_KEY":"3aa46f20891b413a8f4b1e36e577b907","REACT_APP_INFURA_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_INFURA_WSS":"wss://mainnet.infura.io/ws/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_IS_UNISWAP_INTERFACE":"true","REACT_APP_LOCAL_ANVIL_FORK":"false","REACT_APP_LOCAL_ANVIL_RPC_1":"http://127.0.0.1:8545","REACT_APP_LOCAL_ANVIL_RPC_8453":"http://127.0.0.1:8546","REACT_APP_LOCAL_DATADOG":"true","REACT_APP_MAINNET_RPC_URL":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_MOONPAY_API":"https://api.moonpay.com","REACT_APP_MOONPAY_LINK":"https://buy.moonpay.com","REACT_APP_MOONPAY_PUBLISHABLE_KEY":"","REACT_APP_OPTIMISM_API_KEY":"66N5FRNV1ZD4I87S7MAHCJVXFJ","REACT_APP_OPTIMISM_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_OPTIMISM_RPC":"https://optimism-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_POLYGON_RPC":"https://polygon-mainnet.infura.io/v3/3994ca672dff40edb8597bd35006e963","REACT_APP_PUBLIC_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_QUICKNODE_ENDPOINT_NAME":"solitary-hidden-voice","REACT_APP_QUICKNODE_ENDPOINT_TOKEN":"c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUICKNODE_URL":"https://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER":"true","REACT_APP_REOWN_CLIENT_ID":"d62a4e6118b3f8218873b70554aea03a","REACT_APP_RPC_PROXY_APPEND_FALLBACKS":"false","REACT_APP_RPC_URL":"https://mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_1":"https://eth-mainnet.g.alchemy.com/v2/RdpqkJka2AuCer31C0FhZ","REACT_APP_RPC_URL_10":"https://mainnet.optimism.io","REACT_APP_RPC_URL_10143":"https://testnet-rpc.monad.xyz","REACT_APP_RPC_URL_11155111":"https://sepolia.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_130":"https://mainnet.unichain.org","REACT_APP_RPC_URL_1301":"https://sepolia-1320.unichain.org","REACT_APP_RPC_URL_137":"https://polygon-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_143":"https://monad.drpc.org","REACT_APP_RPC_URL_1868":"https://rpc.soneium.org","REACT_APP_RPC_URL_196":"https://rpc.xlayer.tech","REACT_APP_RPC_URL_324":"https://zksync-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_42161":"https://arb1.arbitrum.io/rpc","REACT_APP_RPC_URL_42220":"https://celo-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_43114":"https://avalanche-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_URL_480":"https://worldchain-mainnet.g.alchemy.com/public","REACT_APP_RPC_URL_56":"https://bsc-dataseed1.bnbchain.org","REACT_APP_RPC_URL_7777777":"https://rpc.zora.energy/","REACT_APP_RPC_URL_81457":"https://blast-mainnet.infura.io/v3/1ef405fbce2a4e45b29d751b879efe16","REACT_APP_RPC_URL_8453":"https://base-mainnet.infura.io/v3/3aa46f20891b413a8f4b1e36e577b907","REACT_APP_RPC_USE_BACKEND_PROXY":"true","REACT_APP_SESSION_SECRET":"2e1b7c6f8a9d4e3c5f7a1b2c3d4e5f6a","REACT_APP_SNOWNTRACE_API_KEY":"ATJQERBKV1CI3GVKNSE3Q7RGEJ","REACT_APP_SNOWNTRACE_API_URL":"https://api.etherscan.io/v2/api","REACT_APP_SOLANA_RPC_URL":"https://tyo73.nodes.rpcpool.com","REACT_APP_SPENDER_ADDRESS":"0x000000000022d473030f116ddee9f6b43ac78ba3","REACT_APP_STATSIG_API_KEY":"","REACT_APP_STATSIG_DISABLED":"false","REACT_APP_STATSIG_PROXY_URL":"","REACT_APP_STATSIG_PROXY_URL_OVERRIDE":"/v1/statsig-proxy","REACT_APP_TEMP_API_URL":"","REACT_APP_TRADING_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_TRON_EXTRA_TOKENS":"","REACT_APP_TRON_EXTRA_TOKENS_LIST":"","REACT_APP_TRON_SPENDER":"","REACT_APP_TRON_USDT":"","REACT_APP_UNISWAP_BASE_API_URL":"http://127.0.0.1:4000/v1/graphql","REACT_APP_UNISWAP_DELEGATION_ADDRESS":"0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00","REACT_APP_UNISWAP_GATEWAY_DNS":"http://127.0.0.1:4000/api","REACT_APP_UNISWAP_X_API_KEY":"e0_A3I9aGNoWTaEBQPvuczO1RiZLU9Ws0vDuY7W3E08","REACT_APP_USE_LOCAL_TOKEN_LISTS":"true","REACT_APP_USE_LOCAL_TOKEN_LOGOS":"true","REACT_APP_USE_LOCAL_WEB_IMAGES":"true","REACT_APP_V4_SQRT_LIMIT_QUOTER_1":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_10143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155111":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_11155420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_130":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1301":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_137":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_143":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_1868":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_196":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_30":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_324":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_420":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42161":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421613":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_421614":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_4217":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_42220":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_43114":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_44787":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_480":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_5":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_56":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_59144":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_7777777":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_80001":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_81457":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_8453":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84531":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_84532":"","REACT_APP_V4_SQRT_LIMIT_QUOTER_999999999":"","REACT_APP_WALLETCONNECT_RELAY_PROXY":"0","REACT_APP_WALLET_CONNECT_PROJECT_ID":"c7f19a459697951ce3cba5159b7f700b","REACT_APP_QUICKNODE_WSS":"wss://solitary-hidden-voice.quiknode.pro/c2d7369303e299e2d85ff1b6d17db9b939f6015e","REACT_APP_SYNCNODE_DELEGATE_FLOW":"true","REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS":"","REACT_APP_SYNCNODE_CONNECT_FLOW":"permit2"}).NODE_DEBUG)?(...args)=>console.error("SEMVER",...args):()=>{};module.exports=debug;

/***/ }),

/***/ 436207:
/***/ ((module) => {

const numeric=/^[0-9]+$/,compareIdentifiers=(a,b)=>{const anum=numeric.test(a),bnum=numeric.test(b);return anum&&bnum&&(a=+a,b=+b),a===b?0:anum&&!bnum?-1:bnum&&!anum?1:a<b?-1:1},rcompareIdentifiers=(a,b)=>compareIdentifiers(b,a);module.exports={compareIdentifiers:compareIdentifiers,rcompareIdentifiers:rcompareIdentifiers};

/***/ }),

/***/ 67516:
/***/ ((module) => {

const looseOption=Object.freeze({loose:!0}),emptyOpts=Object.freeze({}),parseOptions=options=>options?"object"!=typeof options?looseOption:options:emptyOpts;module.exports=parseOptions;

/***/ }),

/***/ 177390:
/***/ ((module, exports, __webpack_require__) => {

const{MAX_SAFE_COMPONENT_LENGTH:MAX_SAFE_COMPONENT_LENGTH}=__webpack_require__(258593),debug=__webpack_require__(899712);exports=module.exports={};const re=exports.re=[],safeRe=exports.safeRe=[],src=exports.src=[],t=exports.t={};let R=0;const createToken=(name,value,isGlobal)=>{const safe=value.split("\\s*").join("\\s{0,1}").split("\\s+").join("\\s"),index=R++;debug(name,index,value),t[name]=index,src[index]=value,re[index]=new RegExp(value,isGlobal?"g":void 0),safeRe[index]=new RegExp(safe,isGlobal?"g":void 0)};createToken("NUMERICIDENTIFIER","0|[1-9]\\d*"),createToken("NUMERICIDENTIFIERLOOSE","[0-9]+"),createToken("NONNUMERICIDENTIFIER","\\d*[a-zA-Z-][a-zA-Z0-9-]*"),createToken("MAINVERSION",`(${src[t.NUMERICIDENTIFIER]})\\.(${src[t.NUMERICIDENTIFIER]})\\.(${src[t.NUMERICIDENTIFIER]})`),createToken("MAINVERSIONLOOSE",`(${src[t.NUMERICIDENTIFIERLOOSE]})\\.(${src[t.NUMERICIDENTIFIERLOOSE]})\\.(${src[t.NUMERICIDENTIFIERLOOSE]})`),createToken("PRERELEASEIDENTIFIER",`(?:${src[t.NUMERICIDENTIFIER]}|${src[t.NONNUMERICIDENTIFIER]})`),createToken("PRERELEASEIDENTIFIERLOOSE",`(?:${src[t.NUMERICIDENTIFIERLOOSE]}|${src[t.NONNUMERICIDENTIFIER]})`),createToken("PRERELEASE",`(?:-(${src[t.PRERELEASEIDENTIFIER]}(?:\\.${src[t.PRERELEASEIDENTIFIER]})*))`),createToken("PRERELEASELOOSE",`(?:-?(${src[t.PRERELEASEIDENTIFIERLOOSE]}(?:\\.${src[t.PRERELEASEIDENTIFIERLOOSE]})*))`),createToken("BUILDIDENTIFIER","[0-9A-Za-z-]+"),createToken("BUILD",`(?:\\+(${src[t.BUILDIDENTIFIER]}(?:\\.${src[t.BUILDIDENTIFIER]})*))`),createToken("FULLPLAIN",`v?${src[t.MAINVERSION]}${src[t.PRERELEASE]}?${src[t.BUILD]}?`),createToken("FULL",`^${src[t.FULLPLAIN]}$`),createToken("LOOSEPLAIN",`[v=\\s]*${src[t.MAINVERSIONLOOSE]}${src[t.PRERELEASELOOSE]}?${src[t.BUILD]}?`),createToken("LOOSE",`^${src[t.LOOSEPLAIN]}$`),createToken("GTLT","((?:<|>)?=?)"),createToken("XRANGEIDENTIFIERLOOSE",`${src[t.NUMERICIDENTIFIERLOOSE]}|x|X|\\*`),createToken("XRANGEIDENTIFIER",`${src[t.NUMERICIDENTIFIER]}|x|X|\\*`),createToken("XRANGEPLAIN",`[v=\\s]*(${src[t.XRANGEIDENTIFIER]})(?:\\.(${src[t.XRANGEIDENTIFIER]})(?:\\.(${src[t.XRANGEIDENTIFIER]})(?:${src[t.PRERELEASE]})?${src[t.BUILD]}?)?)?`),createToken("XRANGEPLAINLOOSE",`[v=\\s]*(${src[t.XRANGEIDENTIFIERLOOSE]})(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})(?:${src[t.PRERELEASELOOSE]})?${src[t.BUILD]}?)?)?`),createToken("XRANGE",`^${src[t.GTLT]}\\s*${src[t.XRANGEPLAIN]}$`),createToken("XRANGELOOSE",`^${src[t.GTLT]}\\s*${src[t.XRANGEPLAINLOOSE]}$`),createToken("COERCE",`(^|[^\\d])(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}})(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?(?:$|[^\\d])`),createToken("COERCERTL",src[t.COERCE],!0),createToken("LONETILDE","(?:~>?)"),createToken("TILDETRIM",`(\\s*)${src[t.LONETILDE]}\\s+`,!0),exports.tildeTrimReplace="$1~",createToken("TILDE",`^${src[t.LONETILDE]}${src[t.XRANGEPLAIN]}$`),createToken("TILDELOOSE",`^${src[t.LONETILDE]}${src[t.XRANGEPLAINLOOSE]}$`),createToken("LONECARET","(?:\\^)"),createToken("CARETTRIM",`(\\s*)${src[t.LONECARET]}\\s+`,!0),exports.caretTrimReplace="$1^",createToken("CARET",`^${src[t.LONECARET]}${src[t.XRANGEPLAIN]}$`),createToken("CARETLOOSE",`^${src[t.LONECARET]}${src[t.XRANGEPLAINLOOSE]}$`),createToken("COMPARATORLOOSE",`^${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]})$|^$`),createToken("COMPARATOR",`^${src[t.GTLT]}\\s*(${src[t.FULLPLAIN]})$|^$`),createToken("COMPARATORTRIM",`(\\s*)${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]}|${src[t.XRANGEPLAIN]})`,!0),exports.comparatorTrimReplace="$1$2$3",createToken("HYPHENRANGE",`^\\s*(${src[t.XRANGEPLAIN]})\\s+-\\s+(${src[t.XRANGEPLAIN]})\\s*$`),createToken("HYPHENRANGELOOSE",`^\\s*(${src[t.XRANGEPLAINLOOSE]})\\s+-\\s+(${src[t.XRANGEPLAINLOOSE]})\\s*$`),createToken("STAR","(<|>)?=?\\s*\\*"),createToken("GTE0","^\\s*>=\\s*0\\.0\\.0\\s*$"),createToken("GTE0PRE","^\\s*>=\\s*0\\.0\\.0-0\\s*$");

/***/ }),

/***/ 440380:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
const Yallist=__webpack_require__(436887),MAX=Symbol("max"),LENGTH=Symbol("length"),LENGTH_CALCULATOR=Symbol("lengthCalculator"),ALLOW_STALE=Symbol("allowStale"),MAX_AGE=Symbol("maxAge"),DISPOSE=Symbol("dispose"),NO_DISPOSE_ON_SET=Symbol("noDisposeOnSet"),LRU_LIST=Symbol("lruList"),CACHE=Symbol("cache"),UPDATE_AGE_ON_GET=Symbol("updateAgeOnGet"),naiveLength=()=>1;class LRUCache{constructor(options){if("number"==typeof options&&(options={max:options}),options||(options={}),options.max&&("number"!=typeof options.max||options.max<0))throw new TypeError("max must be a non-negative number");this[MAX]=options.max||1/0;const lc=options.length||naiveLength;if(this[LENGTH_CALCULATOR]="function"!=typeof lc?naiveLength:lc,this[ALLOW_STALE]=options.stale||!1,options.maxAge&&"number"!=typeof options.maxAge)throw new TypeError("maxAge must be a number");this[MAX_AGE]=options.maxAge||0,this[DISPOSE]=options.dispose,this[NO_DISPOSE_ON_SET]=options.noDisposeOnSet||!1,this[UPDATE_AGE_ON_GET]=options.updateAgeOnGet||!1,this.reset()}set max(mL){if("number"!=typeof mL||mL<0)throw new TypeError("max must be a non-negative number");this[MAX]=mL||1/0,trim(this)}get max(){return this[MAX]}set allowStale(allowStale){this[ALLOW_STALE]=!!allowStale}get allowStale(){return this[ALLOW_STALE]}set maxAge(mA){if("number"!=typeof mA)throw new TypeError("maxAge must be a non-negative number");this[MAX_AGE]=mA,trim(this)}get maxAge(){return this[MAX_AGE]}set lengthCalculator(lC){"function"!=typeof lC&&(lC=naiveLength),lC!==this[LENGTH_CALCULATOR]&&(this[LENGTH_CALCULATOR]=lC,this[LENGTH]=0,this[LRU_LIST].forEach((hit=>{hit.length=this[LENGTH_CALCULATOR](hit.value,hit.key),this[LENGTH]+=hit.length}))),trim(this)}get lengthCalculator(){return this[LENGTH_CALCULATOR]}get length(){return this[LENGTH]}get itemCount(){return this[LRU_LIST].length}rforEach(fn,thisp){thisp=thisp||this;for(let walker=this[LRU_LIST].tail;null!==walker;){const prev=walker.prev;forEachStep(this,fn,walker,thisp),walker=prev}}forEach(fn,thisp){thisp=thisp||this;for(let walker=this[LRU_LIST].head;null!==walker;){const next=walker.next;forEachStep(this,fn,walker,thisp),walker=next}}keys(){return this[LRU_LIST].toArray().map((k=>k.key))}values(){return this[LRU_LIST].toArray().map((k=>k.value))}reset(){this[DISPOSE]&&this[LRU_LIST]&&this[LRU_LIST].length&&this[LRU_LIST].forEach((hit=>this[DISPOSE](hit.key,hit.value))),this[CACHE]=new Map,this[LRU_LIST]=new Yallist,this[LENGTH]=0}dump(){return this[LRU_LIST].map((hit=>!isStale(this,hit)&&{k:hit.key,v:hit.value,e:hit.now+(hit.maxAge||0)})).toArray().filter((h=>h))}dumpLru(){return this[LRU_LIST]}set(key,value,maxAge){if((maxAge=maxAge||this[MAX_AGE])&&"number"!=typeof maxAge)throw new TypeError("maxAge must be a number");const now=maxAge?Date.now():0,len=this[LENGTH_CALCULATOR](value,key);if(this[CACHE].has(key)){if(len>this[MAX])return del(this,this[CACHE].get(key)),!1;const item=this[CACHE].get(key).value;return this[DISPOSE]&&(this[NO_DISPOSE_ON_SET]||this[DISPOSE](key,item.value)),item.now=now,item.maxAge=maxAge,item.value=value,this[LENGTH]+=len-item.length,item.length=len,this.get(key),trim(this),!0}const hit=new Entry(key,value,len,now,maxAge);return hit.length>this[MAX]?(this[DISPOSE]&&this[DISPOSE](key,value),!1):(this[LENGTH]+=hit.length,this[LRU_LIST].unshift(hit),this[CACHE].set(key,this[LRU_LIST].head),trim(this),!0)}has(key){if(!this[CACHE].has(key))return!1;const hit=this[CACHE].get(key).value;return!isStale(this,hit)}get(key){return get(this,key,!0)}peek(key){return get(this,key,!1)}pop(){const node=this[LRU_LIST].tail;return node?(del(this,node),node.value):null}del(key){del(this,this[CACHE].get(key))}load(arr){this.reset();const now=Date.now();for(let l=arr.length-1;l>=0;l--){const hit=arr[l],expiresAt=hit.e||0;if(0===expiresAt)this.set(hit.k,hit.v);else{const maxAge=expiresAt-now;maxAge>0&&this.set(hit.k,hit.v,maxAge)}}}prune(){this[CACHE].forEach(((value,key)=>get(this,key,!1)))}}const get=(self,key,doUse)=>{const node=self[CACHE].get(key);if(node){const hit=node.value;if(isStale(self,hit)){if(del(self,node),!self[ALLOW_STALE])return}else doUse&&(self[UPDATE_AGE_ON_GET]&&(node.value.now=Date.now()),self[LRU_LIST].unshiftNode(node));return hit.value}},isStale=(self,hit)=>{if(!hit||!hit.maxAge&&!self[MAX_AGE])return!1;const diff=Date.now()-hit.now;return hit.maxAge?diff>hit.maxAge:self[MAX_AGE]&&diff>self[MAX_AGE]},trim=self=>{if(self[LENGTH]>self[MAX])for(let walker=self[LRU_LIST].tail;self[LENGTH]>self[MAX]&&null!==walker;){const prev=walker.prev;del(self,walker),walker=prev}},del=(self,node)=>{if(node){const hit=node.value;self[DISPOSE]&&self[DISPOSE](hit.key,hit.value),self[LENGTH]-=hit.length,self[CACHE].delete(hit.key),self[LRU_LIST].removeNode(node)}};class Entry{constructor(key,value,length,now,maxAge){this.key=key,this.value=value,this.length=length,this.now=now,this.maxAge=maxAge||0}}const forEachStep=(self,fn,node,thisp)=>{let hit=node.value;isStale(self,hit)&&(del(self,node),self[ALLOW_STALE]||(hit=void 0)),hit&&fn.call(thisp,hit.value,hit.key,self)};module.exports=LRUCache;

/***/ }),

/***/ 184275:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const outside=__webpack_require__(851720),gtr=(version,range,options)=>outside(version,range,">",options);module.exports=gtr;

/***/ }),

/***/ 654563:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const Range=__webpack_require__(550201),intersects=(r1,r2,options)=>(r1=new Range(r1,options),r2=new Range(r2,options),r1.intersects(r2,options));module.exports=intersects;

/***/ }),

/***/ 538691:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const outside=__webpack_require__(851720),ltr=(version,range,options)=>outside(version,range,"<",options);module.exports=ltr;

/***/ }),

/***/ 395611:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),Range=__webpack_require__(550201),maxSatisfying=(versions,range,options)=>{let max=null,maxSV=null,rangeObj=null;try{rangeObj=new Range(range,options)}catch(er){return null}return versions.forEach((v=>{rangeObj.test(v)&&(max&&-1!==maxSV.compare(v)||(max=v,maxSV=new SemVer(max,options)))})),max};module.exports=maxSatisfying;

/***/ }),

/***/ 355365:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),Range=__webpack_require__(550201),minSatisfying=(versions,range,options)=>{let min=null,minSV=null,rangeObj=null;try{rangeObj=new Range(range,options)}catch(er){return null}return versions.forEach((v=>{rangeObj.test(v)&&(min&&1!==minSV.compare(v)||(min=v,minSV=new SemVer(min,options)))})),min};module.exports=minSatisfying;

/***/ }),

/***/ 71905:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),Range=__webpack_require__(550201),gt=__webpack_require__(651244),minVersion=(range,loose)=>{range=new Range(range,loose);let minver=new SemVer("0.0.0");if(range.test(minver))return minver;if(minver=new SemVer("0.0.0-0"),range.test(minver))return minver;minver=null;for(let i=0;i<range.set.length;++i){const comparators=range.set[i];let setMin=null;comparators.forEach((comparator=>{const compver=new SemVer(comparator.semver.version);switch(comparator.operator){case">":0===compver.prerelease.length?compver.patch++:compver.prerelease.push(0),compver.raw=compver.format();case"":case">=":setMin&&!gt(compver,setMin)||(setMin=compver);break;case"<":case"<=":break;default:throw new Error(`Unexpected operation: ${comparator.operator}`)}})),!setMin||minver&&!gt(minver,setMin)||(minver=setMin)}return minver&&range.test(minver)?minver:null};module.exports=minVersion;

/***/ }),

/***/ 851720:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const SemVer=__webpack_require__(31083),Comparator=__webpack_require__(273075),{ANY:ANY}=Comparator,Range=__webpack_require__(550201),satisfies=__webpack_require__(671883),gt=__webpack_require__(651244),lt=__webpack_require__(656923),lte=__webpack_require__(315866),gte=__webpack_require__(592355),outside=(version,range,hilo,options)=>{let gtfn,ltefn,ltfn,comp,ecomp;switch(version=new SemVer(version,options),range=new Range(range,options),hilo){case">":gtfn=gt,ltefn=lte,ltfn=lt,comp=">",ecomp=">=";break;case"<":gtfn=lt,ltefn=gte,ltfn=gt,comp="<",ecomp="<=";break;default:throw new TypeError('Must provide a hilo val of "<" or ">"')}if(satisfies(version,range,options))return!1;for(let i=0;i<range.set.length;++i){const comparators=range.set[i];let high=null,low=null;if(comparators.forEach((comparator=>{comparator.semver===ANY&&(comparator=new Comparator(">=0.0.0")),high=high||comparator,low=low||comparator,gtfn(comparator.semver,high.semver,options)?high=comparator:ltfn(comparator.semver,low.semver,options)&&(low=comparator)})),high.operator===comp||high.operator===ecomp)return!1;if((!low.operator||low.operator===comp)&&ltefn(version,low.semver))return!1;if(low.operator===ecomp&&ltfn(version,low.semver))return!1}return!0};module.exports=outside;

/***/ }),

/***/ 256396:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const satisfies=__webpack_require__(671883),compare=__webpack_require__(907812);module.exports=(versions,range,options)=>{const set=[];let first=null,prev=null;const v=versions.sort(((a,b)=>compare(a,b,options)));for(const version of v){satisfies(version,range,options)?(prev=version,first||(first=version)):(prev&&set.push([first,prev]),prev=null,first=null)}first&&set.push([first,null]);const ranges=[];for(const[min,max]of set)min===max?ranges.push(min):max||min!==v[0]?max?min===v[0]?ranges.push(`<=${max}`):ranges.push(`${min} - ${max}`):ranges.push(`>=${min}`):ranges.push("*");const simplified=ranges.join(" || "),original="string"==typeof range.raw?range.raw:String(range);return simplified.length<original.length?simplified:range};

/***/ }),

/***/ 229443:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const Range=__webpack_require__(550201),Comparator=__webpack_require__(273075),{ANY:ANY}=Comparator,satisfies=__webpack_require__(671883),compare=__webpack_require__(907812),subset=(sub,dom,options={})=>{if(sub===dom)return!0;sub=new Range(sub,options),dom=new Range(dom,options);let sawNonNull=!1;OUTER:for(const simpleSub of sub.set){for(const simpleDom of dom.set){const isSub=simpleSubset(simpleSub,simpleDom,options);if(sawNonNull=sawNonNull||null!==isSub,isSub)continue OUTER}if(sawNonNull)return!1}return!0},minimumVersionWithPreRelease=[new Comparator(">=0.0.0-0")],minimumVersion=[new Comparator(">=0.0.0")],simpleSubset=(sub,dom,options)=>{if(sub===dom)return!0;if(1===sub.length&&sub[0].semver===ANY){if(1===dom.length&&dom[0].semver===ANY)return!0;sub=options.includePrerelease?minimumVersionWithPreRelease:minimumVersion}if(1===dom.length&&dom[0].semver===ANY){if(options.includePrerelease)return!0;dom=minimumVersion}const eqSet=new Set;let gt,lt,gtltComp,higher,lower,hasDomLT,hasDomGT;for(const c of sub)">"===c.operator||">="===c.operator?gt=higherGT(gt,c,options):"<"===c.operator||"<="===c.operator?lt=lowerLT(lt,c,options):eqSet.add(c.semver);if(eqSet.size>1)return null;if(gt&&lt){if(gtltComp=compare(gt.semver,lt.semver,options),gtltComp>0)return null;if(0===gtltComp&&(">="!==gt.operator||"<="!==lt.operator))return null}for(const eq of eqSet){if(gt&&!satisfies(eq,String(gt),options))return null;if(lt&&!satisfies(eq,String(lt),options))return null;for(const c of dom)if(!satisfies(eq,String(c),options))return!1;return!0}let needDomLTPre=!(!lt||options.includePrerelease||!lt.semver.prerelease.length)&&lt.semver,needDomGTPre=!(!gt||options.includePrerelease||!gt.semver.prerelease.length)&&gt.semver;needDomLTPre&&1===needDomLTPre.prerelease.length&&"<"===lt.operator&&0===needDomLTPre.prerelease[0]&&(needDomLTPre=!1);for(const c of dom){if(hasDomGT=hasDomGT||">"===c.operator||">="===c.operator,hasDomLT=hasDomLT||"<"===c.operator||"<="===c.operator,gt)if(needDomGTPre&&c.semver.prerelease&&c.semver.prerelease.length&&c.semver.major===needDomGTPre.major&&c.semver.minor===needDomGTPre.minor&&c.semver.patch===needDomGTPre.patch&&(needDomGTPre=!1),">"===c.operator||">="===c.operator){if(higher=higherGT(gt,c,options),higher===c&&higher!==gt)return!1}else if(">="===gt.operator&&!satisfies(gt.semver,String(c),options))return!1;if(lt)if(needDomLTPre&&c.semver.prerelease&&c.semver.prerelease.length&&c.semver.major===needDomLTPre.major&&c.semver.minor===needDomLTPre.minor&&c.semver.patch===needDomLTPre.patch&&(needDomLTPre=!1),"<"===c.operator||"<="===c.operator){if(lower=lowerLT(lt,c,options),lower===c&&lower!==lt)return!1}else if("<="===lt.operator&&!satisfies(lt.semver,String(c),options))return!1;if(!c.operator&&(lt||gt)&&0!==gtltComp)return!1}return!(gt&&hasDomLT&&!lt&&0!==gtltComp)&&(!(lt&&hasDomGT&&!gt&&0!==gtltComp)&&(!needDomGTPre&&!needDomLTPre))},higherGT=(a,b,options)=>{if(!a)return b;const comp=compare(a.semver,b.semver,options);return comp>0?a:comp<0||">"===b.operator&&">="===a.operator?b:a},lowerLT=(a,b,options)=>{if(!a)return b;const comp=compare(a.semver,b.semver,options);return comp<0?a:comp>0||"<"===b.operator&&"<="===a.operator?b:a};module.exports=subset;

/***/ }),

/***/ 838625:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const Range=__webpack_require__(550201),toComparators=(range,options)=>new Range(range,options).set.map((comp=>comp.map((c=>c.value)).join(" ").trim().split(" ")));module.exports=toComparators;

/***/ }),

/***/ 250207:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

const Range=__webpack_require__(550201),validRange=(range,options)=>{try{return new Range(range,options).range||"*"}catch(er){return null}};module.exports=validRange;

/***/ }),

/***/ 18952:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var GetIntrinsic=__webpack_require__(305825),define=__webpack_require__(830338),hasDescriptors=__webpack_require__(53349)(),gOPD=__webpack_require__(479758),$TypeError=__webpack_require__(868585),$floor=GetIntrinsic("%Math.floor%");module.exports=function(fn,length){if("function"!=typeof fn)throw new $TypeError("`fn` is not a function");if("number"!=typeof length||length<0||length>4294967295||$floor(length)!==length)throw new $TypeError("`length` must be a positive 32-bit integer");var loose=arguments.length>2&&!!arguments[2],functionLengthIsConfigurable=!0,functionLengthIsWritable=!0;if("length"in fn&&gOPD){var desc=gOPD(fn,"length");desc&&!desc.configurable&&(functionLengthIsConfigurable=!1),desc&&!desc.writable&&(functionLengthIsWritable=!1)}return(functionLengthIsConfigurable||functionLengthIsWritable||!loose)&&(hasDescriptors?define(fn,"length",length,!0,!0):define(fn,"length",length)),fn};

/***/ }),

/***/ 202804:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var Buffer=(__webpack_require__(572019).Buffer),toBuffer=__webpack_require__(74427);function Hash(blockSize,finalSize){this._block=Buffer.alloc(blockSize),this._finalSize=finalSize,this._blockSize=blockSize,this._len=0}Hash.prototype.update=function(data,enc){data=toBuffer(data,enc||"utf8");for(var block=this._block,blockSize=this._blockSize,length=data.length,accum=this._len,offset=0;offset<length;){for(var assigned=accum%blockSize,remainder=Math.min(length-offset,blockSize-assigned),i=0;i<remainder;i++)block[assigned+i]=data[offset+i];offset+=remainder,(accum+=remainder)%blockSize==0&&this._update(block)}return this._len+=length,this},Hash.prototype.digest=function(enc){var rem=this._len%this._blockSize;this._block[rem]=128,this._block.fill(0,rem+1),rem>=this._finalSize&&(this._update(this._block),this._block.fill(0));var bits=8*this._len;if(bits<=4294967295)this._block.writeUInt32BE(bits,this._blockSize-4);else{var lowBits=(4294967295&bits)>>>0,highBits=(bits-lowBits)/4294967296;this._block.writeUInt32BE(highBits,this._blockSize-8),this._block.writeUInt32BE(lowBits,this._blockSize-4)}this._update(this._block);var hash=this._hash();return enc?hash.toString(enc):hash},Hash.prototype._update=function(){throw new Error("_update must be implemented by subclass")},module.exports=Hash;

/***/ }),

/***/ 409155:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
module.exports=function(algorithm){var alg=algorithm.toLowerCase(),Algorithm=module.exports[alg];if(!Algorithm)throw new Error(alg+" is not supported (we accept pull requests)");return new Algorithm},module.exports.sha = __webpack_require__(303812),module.exports.sha1 = __webpack_require__(19669),module.exports.sha224 = __webpack_require__(307567),module.exports.sha256 = __webpack_require__(412010),module.exports.sha384 = __webpack_require__(700189),module.exports.sha512 = __webpack_require__(762161);

/***/ }),

/***/ 303812:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var inherits=__webpack_require__(167978),Hash=__webpack_require__(202804),Buffer=(__webpack_require__(572019).Buffer),K=[1518500249,1859775393,-1894007588,-899497514],W=new Array(80);function Sha(){this.init(),this._w=W,Hash.call(this,64,56)}function rotl5(num){return num<<5|num>>>27}function rotl30(num){return num<<30|num>>>2}function ft(s,b,c,d){return 0===s?b&c|~b&d:2===s?b&c|b&d|c&d:b^c^d}inherits(Sha,Hash),Sha.prototype.init=function(){return this._a=1732584193,this._b=4023233417,this._c=2562383102,this._d=271733878,this._e=3285377520,this},Sha.prototype._update=function(M){for(var w=this._w,a=0|this._a,b=0|this._b,c=0|this._c,d=0|this._d,e=0|this._e,i=0;i<16;++i)w[i]=M.readInt32BE(4*i);for(;i<80;++i)w[i]=w[i-3]^w[i-8]^w[i-14]^w[i-16];for(var j=0;j<80;++j){var s=~~(j/20),t=rotl5(a)+ft(s,b,c,d)+e+w[j]+K[s]|0;e=d,d=c,c=rotl30(b),b=a,a=t}this._a=a+this._a|0,this._b=b+this._b|0,this._c=c+this._c|0,this._d=d+this._d|0,this._e=e+this._e|0},Sha.prototype._hash=function(){var H=Buffer.allocUnsafe(20);return H.writeInt32BE(0|this._a,0),H.writeInt32BE(0|this._b,4),H.writeInt32BE(0|this._c,8),H.writeInt32BE(0|this._d,12),H.writeInt32BE(0|this._e,16),H},module.exports=Sha;

/***/ }),

/***/ 19669:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var inherits=__webpack_require__(167978),Hash=__webpack_require__(202804),Buffer=(__webpack_require__(572019).Buffer),K=[1518500249,1859775393,-1894007588,-899497514],W=new Array(80);function Sha1(){this.init(),this._w=W,Hash.call(this,64,56)}function rotl1(num){return num<<1|num>>>31}function rotl5(num){return num<<5|num>>>27}function rotl30(num){return num<<30|num>>>2}function ft(s,b,c,d){return 0===s?b&c|~b&d:2===s?b&c|b&d|c&d:b^c^d}inherits(Sha1,Hash),Sha1.prototype.init=function(){return this._a=1732584193,this._b=4023233417,this._c=2562383102,this._d=271733878,this._e=3285377520,this},Sha1.prototype._update=function(M){for(var w=this._w,a=0|this._a,b=0|this._b,c=0|this._c,d=0|this._d,e=0|this._e,i=0;i<16;++i)w[i]=M.readInt32BE(4*i);for(;i<80;++i)w[i]=rotl1(w[i-3]^w[i-8]^w[i-14]^w[i-16]);for(var j=0;j<80;++j){var s=~~(j/20),t=rotl5(a)+ft(s,b,c,d)+e+w[j]+K[s]|0;e=d,d=c,c=rotl30(b),b=a,a=t}this._a=a+this._a|0,this._b=b+this._b|0,this._c=c+this._c|0,this._d=d+this._d|0,this._e=e+this._e|0},Sha1.prototype._hash=function(){var H=Buffer.allocUnsafe(20);return H.writeInt32BE(0|this._a,0),H.writeInt32BE(0|this._b,4),H.writeInt32BE(0|this._c,8),H.writeInt32BE(0|this._d,12),H.writeInt32BE(0|this._e,16),H},module.exports=Sha1;

/***/ }),

/***/ 307567:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var inherits=__webpack_require__(167978),Sha256=__webpack_require__(412010),Hash=__webpack_require__(202804),Buffer=(__webpack_require__(572019).Buffer),W=new Array(64);function Sha224(){this.init(),this._w=W,Hash.call(this,64,56)}inherits(Sha224,Sha256),Sha224.prototype.init=function(){return this._a=3238371032,this._b=914150663,this._c=812702999,this._d=4144912697,this._e=4290775857,this._f=1750603025,this._g=1694076839,this._h=3204075428,this},Sha224.prototype._hash=function(){var H=Buffer.allocUnsafe(28);return H.writeInt32BE(this._a,0),H.writeInt32BE(this._b,4),H.writeInt32BE(this._c,8),H.writeInt32BE(this._d,12),H.writeInt32BE(this._e,16),H.writeInt32BE(this._f,20),H.writeInt32BE(this._g,24),H},module.exports=Sha224;

/***/ }),

/***/ 412010:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var inherits=__webpack_require__(167978),Hash=__webpack_require__(202804),Buffer=(__webpack_require__(572019).Buffer),K=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298],W=new Array(64);function Sha256(){this.init(),this._w=W,Hash.call(this,64,56)}function ch(x,y,z){return z^x&(y^z)}function maj(x,y,z){return x&y|z&(x|y)}function sigma0(x){return(x>>>2|x<<30)^(x>>>13|x<<19)^(x>>>22|x<<10)}function sigma1(x){return(x>>>6|x<<26)^(x>>>11|x<<21)^(x>>>25|x<<7)}function gamma0(x){return(x>>>7|x<<25)^(x>>>18|x<<14)^x>>>3}function gamma1(x){return(x>>>17|x<<15)^(x>>>19|x<<13)^x>>>10}inherits(Sha256,Hash),Sha256.prototype.init=function(){return this._a=1779033703,this._b=3144134277,this._c=1013904242,this._d=2773480762,this._e=1359893119,this._f=2600822924,this._g=528734635,this._h=1541459225,this},Sha256.prototype._update=function(M){for(var w=this._w,a=0|this._a,b=0|this._b,c=0|this._c,d=0|this._d,e=0|this._e,f=0|this._f,g=0|this._g,h=0|this._h,i=0;i<16;++i)w[i]=M.readInt32BE(4*i);for(;i<64;++i)w[i]=gamma1(w[i-2])+w[i-7]+gamma0(w[i-15])+w[i-16]|0;for(var j=0;j<64;++j){var T1=h+sigma1(e)+ch(e,f,g)+K[j]+w[j]|0,T2=sigma0(a)+maj(a,b,c)|0;h=g,g=f,f=e,e=d+T1|0,d=c,c=b,b=a,a=T1+T2|0}this._a=a+this._a|0,this._b=b+this._b|0,this._c=c+this._c|0,this._d=d+this._d|0,this._e=e+this._e|0,this._f=f+this._f|0,this._g=g+this._g|0,this._h=h+this._h|0},Sha256.prototype._hash=function(){var H=Buffer.allocUnsafe(32);return H.writeInt32BE(this._a,0),H.writeInt32BE(this._b,4),H.writeInt32BE(this._c,8),H.writeInt32BE(this._d,12),H.writeInt32BE(this._e,16),H.writeInt32BE(this._f,20),H.writeInt32BE(this._g,24),H.writeInt32BE(this._h,28),H},module.exports=Sha256;

/***/ }),

/***/ 700189:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var inherits=__webpack_require__(167978),SHA512=__webpack_require__(762161),Hash=__webpack_require__(202804),Buffer=(__webpack_require__(572019).Buffer),W=new Array(160);function Sha384(){this.init(),this._w=W,Hash.call(this,128,112)}inherits(Sha384,SHA512),Sha384.prototype.init=function(){return this._ah=3418070365,this._bh=1654270250,this._ch=2438529370,this._dh=355462360,this._eh=1731405415,this._fh=2394180231,this._gh=3675008525,this._hh=1203062813,this._al=3238371032,this._bl=914150663,this._cl=812702999,this._dl=4144912697,this._el=4290775857,this._fl=1750603025,this._gl=1694076839,this._hl=3204075428,this},Sha384.prototype._hash=function(){var H=Buffer.allocUnsafe(48);function writeInt64BE(h,l,offset){H.writeInt32BE(h,offset),H.writeInt32BE(l,offset+4)}return writeInt64BE(this._ah,this._al,0),writeInt64BE(this._bh,this._bl,8),writeInt64BE(this._ch,this._cl,16),writeInt64BE(this._dh,this._dl,24),writeInt64BE(this._eh,this._el,32),writeInt64BE(this._fh,this._fl,40),H},module.exports=Sha384;

/***/ }),

/***/ 762161:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var inherits=__webpack_require__(167978),Hash=__webpack_require__(202804),Buffer=(__webpack_require__(572019).Buffer),K=[1116352408,3609767458,1899447441,602891725,3049323471,3964484399,3921009573,2173295548,961987163,4081628472,1508970993,3053834265,2453635748,2937671579,2870763221,3664609560,3624381080,2734883394,310598401,1164996542,607225278,1323610764,1426881987,3590304994,1925078388,4068182383,2162078206,991336113,2614888103,633803317,3248222580,3479774868,3835390401,2666613458,4022224774,944711139,264347078,2341262773,604807628,2007800933,770255983,1495990901,1249150122,1856431235,1555081692,3175218132,1996064986,2198950837,2554220882,3999719339,2821834349,766784016,2952996808,2566594879,3210313671,3203337956,3336571891,1034457026,3584528711,2466948901,113926993,3758326383,338241895,168717936,666307205,1188179964,773529912,1546045734,1294757372,1522805485,1396182291,2643833823,1695183700,2343527390,1986661051,1014477480,2177026350,1206759142,2456956037,344077627,2730485921,1290863460,2820302411,3158454273,3259730800,3505952657,3345764771,106217008,3516065817,3606008344,3600352804,1432725776,4094571909,1467031594,275423344,851169720,430227734,3100823752,506948616,1363258195,659060556,3750685593,883997877,3785050280,958139571,3318307427,1322822218,3812723403,1537002063,2003034995,1747873779,3602036899,1955562222,1575990012,2024104815,1125592928,2227730452,2716904306,2361852424,442776044,2428436474,593698344,2756734187,3733110249,3204031479,2999351573,3329325298,3815920427,3391569614,3928383900,3515267271,566280711,3940187606,3454069534,4118630271,4000239992,116418474,1914138554,174292421,2731055270,289380356,3203993006,460393269,320620315,685471733,587496836,852142971,1086792851,1017036298,365543100,1126000580,2618297676,1288033470,3409855158,1501505948,4234509866,1607167915,987167468,1816402316,1246189591],W=new Array(160);function Sha512(){this.init(),this._w=W,Hash.call(this,128,112)}function Ch(x,y,z){return z^x&(y^z)}function maj(x,y,z){return x&y|z&(x|y)}function sigma0(x,xl){return(x>>>28|xl<<4)^(xl>>>2|x<<30)^(xl>>>7|x<<25)}function sigma1(x,xl){return(x>>>14|xl<<18)^(x>>>18|xl<<14)^(xl>>>9|x<<23)}function Gamma0(x,xl){return(x>>>1|xl<<31)^(x>>>8|xl<<24)^x>>>7}function Gamma0l(x,xl){return(x>>>1|xl<<31)^(x>>>8|xl<<24)^(x>>>7|xl<<25)}function Gamma1(x,xl){return(x>>>19|xl<<13)^(xl>>>29|x<<3)^x>>>6}function Gamma1l(x,xl){return(x>>>19|xl<<13)^(xl>>>29|x<<3)^(x>>>6|xl<<26)}function getCarry(a,b){return a>>>0<b>>>0?1:0}inherits(Sha512,Hash),Sha512.prototype.init=function(){return this._ah=1779033703,this._bh=3144134277,this._ch=1013904242,this._dh=2773480762,this._eh=1359893119,this._fh=2600822924,this._gh=528734635,this._hh=1541459225,this._al=4089235720,this._bl=2227873595,this._cl=4271175723,this._dl=1595750129,this._el=2917565137,this._fl=725511199,this._gl=4215389547,this._hl=327033209,this},Sha512.prototype._update=function(M){for(var w=this._w,ah=0|this._ah,bh=0|this._bh,ch=0|this._ch,dh=0|this._dh,eh=0|this._eh,fh=0|this._fh,gh=0|this._gh,hh=0|this._hh,al=0|this._al,bl=0|this._bl,cl=0|this._cl,dl=0|this._dl,el=0|this._el,fl=0|this._fl,gl=0|this._gl,hl=0|this._hl,i=0;i<32;i+=2)w[i]=M.readInt32BE(4*i),w[i+1]=M.readInt32BE(4*i+4);for(;i<160;i+=2){var xh=w[i-30],xl=w[i-30+1],gamma0=Gamma0(xh,xl),gamma0l=Gamma0l(xl,xh),gamma1=Gamma1(xh=w[i-4],xl=w[i-4+1]),gamma1l=Gamma1l(xl,xh),Wi7h=w[i-14],Wi7l=w[i-14+1],Wi16h=w[i-32],Wi16l=w[i-32+1],Wil=gamma0l+Wi7l|0,Wih=gamma0+Wi7h+getCarry(Wil,gamma0l)|0;Wih=(Wih=Wih+gamma1+getCarry(Wil=Wil+gamma1l|0,gamma1l)|0)+Wi16h+getCarry(Wil=Wil+Wi16l|0,Wi16l)|0,w[i]=Wih,w[i+1]=Wil}for(var j=0;j<160;j+=2){Wih=w[j],Wil=w[j+1];var majh=maj(ah,bh,ch),majl=maj(al,bl,cl),sigma0h=sigma0(ah,al),sigma0l=sigma0(al,ah),sigma1h=sigma1(eh,el),sigma1l=sigma1(el,eh),Kih=K[j],Kil=K[j+1],chh=Ch(eh,fh,gh),chl=Ch(el,fl,gl),t1l=hl+sigma1l|0,t1h=hh+sigma1h+getCarry(t1l,hl)|0;t1h=(t1h=(t1h=t1h+chh+getCarry(t1l=t1l+chl|0,chl)|0)+Kih+getCarry(t1l=t1l+Kil|0,Kil)|0)+Wih+getCarry(t1l=t1l+Wil|0,Wil)|0;var t2l=sigma0l+majl|0,t2h=sigma0h+majh+getCarry(t2l,sigma0l)|0;hh=gh,hl=gl,gh=fh,gl=fl,fh=eh,fl=el,eh=dh+t1h+getCarry(el=dl+t1l|0,dl)|0,dh=ch,dl=cl,ch=bh,cl=bl,bh=ah,bl=al,ah=t1h+t2h+getCarry(al=t1l+t2l|0,t1l)|0}this._al=this._al+al|0,this._bl=this._bl+bl|0,this._cl=this._cl+cl|0,this._dl=this._dl+dl|0,this._el=this._el+el|0,this._fl=this._fl+fl|0,this._gl=this._gl+gl|0,this._hl=this._hl+hl|0,this._ah=this._ah+ah+getCarry(this._al,al)|0,this._bh=this._bh+bh+getCarry(this._bl,bl)|0,this._ch=this._ch+ch+getCarry(this._cl,cl)|0,this._dh=this._dh+dh+getCarry(this._dl,dl)|0,this._eh=this._eh+eh+getCarry(this._el,el)|0,this._fh=this._fh+fh+getCarry(this._fl,fl)|0,this._gh=this._gh+gh+getCarry(this._gl,gl)|0,this._hh=this._hh+hh+getCarry(this._hl,hl)|0},Sha512.prototype._hash=function(){var H=Buffer.allocUnsafe(64);function writeInt64BE(h,l,offset){H.writeInt32BE(h,offset),H.writeInt32BE(l,offset+4)}return writeInt64BE(this._ah,this._al,0),writeInt64BE(this._bh,this._bl,8),writeInt64BE(this._ch,this._cl,16),writeInt64BE(this._dh,this._dl,24),writeInt64BE(this._eh,this._el,32),writeInt64BE(this._fh,this._fl,40),writeInt64BE(this._gh,this._gl,48),writeInt64BE(this._hh,this._hl,56),H},module.exports=Sha512;

/***/ }),

/***/ 200491:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

"use strict";
var Buffer=(__webpack_require__(572019).Buffer),isEncoding=Buffer.isEncoding||function(encoding){switch((encoding=""+encoding)&&encoding.toLowerCase()){case"hex":case"utf8":case"utf-8":case"ascii":case"binary":case"base64":case"ucs2":case"ucs-2":case"utf16le":case"utf-16le":case"raw":return!0;default:return!1}};function _normalizeEncoding(enc){if(!enc)return"utf8";for(var retried;;)switch(enc){case"utf8":case"utf-8":return"utf8";case"ucs2":case"ucs-2":case"utf16le":case"utf-16le":return"utf16le";case"latin1":case"binary":return"latin1";case"base64":case"ascii":case"hex":return enc;default:if(retried)return;enc=(""+enc).toLowerCase(),retried=!0}}function normalizeEncoding(enc){var nenc=_normalizeEncoding(enc);if("string"!=typeof nenc&&(Buffer.isEncoding===isEncoding||!isEncoding(enc)))throw new Error("Unknown encoding: "+enc);return nenc||enc}function StringDecoder(encoding){var nb;switch(this.encoding=normalizeEncoding(encoding),this.encoding){case"utf16le":this.text=utf16Text,this.end=utf16End,nb=4;break;case"utf8":this.fillLast=utf8FillLast,nb=4;break;case"base64":this.text=base64Text,this.end=base64End,nb=3;break;default:return this.write=simpleWrite,void(this.end=simpleEnd)}this.lastNeed=0,this.lastTotal=0,this.lastChar=Buffer.allocUnsafe(nb)}function utf8CheckByte(byte){return byte<=127?0:byte>>5==6?2:byte>>4==14?3:byte>>3==30?4:byte>>6==2?-1:-2}function utf8CheckIncomplete(self,buf,i){var j=buf.length-1;if(j<i)return 0;var nb=utf8CheckByte(buf[j]);return nb>=0?(nb>0&&(self.lastNeed=nb-1),nb):--j<i||-2===nb?0:(nb=utf8CheckByte(buf[j]))>=0?(nb>0&&(self.lastNeed=nb-2),nb):--j<i||-2===nb?0:(nb=utf8CheckByte(buf[j]))>=0?(nb>0&&(2===nb?nb=0:self.lastNeed=nb-3),nb):0}function utf8CheckExtraBytes(self,buf,p){if(128!=(192&buf[0]))return self.lastNeed=0,"�";if(self.lastNeed>1&&buf.length>1){if(128!=(192&buf[1]))return self.lastNeed=1,"�";if(self.lastNeed>2&&buf.length>2&&128!=(192&buf[2]))return self.lastNeed=2,"�"}}function utf8FillLast(buf){var p=this.lastTotal-this.lastNeed,r=utf8CheckExtraBytes(this,buf,p);return void 0!==r?r:this.lastNeed<=buf.length?(buf.copy(this.lastChar,p,0,this.lastNeed),this.lastChar.toString(this.encoding,0,this.lastTotal)):(buf.copy(this.lastChar,p,0,buf.length),void(this.lastNeed-=buf.length))}function utf8Text(buf,i){var total=utf8CheckIncomplete(this,buf,i);if(!this.lastNeed)return buf.toString("utf8",i);this.lastTotal=total;var end=buf.length-(total-this.lastNeed);return buf.copy(this.lastChar,0,end),buf.toString("utf8",i,end)}function utf8End(buf){var r=buf&&buf.length?this.write(buf):"";return this.lastNeed?r+"�":r}function utf16Text(buf,i){if((buf.length-i)%2==0){var r=buf.toString("utf16le",i);if(r){var c=r.charCodeAt(r.length-1);if(c>=55296&&c<=56319)return this.lastNeed=2,this.lastTotal=4,this.lastChar[0]=buf[buf.length-2],this.lastChar[1]=buf[buf.length-1],r.slice(0,-1)}return r}return this.lastNeed=1,this.lastTotal=2,this.lastChar[0]=buf[buf.length-1],buf.toString("utf16le",i,buf.length-1)}function utf16End(buf){var r=buf&&buf.length?this.write(buf):"";if(this.lastNeed){var end=this.lastTotal-this.lastNeed;return r+this.lastChar.toString("utf16le",0,end)}return r}function base64Text(buf,i){var n=(buf.length-i)%3;return 0===n?buf.toString("base64",i):(this.lastNeed=3-n,this.lastTotal=3,1===n?this.lastChar[0]=buf[buf.length-1]:(this.lastChar[0]=buf[buf.length-2],this.lastChar[1]=buf[buf.length-1]),buf.toString("base64",i,buf.length-n))}function base64End(buf){var r=buf&&buf.length?this.write(buf):"";return this.lastNeed?r+this.lastChar.toString("base64",0,3-this.lastNeed):r}function simpleWrite(buf){return buf.toString(this.encoding)}function simpleEnd(buf){return buf&&buf.length?this.write(buf):""}exports.s=StringDecoder,StringDecoder.prototype.write=function(buf){if(0===buf.length)return"";var r,i;if(this.lastNeed){if(void 0===(r=this.fillLast(buf)))return"";i=this.lastNeed,this.lastNeed=0}else i=0;return i<buf.length?r?r+this.text(buf,i):this.text(buf,i):r||""},StringDecoder.prototype.end=utf8End,StringDecoder.prototype.text=utf8Text,StringDecoder.prototype.fillLast=function(buf){if(this.lastNeed<=buf.length)return buf.copy(this.lastChar,this.lastTotal-this.lastNeed,0,this.lastNeed),this.lastChar.toString(this.encoding,0,this.lastTotal);buf.copy(this.lastChar,this.lastTotal-this.lastNeed,0,buf.length),this.lastNeed-=buf.length};

/***/ }),

/***/ 74427:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var Buffer=(__webpack_require__(572019).Buffer),isArray=__webpack_require__(488929),typedArrayBuffer=__webpack_require__(965672),isView=ArrayBuffer.isView||function(obj){try{return typedArrayBuffer(obj),!0}catch(e){return!1}},useUint8Array="undefined"!=typeof Uint8Array,useArrayBuffer="undefined"!=typeof ArrayBuffer&&"undefined"!=typeof Uint8Array,useFromArrayBuffer=useArrayBuffer&&(Buffer.prototype instanceof Uint8Array||Buffer.TYPED_ARRAY_SUPPORT);module.exports=function(data,encoding){if(data instanceof Buffer)return data;if("string"==typeof data)return Buffer.from(data,encoding);if(useArrayBuffer&&isView(data)){if(0===data.byteLength)return Buffer.alloc(0);if(useFromArrayBuffer){var res=Buffer.from(data.buffer,data.byteOffset,data.byteLength);if(res.byteLength===data.byteLength)return res}var uint8=data instanceof Uint8Array?data:new Uint8Array(data.buffer,data.byteOffset,data.byteLength),result=Buffer.from(uint8);if(result.length===data.byteLength)return result}if(useUint8Array&&data instanceof Uint8Array)return Buffer.from(data);var isArr=isArray(data);if(isArr)for(var i=0;i<data.length;i+=1){var x=data[i];if("number"!=typeof x||x<0||x>255||~~x!==x)throw new RangeError("Array items must be numbers in the range 0-255.")}if(isArr||Buffer.isBuffer(data)&&data.constructor&&"function"==typeof data.constructor.isBuffer&&data.constructor.isBuffer(data))return Buffer.from(data);throw new TypeError('The "data" argument must be a string, an Array, a Buffer, a Uint8Array, or a DataView.')};

/***/ }),

/***/ 965672:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var $TypeError=__webpack_require__(868585),callBound=__webpack_require__(550083),$typedArrayBuffer=callBound("TypedArray.prototype.buffer",!0),isTypedArray=__webpack_require__(776504);module.exports=$typedArrayBuffer||function(x){if(!isTypedArray(x))throw new $TypeError("Not a Typed Array");return x.buffer};

/***/ }),

/***/ 568027:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

function deprecate(fn,msg){if(config("noDeprecation"))return fn;var warned=!1;return function(){if(!warned){if(config("throwDeprecation"))throw new Error(msg);config("traceDeprecation")?console.trace(msg):console.warn(msg),warned=!0}return fn.apply(this,arguments)}}function config(name){try{if(!__webpack_require__.g.localStorage)return!1}catch(_){return!1}var val=__webpack_require__.g.localStorage[name];return null!=val&&"true"===String(val).toLowerCase()}module.exports=deprecate;

/***/ }),

/***/ 313269:
/***/ ((module) => {

module.exports=extend;var hasOwnProperty=Object.prototype.hasOwnProperty;function extend(){for(var target={},i=0;i<arguments.length;i++){var source=arguments[i];for(var key in source)hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target}

/***/ }),

/***/ 40435:
/***/ ((module) => {

"use strict";
module.exports=function(Yallist){Yallist.prototype[Symbol.iterator]=function*(){for(let walker=this.head;walker;walker=walker.next)yield walker.value}};

/***/ }),

/***/ 436887:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
function Yallist(list){var self=this;if(self instanceof Yallist||(self=new Yallist),self.tail=null,self.head=null,self.length=0,list&&"function"==typeof list.forEach)list.forEach((function(item){self.push(item)}));else if(arguments.length>0)for(var i=0,l=arguments.length;i<l;i++)self.push(arguments[i]);return self}function insert(self,node,value){var inserted=node===self.head?new Node(value,null,node,self):new Node(value,node,node.next,self);return null===inserted.next&&(self.tail=inserted),null===inserted.prev&&(self.head=inserted),self.length++,inserted}function push(self,item){self.tail=new Node(item,self.tail,null,self),self.head||(self.head=self.tail),self.length++}function unshift(self,item){self.head=new Node(item,null,self.head,self),self.tail||(self.tail=self.head),self.length++}function Node(value,prev,next,list){if(!(this instanceof Node))return new Node(value,prev,next,list);this.list=list,this.value=value,prev?(prev.next=this,this.prev=prev):this.prev=null,next?(next.prev=this,this.next=next):this.next=null}module.exports=Yallist,Yallist.Node=Node,Yallist.create=Yallist,Yallist.prototype.removeNode=function(node){if(node.list!==this)throw new Error("removing node which does not belong to this list");var next=node.next,prev=node.prev;return next&&(next.prev=prev),prev&&(prev.next=next),node===this.head&&(this.head=next),node===this.tail&&(this.tail=prev),node.list.length--,node.next=null,node.prev=null,node.list=null,next},Yallist.prototype.unshiftNode=function(node){if(node!==this.head){node.list&&node.list.removeNode(node);var head=this.head;node.list=this,node.next=head,head&&(head.prev=node),this.head=node,this.tail||(this.tail=node),this.length++}},Yallist.prototype.pushNode=function(node){if(node!==this.tail){node.list&&node.list.removeNode(node);var tail=this.tail;node.list=this,node.prev=tail,tail&&(tail.next=node),this.tail=node,this.head||(this.head=node),this.length++}},Yallist.prototype.push=function(){for(var i=0,l=arguments.length;i<l;i++)push(this,arguments[i]);return this.length},Yallist.prototype.unshift=function(){for(var i=0,l=arguments.length;i<l;i++)unshift(this,arguments[i]);return this.length},Yallist.prototype.pop=function(){if(this.tail){var res=this.tail.value;return this.tail=this.tail.prev,this.tail?this.tail.next=null:this.head=null,this.length--,res}},Yallist.prototype.shift=function(){if(this.head){var res=this.head.value;return this.head=this.head.next,this.head?this.head.prev=null:this.tail=null,this.length--,res}},Yallist.prototype.forEach=function(fn,thisp){thisp=thisp||this;for(var walker=this.head,i=0;null!==walker;i++)fn.call(thisp,walker.value,i,this),walker=walker.next},Yallist.prototype.forEachReverse=function(fn,thisp){thisp=thisp||this;for(var walker=this.tail,i=this.length-1;null!==walker;i--)fn.call(thisp,walker.value,i,this),walker=walker.prev},Yallist.prototype.get=function(n){for(var i=0,walker=this.head;null!==walker&&i<n;i++)walker=walker.next;if(i===n&&null!==walker)return walker.value},Yallist.prototype.getReverse=function(n){for(var i=0,walker=this.tail;null!==walker&&i<n;i++)walker=walker.prev;if(i===n&&null!==walker)return walker.value},Yallist.prototype.map=function(fn,thisp){thisp=thisp||this;for(var res=new Yallist,walker=this.head;null!==walker;)res.push(fn.call(thisp,walker.value,this)),walker=walker.next;return res},Yallist.prototype.mapReverse=function(fn,thisp){thisp=thisp||this;for(var res=new Yallist,walker=this.tail;null!==walker;)res.push(fn.call(thisp,walker.value,this)),walker=walker.prev;return res},Yallist.prototype.reduce=function(fn,initial){var acc,walker=this.head;if(arguments.length>1)acc=initial;else{if(!this.head)throw new TypeError("Reduce of empty list with no initial value");walker=this.head.next,acc=this.head.value}for(var i=0;null!==walker;i++)acc=fn(acc,walker.value,i),walker=walker.next;return acc},Yallist.prototype.reduceReverse=function(fn,initial){var acc,walker=this.tail;if(arguments.length>1)acc=initial;else{if(!this.tail)throw new TypeError("Reduce of empty list with no initial value");walker=this.tail.prev,acc=this.tail.value}for(var i=this.length-1;null!==walker;i--)acc=fn(acc,walker.value,i),walker=walker.prev;return acc},Yallist.prototype.toArray=function(){for(var arr=new Array(this.length),i=0,walker=this.head;null!==walker;i++)arr[i]=walker.value,walker=walker.next;return arr},Yallist.prototype.toArrayReverse=function(){for(var arr=new Array(this.length),i=0,walker=this.tail;null!==walker;i++)arr[i]=walker.value,walker=walker.prev;return arr},Yallist.prototype.slice=function(from,to){(to=to||this.length)<0&&(to+=this.length),(from=from||0)<0&&(from+=this.length);var ret=new Yallist;if(to<from||to<0)return ret;from<0&&(from=0),to>this.length&&(to=this.length);for(var i=0,walker=this.head;null!==walker&&i<from;i++)walker=walker.next;for(;null!==walker&&i<to;i++,walker=walker.next)ret.push(walker.value);return ret},Yallist.prototype.sliceReverse=function(from,to){(to=to||this.length)<0&&(to+=this.length),(from=from||0)<0&&(from+=this.length);var ret=new Yallist;if(to<from||to<0)return ret;from<0&&(from=0),to>this.length&&(to=this.length);for(var i=this.length,walker=this.tail;null!==walker&&i>to;i--)walker=walker.prev;for(;null!==walker&&i>from;i--,walker=walker.prev)ret.push(walker.value);return ret},Yallist.prototype.splice=function(start,deleteCount,...nodes){start>this.length&&(start=this.length-1),start<0&&(start=this.length+start);for(var i=0,walker=this.head;null!==walker&&i<start;i++)walker=walker.next;var ret=[];for(i=0;walker&&i<deleteCount;i++)ret.push(walker.value),walker=this.removeNode(walker);null===walker&&(walker=this.tail),walker!==this.head&&walker!==this.tail&&(walker=walker.prev);for(i=0;i<nodes.length;i++)walker=insert(this,walker,nodes[i]);return ret},Yallist.prototype.reverse=function(){for(var head=this.head,tail=this.tail,walker=head;null!==walker;walker=walker.prev){var p=walker.prev;walker.prev=walker.next,walker.next=p}return this.head=tail,this.tail=head,this};try{__webpack_require__(40435)(Yallist)}catch(er){}

/***/ }),

/***/ 543173:
/***/ ((module, __unused_webpack_exports, __webpack_require__) => {

"use strict";
var possibleNames=__webpack_require__(92674),g="undefined"==typeof globalThis?__webpack_require__.g:globalThis;module.exports=function(){for(var out=[],i=0;i<possibleNames.length;i++)"function"==typeof g[possibleNames[i]]&&(out[out.length]=possibleNames[i]);return out};

/***/ }),

/***/ 729249:
/***/ ((__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Struct: () => (/* binding */ Struct),
/* harmony export */   StructError: () => (/* binding */ StructError),
/* harmony export */   any: () => (/* binding */ any),
/* harmony export */   array: () => (/* binding */ array),
/* harmony export */   assert: () => (/* binding */ assert),
/* harmony export */   assign: () => (/* binding */ assign),
/* harmony export */   bigint: () => (/* binding */ bigint),
/* harmony export */   boolean: () => (/* binding */ boolean),
/* harmony export */   coerce: () => (/* binding */ coerce),
/* harmony export */   create: () => (/* binding */ create),
/* harmony export */   date: () => (/* binding */ date),
/* harmony export */   defaulted: () => (/* binding */ defaulted),
/* harmony export */   define: () => (/* binding */ define),
/* harmony export */   deprecated: () => (/* binding */ deprecated),
/* harmony export */   dynamic: () => (/* binding */ dynamic),
/* harmony export */   empty: () => (/* binding */ empty),
/* harmony export */   enums: () => (/* binding */ enums),
/* harmony export */   func: () => (/* binding */ func),
/* harmony export */   instance: () => (/* binding */ instance),
/* harmony export */   integer: () => (/* binding */ integer),
/* harmony export */   intersection: () => (/* binding */ intersection),
/* harmony export */   is: () => (/* binding */ is),
/* harmony export */   lazy: () => (/* binding */ lazy),
/* harmony export */   literal: () => (/* binding */ literal),
/* harmony export */   map: () => (/* binding */ map),
/* harmony export */   mask: () => (/* binding */ mask),
/* harmony export */   max: () => (/* binding */ max),
/* harmony export */   min: () => (/* binding */ min),
/* harmony export */   never: () => (/* binding */ never),
/* harmony export */   nonempty: () => (/* binding */ nonempty),
/* harmony export */   nullable: () => (/* binding */ nullable),
/* harmony export */   number: () => (/* binding */ number),
/* harmony export */   object: () => (/* binding */ object),
/* harmony export */   omit: () => (/* binding */ omit),
/* harmony export */   optional: () => (/* binding */ optional),
/* harmony export */   partial: () => (/* binding */ partial),
/* harmony export */   pattern: () => (/* binding */ pattern),
/* harmony export */   pick: () => (/* binding */ pick),
/* harmony export */   record: () => (/* binding */ record),
/* harmony export */   refine: () => (/* binding */ refine),
/* harmony export */   regexp: () => (/* binding */ regexp),
/* harmony export */   set: () => (/* binding */ set),
/* harmony export */   size: () => (/* binding */ size),
/* harmony export */   string: () => (/* binding */ string),
/* harmony export */   struct: () => (/* binding */ struct),
/* harmony export */   trimmed: () => (/* binding */ trimmed),
/* harmony export */   tuple: () => (/* binding */ tuple),
/* harmony export */   type: () => (/* binding */ type),
/* harmony export */   union: () => (/* binding */ union),
/* harmony export */   unknown: () => (/* binding */ unknown),
/* harmony export */   validate: () => (/* binding */ validate)
/* harmony export */ });
/**
 * A `StructFailure` represents a single specific failure in validation.
 */
/**
 * `StructError` objects are thrown (or returned) when validation fails.
 *
 * Validation logic is design to exit early for maximum performance. The error
 * represents the first error encountered during validation. For more detail,
 * the `error.failures` property is a generator function that can be run to
 * continue validation and receive all the failures in the data.
 */
class StructError extends TypeError {
    constructor(failure, failures) {
        let cached;
        const { message, explanation, ...rest } = failure;
        const { path } = failure;
        const msg = path.length === 0 ? message : `At path: ${path.join('.')} -- ${message}`;
        super(explanation ?? msg);
        if (explanation != null)
            this.cause = msg;
        Object.assign(this, rest);
        this.name = this.constructor.name;
        this.failures = () => {
            return (cached ?? (cached = [failure, ...failures()]));
        };
    }
}

/**
 * Check if a value is an iterator.
 */
function isIterable(x) {
    return isObject(x) && typeof x[Symbol.iterator] === 'function';
}
/**
 * Check if a value is a plain object.
 */
function isObject(x) {
    return typeof x === 'object' && x != null;
}
/**
 * Check if a value is a plain object.
 */
function isPlainObject(x) {
    if (Object.prototype.toString.call(x) !== '[object Object]') {
        return false;
    }
    const prototype = Object.getPrototypeOf(x);
    return prototype === null || prototype === Object.prototype;
}
/**
 * Return a value as a printable string.
 */
function print(value) {
    if (typeof value === 'symbol') {
        return value.toString();
    }
    return typeof value === 'string' ? JSON.stringify(value) : `${value}`;
}
/**
 * Shifts (removes and returns) the first value from the `input` iterator.
 * Like `Array.prototype.shift()` but for an `Iterator`.
 */
function shiftIterator(input) {
    const { done, value } = input.next();
    return done ? undefined : value;
}
/**
 * Convert a single validation result to a failure.
 */
function toFailure(result, context, struct, value) {
    if (result === true) {
        return;
    }
    else if (result === false) {
        result = {};
    }
    else if (typeof result === 'string') {
        result = { message: result };
    }
    const { path, branch } = context;
    const { type } = struct;
    const { refinement, message = `Expected a value of type \`${type}\`${refinement ? ` with refinement \`${refinement}\`` : ''}, but received: \`${print(value)}\``, } = result;
    return {
        value,
        type,
        refinement,
        key: path[path.length - 1],
        path,
        branch,
        ...result,
        message,
    };
}
/**
 * Convert a validation result to an iterable of failures.
 */
function* toFailures(result, context, struct, value) {
    if (!isIterable(result)) {
        result = [result];
    }
    for (const r of result) {
        const failure = toFailure(r, context, struct, value);
        if (failure) {
            yield failure;
        }
    }
}
/**
 * Check a value against a struct, traversing deeply into nested values, and
 * returning an iterator of failures or success.
 */
function* run(value, struct, options = {}) {
    const { path = [], branch = [value], coerce = false, mask = false } = options;
    const ctx = { path, branch };
    if (coerce) {
        value = struct.coercer(value, ctx);
        if (mask &&
            struct.type !== 'type' &&
            isObject(struct.schema) &&
            isObject(value) &&
            !Array.isArray(value)) {
            for (const key in value) {
                if (struct.schema[key] === undefined) {
                    delete value[key];
                }
            }
        }
    }
    let status = 'valid';
    for (const failure of struct.validator(value, ctx)) {
        failure.explanation = options.message;
        status = 'not_valid';
        yield [failure, undefined];
    }
    for (let [k, v, s] of struct.entries(value, ctx)) {
        const ts = run(v, s, {
            path: k === undefined ? path : [...path, k],
            branch: k === undefined ? branch : [...branch, v],
            coerce,
            mask,
            message: options.message,
        });
        for (const t of ts) {
            if (t[0]) {
                status = t[0].refinement != null ? 'not_refined' : 'not_valid';
                yield [t[0], undefined];
            }
            else if (coerce) {
                v = t[1];
                if (k === undefined) {
                    value = v;
                }
                else if (value instanceof Map) {
                    value.set(k, v);
                }
                else if (value instanceof Set) {
                    value.add(v);
                }
                else if (isObject(value)) {
                    if (v !== undefined || k in value)
                        value[k] = v;
                }
            }
        }
    }
    if (status !== 'not_valid') {
        for (const failure of struct.refiner(value, ctx)) {
            failure.explanation = options.message;
            status = 'not_refined';
            yield [failure, undefined];
        }
    }
    if (status === 'valid') {
        yield [undefined, value];
    }
}

/**
 * `Struct` objects encapsulate the validation logic for a specific type of
 * values. Once constructed, you use the `assert`, `is` or `validate` helpers to
 * validate unknown input data against the struct.
 */
class Struct {
    constructor(props) {
        const { type, schema, validator, refiner, coercer = (value) => value, entries = function* () { }, } = props;
        this.type = type;
        this.schema = schema;
        this.entries = entries;
        this.coercer = coercer;
        if (validator) {
            this.validator = (value, context) => {
                const result = validator(value, context);
                return toFailures(result, context, this, value);
            };
        }
        else {
            this.validator = () => [];
        }
        if (refiner) {
            this.refiner = (value, context) => {
                const result = refiner(value, context);
                return toFailures(result, context, this, value);
            };
        }
        else {
            this.refiner = () => [];
        }
    }
    /**
     * Assert that a value passes the struct's validation, throwing if it doesn't.
     */
    assert(value, message) {
        return assert(value, this, message);
    }
    /**
     * Create a value with the struct's coercion logic, then validate it.
     */
    create(value, message) {
        return create(value, this, message);
    }
    /**
     * Check if a value passes the struct's validation.
     */
    is(value) {
        return is(value, this);
    }
    /**
     * Mask a value, coercing and validating it, but returning only the subset of
     * properties defined by the struct's schema.
     */
    mask(value, message) {
        return mask(value, this, message);
    }
    /**
     * Validate a value with the struct's validation logic, returning a tuple
     * representing the result.
     *
     * You may optionally pass `true` for the `withCoercion` argument to coerce
     * the value before attempting to validate it. If you do, the result will
     * contain the coerced result when successful.
     */
    validate(value, options = {}) {
        return validate(value, this, options);
    }
}
/**
 * Assert that a value passes a struct, throwing if it doesn't.
 */
function assert(value, struct, message) {
    const result = validate(value, struct, { message });
    if (result[0]) {
        throw result[0];
    }
}
/**
 * Create a value with the coercion logic of struct and validate it.
 */
function create(value, struct, message) {
    const result = validate(value, struct, { coerce: true, message });
    if (result[0]) {
        throw result[0];
    }
    else {
        return result[1];
    }
}
/**
 * Mask a value, returning only the subset of properties defined by a struct.
 */
function mask(value, struct, message) {
    const result = validate(value, struct, { coerce: true, mask: true, message });
    if (result[0]) {
        throw result[0];
    }
    else {
        return result[1];
    }
}
/**
 * Check if a value passes a struct.
 */
function is(value, struct) {
    const result = validate(value, struct);
    return !result[0];
}
/**
 * Validate a value against a struct, returning an error if invalid, or the
 * value (with potential coercion) if valid.
 */
function validate(value, struct, options = {}) {
    const tuples = run(value, struct, options);
    const tuple = shiftIterator(tuples);
    if (tuple[0]) {
        const error = new StructError(tuple[0], function* () {
            for (const t of tuples) {
                if (t[0]) {
                    yield t[0];
                }
            }
        });
        return [error, undefined];
    }
    else {
        const v = tuple[1];
        return [undefined, v];
    }
}

function assign(...Structs) {
    const isType = Structs[0].type === 'type';
    const schemas = Structs.map((s) => s.schema);
    const schema = Object.assign({}, ...schemas);
    return isType ? type(schema) : object(schema);
}
/**
 * Define a new struct type with a custom validation function.
 */
function define(name, validator) {
    return new Struct({ type: name, schema: null, validator });
}
/**
 * Create a new struct based on an existing struct, but the value is allowed to
 * be `undefined`. `log` will be called if the value is not `undefined`.
 */
function deprecated(struct, log) {
    return new Struct({
        ...struct,
        refiner: (value, ctx) => value === undefined || struct.refiner(value, ctx),
        validator(value, ctx) {
            if (value === undefined) {
                return true;
            }
            else {
                log(value, ctx);
                return struct.validator(value, ctx);
            }
        },
    });
}
/**
 * Create a struct with dynamic validation logic.
 *
 * The callback will receive the value currently being validated, and must
 * return a struct object to validate it with. This can be useful to model
 * validation logic that changes based on its input.
 */
function dynamic(fn) {
    return new Struct({
        type: 'dynamic',
        schema: null,
        *entries(value, ctx) {
            const struct = fn(value, ctx);
            yield* struct.entries(value, ctx);
        },
        validator(value, ctx) {
            const struct = fn(value, ctx);
            return struct.validator(value, ctx);
        },
        coercer(value, ctx) {
            const struct = fn(value, ctx);
            return struct.coercer(value, ctx);
        },
        refiner(value, ctx) {
            const struct = fn(value, ctx);
            return struct.refiner(value, ctx);
        },
    });
}
/**
 * Create a struct with lazily evaluated validation logic.
 *
 * The first time validation is run with the struct, the callback will be called
 * and must return a struct object to use. This is useful for cases where you
 * want to have self-referential structs for nested data structures to avoid a
 * circular definition problem.
 */
function lazy(fn) {
    let struct;
    return new Struct({
        type: 'lazy',
        schema: null,
        *entries(value, ctx) {
            struct ?? (struct = fn());
            yield* struct.entries(value, ctx);
        },
        validator(value, ctx) {
            struct ?? (struct = fn());
            return struct.validator(value, ctx);
        },
        coercer(value, ctx) {
            struct ?? (struct = fn());
            return struct.coercer(value, ctx);
        },
        refiner(value, ctx) {
            struct ?? (struct = fn());
            return struct.refiner(value, ctx);
        },
    });
}
/**
 * Create a new struct based on an existing object struct, but excluding
 * specific properties.
 *
 * Like TypeScript's `Omit` utility.
 */
function omit(struct, keys) {
    const { schema } = struct;
    const subschema = { ...schema };
    for (const key of keys) {
        delete subschema[key];
    }
    switch (struct.type) {
        case 'type':
            return type(subschema);
        default:
            return object(subschema);
    }
}
/**
 * Create a new struct based on an existing object struct, but with all of its
 * properties allowed to be `undefined`.
 *
 * Like TypeScript's `Partial` utility.
 */
function partial(struct) {
    const isStruct = struct instanceof Struct;
    const schema = isStruct ? { ...struct.schema } : { ...struct };
    for (const key in schema) {
        schema[key] = optional(schema[key]);
    }
    if (isStruct && struct.type === 'type') {
        return type(schema);
    }
    return object(schema);
}
/**
 * Create a new struct based on an existing object struct, but only including
 * specific properties.
 *
 * Like TypeScript's `Pick` utility.
 */
function pick(struct, keys) {
    const { schema } = struct;
    const subschema = {};
    for (const key of keys) {
        subschema[key] = schema[key];
    }
    switch (struct.type) {
        case 'type':
            return type(subschema);
        default:
            return object(subschema);
    }
}
/**
 * Define a new struct type with a custom validation function.
 *
 * @deprecated This function has been renamed to `define`.
 */
function struct(name, validator) {
    console.warn('superstruct@0.11 - The `struct` helper has been renamed to `define`.');
    return define(name, validator);
}

/**
 * Ensure that any value passes validation.
 */
function any() {
    return define('any', () => true);
}
function array(Element) {
    return new Struct({
        type: 'array',
        schema: Element,
        *entries(value) {
            if (Element && Array.isArray(value)) {
                for (const [i, v] of value.entries()) {
                    yield [i, v, Element];
                }
            }
        },
        coercer(value) {
            return Array.isArray(value) ? value.slice() : value;
        },
        validator(value) {
            return (Array.isArray(value) ||
                `Expected an array value, but received: ${print(value)}`);
        },
    });
}
/**
 * Ensure that a value is a bigint.
 */
function bigint() {
    return define('bigint', (value) => {
        return typeof value === 'bigint';
    });
}
/**
 * Ensure that a value is a boolean.
 */
function boolean() {
    return define('boolean', (value) => {
        return typeof value === 'boolean';
    });
}
/**
 * Ensure that a value is a valid `Date`.
 *
 * Note: this also ensures that the value is *not* an invalid `Date` object,
 * which can occur when parsing a date fails but still returns a `Date`.
 */
function date() {
    return define('date', (value) => {
        return ((value instanceof Date && !isNaN(value.getTime())) ||
            `Expected a valid \`Date\` object, but received: ${print(value)}`);
    });
}
function enums(values) {
    const schema = {};
    const description = values.map((v) => print(v)).join();
    for (const key of values) {
        schema[key] = key;
    }
    return new Struct({
        type: 'enums',
        schema,
        validator(value) {
            return (values.includes(value) ||
                `Expected one of \`${description}\`, but received: ${print(value)}`);
        },
    });
}
/**
 * Ensure that a value is a function.
 */
function func() {
    return define('func', (value) => {
        return (typeof value === 'function' ||
            `Expected a function, but received: ${print(value)}`);
    });
}
/**
 * Ensure that a value is an instance of a specific class.
 */
function instance(Class) {
    return define('instance', (value) => {
        return (value instanceof Class ||
            `Expected a \`${Class.name}\` instance, but received: ${print(value)}`);
    });
}
/**
 * Ensure that a value is an integer.
 */
function integer() {
    return define('integer', (value) => {
        return ((typeof value === 'number' && !isNaN(value) && Number.isInteger(value)) ||
            `Expected an integer, but received: ${print(value)}`);
    });
}
/**
 * Ensure that a value matches all of a set of types.
 */
function intersection(Structs) {
    return new Struct({
        type: 'intersection',
        schema: null,
        *entries(value, ctx) {
            for (const S of Structs) {
                yield* S.entries(value, ctx);
            }
        },
        *validator(value, ctx) {
            for (const S of Structs) {
                yield* S.validator(value, ctx);
            }
        },
        *refiner(value, ctx) {
            for (const S of Structs) {
                yield* S.refiner(value, ctx);
            }
        },
    });
}
function literal(constant) {
    const description = print(constant);
    const t = typeof constant;
    return new Struct({
        type: 'literal',
        schema: t === 'string' || t === 'number' || t === 'boolean' ? constant : null,
        validator(value) {
            return (value === constant ||
                `Expected the literal \`${description}\`, but received: ${print(value)}`);
        },
    });
}
function map(Key, Value) {
    return new Struct({
        type: 'map',
        schema: null,
        *entries(value) {
            if (Key && Value && value instanceof Map) {
                for (const [k, v] of value.entries()) {
                    yield [k, k, Key];
                    yield [k, v, Value];
                }
            }
        },
        coercer(value) {
            return value instanceof Map ? new Map(value) : value;
        },
        validator(value) {
            return (value instanceof Map ||
                `Expected a \`Map\` object, but received: ${print(value)}`);
        },
    });
}
/**
 * Ensure that no value ever passes validation.
 */
function never() {
    return define('never', () => false);
}
/**
 * Augment an existing struct to allow `null` values.
 */
function nullable(struct) {
    return new Struct({
        ...struct,
        validator: (value, ctx) => value === null || struct.validator(value, ctx),
        refiner: (value, ctx) => value === null || struct.refiner(value, ctx),
    });
}
/**
 * Ensure that a value is a number.
 */
function number() {
    return define('number', (value) => {
        return ((typeof value === 'number' && !isNaN(value)) ||
            `Expected a number, but received: ${print(value)}`);
    });
}
function object(schema) {
    const knowns = schema ? Object.keys(schema) : [];
    const Never = never();
    return new Struct({
        type: 'object',
        schema: schema ? schema : null,
        *entries(value) {
            if (schema && isObject(value)) {
                const unknowns = new Set(Object.keys(value));
                for (const key of knowns) {
                    unknowns.delete(key);
                    yield [key, value[key], schema[key]];
                }
                for (const key of unknowns) {
                    yield [key, value[key], Never];
                }
            }
        },
        validator(value) {
            return (isObject(value) || `Expected an object, but received: ${print(value)}`);
        },
        coercer(value) {
            return isObject(value) ? { ...value } : value;
        },
    });
}
/**
 * Augment a struct to allow `undefined` values.
 */
function optional(struct) {
    return new Struct({
        ...struct,
        validator: (value, ctx) => value === undefined || struct.validator(value, ctx),
        refiner: (value, ctx) => value === undefined || struct.refiner(value, ctx),
    });
}
/**
 * Ensure that a value is an object with keys and values of specific types, but
 * without ensuring any specific shape of properties.
 *
 * Like TypeScript's `Record` utility.
 */
function record(Key, Value) {
    return new Struct({
        type: 'record',
        schema: null,
        *entries(value) {
            if (isObject(value)) {
                for (const k in value) {
                    const v = value[k];
                    yield [k, k, Key];
                    yield [k, v, Value];
                }
            }
        },
        validator(value) {
            return (isObject(value) || `Expected an object, but received: ${print(value)}`);
        },
    });
}
/**
 * Ensure that a value is a `RegExp`.
 *
 * Note: this does not test the value against the regular expression! For that
 * you need to use the `pattern()` refinement.
 */
function regexp() {
    return define('regexp', (value) => {
        return value instanceof RegExp;
    });
}
function set(Element) {
    return new Struct({
        type: 'set',
        schema: null,
        *entries(value) {
            if (Element && value instanceof Set) {
                for (const v of value) {
                    yield [v, v, Element];
                }
            }
        },
        coercer(value) {
            return value instanceof Set ? new Set(value) : value;
        },
        validator(value) {
            return (value instanceof Set ||
                `Expected a \`Set\` object, but received: ${print(value)}`);
        },
    });
}
/**
 * Ensure that a value is a string.
 */
function string() {
    return define('string', (value) => {
        return (typeof value === 'string' ||
            `Expected a string, but received: ${print(value)}`);
    });
}
/**
 * Ensure that a value is a tuple of a specific length, and that each of its
 * elements is of a specific type.
 */
function tuple(Structs) {
    const Never = never();
    return new Struct({
        type: 'tuple',
        schema: null,
        *entries(value) {
            if (Array.isArray(value)) {
                const length = Math.max(Structs.length, value.length);
                for (let i = 0; i < length; i++) {
                    yield [i, value[i], Structs[i] || Never];
                }
            }
        },
        validator(value) {
            return (Array.isArray(value) ||
                `Expected an array, but received: ${print(value)}`);
        },
    });
}
/**
 * Ensure that a value has a set of known properties of specific types.
 *
 * Note: Unrecognized properties are allowed and untouched. This is similar to
 * how TypeScript's structural typing works.
 */
function type(schema) {
    const keys = Object.keys(schema);
    return new Struct({
        type: 'type',
        schema,
        *entries(value) {
            if (isObject(value)) {
                for (const k of keys) {
                    yield [k, value[k], schema[k]];
                }
            }
        },
        validator(value) {
            return (isObject(value) || `Expected an object, but received: ${print(value)}`);
        },
        coercer(value) {
            return isObject(value) ? { ...value } : value;
        },
    });
}
/**
 * Ensure that a value matches one of a set of types.
 */
function union(Structs) {
    const description = Structs.map((s) => s.type).join(' | ');
    return new Struct({
        type: 'union',
        schema: null,
        coercer(value) {
            for (const S of Structs) {
                const [error, coerced] = S.validate(value, { coerce: true });
                if (!error) {
                    return coerced;
                }
            }
            return value;
        },
        validator(value, ctx) {
            const failures = [];
            for (const S of Structs) {
                const [...tuples] = run(value, S, ctx);
                const [first] = tuples;
                if (!first[0]) {
                    return [];
                }
                else {
                    for (const [failure] of tuples) {
                        if (failure) {
                            failures.push(failure);
                        }
                    }
                }
            }
            return [
                `Expected the value to satisfy a union of \`${description}\`, but received: ${print(value)}`,
                ...failures,
            ];
        },
    });
}
/**
 * Ensure that any value passes validation, without widening its type to `any`.
 */
function unknown() {
    return define('unknown', () => true);
}

/**
 * Augment a `Struct` to add an additional coercion step to its input.
 *
 * This allows you to transform input data before validating it, to increase the
 * likelihood that it passes validation—for example for default values, parsing
 * different formats, etc.
 *
 * Note: You must use `create(value, Struct)` on the value to have the coercion
 * take effect! Using simply `assert()` or `is()` will not use coercion.
 */
function coerce(struct, condition, coercer) {
    return new Struct({
        ...struct,
        coercer: (value, ctx) => {
            return is(value, condition)
                ? struct.coercer(coercer(value, ctx), ctx)
                : struct.coercer(value, ctx);
        },
    });
}
/**
 * Augment a struct to replace `undefined` values with a default.
 *
 * Note: You must use `create(value, Struct)` on the value to have the coercion
 * take effect! Using simply `assert()` or `is()` will not use coercion.
 */
function defaulted(struct, fallback, options = {}) {
    return coerce(struct, unknown(), (x) => {
        const f = typeof fallback === 'function' ? fallback() : fallback;
        if (x === undefined) {
            return f;
        }
        if (!options.strict && isPlainObject(x) && isPlainObject(f)) {
            const ret = { ...x };
            let changed = false;
            for (const key in f) {
                if (ret[key] === undefined) {
                    ret[key] = f[key];
                    changed = true;
                }
            }
            if (changed) {
                return ret;
            }
        }
        return x;
    });
}
/**
 * Augment a struct to trim string inputs.
 *
 * Note: You must use `create(value, Struct)` on the value to have the coercion
 * take effect! Using simply `assert()` or `is()` will not use coercion.
 */
function trimmed(struct) {
    return coerce(struct, string(), (x) => x.trim());
}

/**
 * Ensure that a string, array, map, or set is empty.
 */
function empty(struct) {
    return refine(struct, 'empty', (value) => {
        const size = getSize(value);
        return (size === 0 ||
            `Expected an empty ${struct.type} but received one with a size of \`${size}\``);
    });
}
function getSize(value) {
    if (value instanceof Map || value instanceof Set) {
        return value.size;
    }
    else {
        return value.length;
    }
}
/**
 * Ensure that a number or date is below a threshold.
 */
function max(struct, threshold, options = {}) {
    const { exclusive } = options;
    return refine(struct, 'max', (value) => {
        return exclusive
            ? value < threshold
            : value <= threshold ||
                `Expected a ${struct.type} less than ${exclusive ? '' : 'or equal to '}${threshold} but received \`${value}\``;
    });
}
/**
 * Ensure that a number or date is above a threshold.
 */
function min(struct, threshold, options = {}) {
    const { exclusive } = options;
    return refine(struct, 'min', (value) => {
        return exclusive
            ? value > threshold
            : value >= threshold ||
                `Expected a ${struct.type} greater than ${exclusive ? '' : 'or equal to '}${threshold} but received \`${value}\``;
    });
}
/**
 * Ensure that a string, array, map or set is not empty.
 */
function nonempty(struct) {
    return refine(struct, 'nonempty', (value) => {
        const size = getSize(value);
        return (size > 0 || `Expected a nonempty ${struct.type} but received an empty one`);
    });
}
/**
 * Ensure that a string matches a regular expression.
 */
function pattern(struct, regexp) {
    return refine(struct, 'pattern', (value) => {
        return (regexp.test(value) ||
            `Expected a ${struct.type} matching \`/${regexp.source}/\` but received "${value}"`);
    });
}
/**
 * Ensure that a string, array, number, date, map, or set has a size (or length, or time) between `min` and `max`.
 */
function size(struct, min, max = min) {
    const expected = `Expected a ${struct.type}`;
    const of = min === max ? `of \`${min}\`` : `between \`${min}\` and \`${max}\``;
    return refine(struct, 'size', (value) => {
        if (typeof value === 'number' || value instanceof Date) {
            return ((min <= value && value <= max) ||
                `${expected} ${of} but received \`${value}\``);
        }
        else if (value instanceof Map || value instanceof Set) {
            const { size } = value;
            return ((min <= size && size <= max) ||
                `${expected} with a size ${of} but received one with a size of \`${size}\``);
        }
        else {
            const { length } = value;
            return ((min <= length && length <= max) ||
                `${expected} with a length ${of} but received one with a length of \`${length}\``);
        }
    });
}
/**
 * Augment a `Struct` to add an additional refinement to the validation.
 *
 * The refiner function is guaranteed to receive a value of the struct's type,
 * because the struct's existing validation will already have passed. This
 * allows you to layer additional validation on top of existing structs.
 */
function refine(struct, name, refiner) {
    return new Struct({
        ...struct,
        *refiner(value, ctx) {
            yield* struct.refiner(value, ctx);
            const result = refiner(value, ctx);
            const failures = toFailures(result, ctx, struct, value);
            for (const failure of failures) {
                yield { ...failure, refinement: name };
            }
        },
    });
}


//# sourceMappingURL=index.mjs.map


/***/ })

}]);