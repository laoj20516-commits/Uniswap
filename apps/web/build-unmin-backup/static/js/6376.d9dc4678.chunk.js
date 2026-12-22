"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[6376],{

/***/ 986376:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:!0}),exports.SafeAppProvider=void 0;var provider_1=__webpack_require__(485338);Object.defineProperty(exports, "SafeAppProvider", ({enumerable:!0,get:function(){return provider_1.SafeAppProvider}}));

/***/ }),

/***/ 485338:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

Object.defineProperty(exports, "__esModule", ({value:!0})),exports.SafeAppProvider=void 0;const events_1=__webpack_require__(876620),utils_1=__webpack_require__(731982);class SafeAppProvider extends events_1.EventEmitter{constructor(safe,sdk){super(),this.submittedTxs=new Map,this.safe=safe,this.sdk=sdk}async connect(){this.emit("connect",{chainId:this.chainId})}async disconnect(){}get chainId(){return this.safe.chainId}async request(request){const{method:method,params:params=[]}=request;switch(method){case"eth_accounts":return[this.safe.safeAddress];case"net_version":case"eth_chainId":return`0x${this.chainId.toString(16)}`;case"personal_sign":{const[message,address]=params;if(this.safe.safeAddress.toLowerCase()!==address.toLowerCase())throw new Error("The address or message hash is invalid");const response=await this.sdk.txs.signMessage(message);return("signature"in response?response.signature:void 0)||"0x"}case"eth_sign":{const[address,messageHash]=params;if(this.safe.safeAddress.toLowerCase()!==address.toLowerCase()||!messageHash.startsWith("0x"))throw new Error("The address or message hash is invalid");const response=await this.sdk.txs.signMessage(messageHash);return("signature"in response?response.signature:void 0)||"0x"}case"eth_signTypedData":case"eth_signTypedData_v4":{const[address,typedData]=params,parsedTypedData="string"==typeof typedData?JSON.parse(typedData):typedData;if(this.safe.safeAddress.toLowerCase()!==address.toLowerCase())throw new Error("The address is invalid");const response=await this.sdk.txs.signTypedMessage(parsedTypedData);return("signature"in response?response.signature:void 0)||"0x"}case"eth_sendTransaction":const tx=Object.assign(Object.assign({},params[0]),{value:params[0].value||"0",data:params[0].data||"0x"});"string"==typeof tx.gas&&tx.gas.startsWith("0x")&&(tx.gas=parseInt(tx.gas,16));const resp=await this.sdk.txs.send({txs:[tx],params:{safeTxGas:tx.gas}});return this.submittedTxs.set(resp.safeTxHash,{from:this.safe.safeAddress,hash:resp.safeTxHash,gas:0,gasPrice:"0x00",nonce:0,input:tx.data,value:tx.value,to:tx.to,blockHash:null,blockNumber:null,transactionIndex:null}),resp.safeTxHash;case"eth_blockNumber":return(await this.sdk.eth.getBlockByNumber(["latest"])).number;case"eth_getBalance":return this.sdk.eth.getBalance([(0,utils_1.getLowerCase)(params[0]),params[1]]);case"eth_getCode":return this.sdk.eth.getCode([(0,utils_1.getLowerCase)(params[0]),params[1]]);case"eth_getTransactionCount":return this.sdk.eth.getTransactionCount([(0,utils_1.getLowerCase)(params[0]),params[1]]);case"eth_getStorageAt":return this.sdk.eth.getStorageAt([(0,utils_1.getLowerCase)(params[0]),params[1],params[2]]);case"eth_getBlockByNumber":return this.sdk.eth.getBlockByNumber([params[0],params[1]]);case"eth_getBlockByHash":return this.sdk.eth.getBlockByHash([params[0],params[1]]);case"eth_getTransactionByHash":let txHash=params[0];try{txHash=(await this.sdk.txs.getBySafeTxHash(txHash)).txHash||txHash}catch(e){}return this.submittedTxs.has(txHash)?this.submittedTxs.get(txHash):this.sdk.eth.getTransactionByHash([txHash]).then((tx=>(tx&&(tx.hash=params[0]),tx)));case"eth_getTransactionReceipt":{let txHash=params[0];try{txHash=(await this.sdk.txs.getBySafeTxHash(txHash)).txHash||txHash}catch(e){}return this.sdk.eth.getTransactionReceipt([txHash]).then((tx=>(tx&&(tx.transactionHash=params[0]),tx)))}case"eth_estimateGas":return this.sdk.eth.getEstimateGas(params[0]);case"eth_call":return this.sdk.eth.call([params[0],params[1]]);case"eth_getLogs":return this.sdk.eth.getPastLogs([params[0]]);case"eth_gasPrice":return this.sdk.eth.getGasPrice();case"wallet_getPermissions":return this.sdk.wallet.getPermissions();case"wallet_requestPermissions":return this.sdk.wallet.requestPermissions(params[0]);case"safe_setSettings":return this.sdk.eth.setSafeSettings([params[0]]);default:throw Error(`"${request.method}" not implemented`)}}send(request,callback){request||callback("Undefined request"),this.request(request).then((result=>callback(null,{jsonrpc:"2.0",id:request.id,result:result}))).catch((error=>callback(error,null)))}}exports.SafeAppProvider=SafeAppProvider;

/***/ }),

/***/ 731982:
/***/ ((__unused_webpack_module, exports) => {

function getLowerCase(value){return value?value.toLowerCase():value}Object.defineProperty(exports, "__esModule", ({value:!0})),exports.getLowerCase=void 0,exports.getLowerCase=getLowerCase;

/***/ })

}]);