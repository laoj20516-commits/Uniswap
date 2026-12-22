"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[6001],{

/***/ 476001:
/***/ ((__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  offchainLookup: () => (/* binding */ offchainLookup),
  offchainLookupSignature: () => (/* binding */ offchainLookupSignature)
});

// UNUSED EXPORTS: ccipRequest, offchainLookupAbiItem

// EXTERNAL MODULE: ../../node_modules/viem/_esm/actions/public/call.js + 1 modules
var call = __webpack_require__(827522);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/stringify.js
var stringify = __webpack_require__(845755);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/errors/base.js + 1 modules
var base = __webpack_require__(452963);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/errors/utils.js
var utils = __webpack_require__(209423);
;// CONCATENATED MODULE: ../../node_modules/viem/_esm/errors/ccip.js
class OffchainLookupError extends base/* BaseError */.G{constructor({callbackSelector:callbackSelector,cause:cause,data:data,extraData:extraData,sender:sender,urls:urls}){super(cause.shortMessage||"An error occurred while fetching for an offchain result.",{cause:cause,metaMessages:[...cause.metaMessages||[],cause.metaMessages?.length?"":[],"Offchain Gateway Call:",urls&&["  Gateway URL(s):",...urls.map((url=>`    ${(0,utils/* getUrl */.G)(url)}`))],`  Sender: ${sender}`,`  Data: ${data}`,`  Callback selector: ${callbackSelector}`,`  Extra data: ${extraData}`].flat(),name:"OffchainLookupError"})}}class OffchainLookupResponseMalformedError extends base/* BaseError */.G{constructor({result:result,url:url}){super("Offchain gateway response is malformed. Response data must be a hex value.",{metaMessages:[`Gateway URL: ${(0,utils/* getUrl */.G)(url)}`,`Response: ${(0,stringify/* stringify */.P)(result)}`],name:"OffchainLookupResponseMalformedError"})}}class OffchainLookupSenderMismatchError extends base/* BaseError */.G{constructor({sender:sender,to:to}){super("Reverted sender address does not match target contract address (`to`).",{metaMessages:[`Contract address: ${to}`,`OffchainLookup sender address: ${sender}`],name:"OffchainLookupSenderMismatchError"})}}
// EXTERNAL MODULE: ../../node_modules/viem/_esm/errors/request.js
var request = __webpack_require__(86202);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/abi/decodeErrorResult.js
var decodeErrorResult = __webpack_require__(840261);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/abi/encodeAbiParameters.js
var encodeAbiParameters = __webpack_require__(59924);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/address/isAddressEqual.js
var isAddressEqual = __webpack_require__(377984);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/data/concat.js
var concat = __webpack_require__(751379);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/data/isHex.js
var isHex = __webpack_require__(666203);
;// CONCATENATED MODULE: ../../node_modules/viem/_esm/utils/ccip.js
const offchainLookupSignature="0x556f1830";const offchainLookupAbiItem={name:"OffchainLookup",type:"error",inputs:[{name:"sender",type:"address"},{name:"urls",type:"string[]"},{name:"callData",type:"bytes"},{name:"callbackFunction",type:"bytes4"},{name:"extraData",type:"bytes"}]};async function offchainLookup(client,{blockNumber:blockNumber,blockTag:blockTag,data:data,to:to}){const{args:args}=(0,decodeErrorResult/* decodeErrorResult */.p)({data:data,abi:[offchainLookupAbiItem]}),[sender,urls,callData,callbackSelector,extraData]=args,{ccipRead:ccipRead}=client,ccipRequest_=ccipRead&&"function"==typeof ccipRead?.request?ccipRead.request:ccipRequest;try{if(!(0,isAddressEqual/* isAddressEqual */.E)(to,sender))throw new OffchainLookupSenderMismatchError({sender:sender,to:to});const result=await ccipRequest_({data:callData,sender:sender,urls:urls}),{data:data_}=await (0,call/* call */.R)(client,{blockNumber:blockNumber,blockTag:blockTag,data:(0,concat/* concat */.zo)([callbackSelector,(0,encodeAbiParameters/* encodeAbiParameters */.E)([{type:"bytes"},{type:"bytes"}],[result,extraData])]),to:to});return data_}catch(err){throw new OffchainLookupError({callbackSelector:callbackSelector,cause:err,data:data,extraData:extraData,sender:sender,urls:urls})}}async function ccipRequest({data:data,sender:sender,urls:urls}){let error=new Error("An unknown error occurred.");for(let i=0;i<urls.length;i++){const url=urls[i],method=url.includes("{data}")?"GET":"POST",body="POST"===method?{data:data,sender:sender}:void 0,headers="POST"===method?{"Content-Type":"application/json"}:{};try{const response=await fetch(url.replace("{sender}",sender).replace("{data}",data),{body:JSON.stringify(body),headers:headers,method:method});let result;if(result=response.headers.get("Content-Type")?.startsWith("application/json")?(await response.json()).data:await response.text(),!response.ok){error=new request/* HttpRequestError */.Gg({body:body,details:result?.error?(0,stringify/* stringify */.P)(result.error):response.statusText,headers:response.headers,status:response.status,url:url});continue}if(!(0,isHex/* isHex */.v)(result)){error=new OffchainLookupResponseMalformedError({result:result,url:url});continue}return result}catch(err){error=new request/* HttpRequestError */.Gg({body:body,details:err.message,url:url})}}throw error}

/***/ })

}]);