(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[1374],{

/***/ 835744:
/***/ ((__unused_webpack_module, exports) => {

Object.defineProperty(exports, "__esModule", ({value:true}));exports.getNftBalanceCacheIds=getNftBalanceCacheIds;function getNftBalanceCacheIds(owner,contractAddress,tokenId){var o=owner.toLowerCase();var a=contractAddress.toLowerCase();var t=String(tokenId);return[`NftBalance:nftBalance:${o}:${a}:${t}`,`NftBalance:nft_balance_${a}:${t}_${o}`];}

/***/ }),

/***/ 852226:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.o=useWebNFT;var _client=__webpack_require__(140777);var _react=__webpack_require__(566112);var _typesAndHooks=__webpack_require__(58175);var _nftBalanceCache=__webpack_require__(835744);function useWebNFT(owner,contractAddress,tokenId){var client=(0,_client.useApolloClient)();var cacheIds=(0,_react.useMemo)(function(){if(!owner||!contractAddress||!tokenId){return null;}return(0,_nftBalanceCache.getNftBalanceCacheIds)(owner,contractAddress,tokenId);},[owner,contractAddress,tokenId]);var cached=(0,_react.useMemo)(function(){if(!client||!cacheIds){return null;}for(var id of cacheIds){try{var _data=client.cache.readFragment({fragment:_typesAndHooks.NftBalanceLookupFragmentDoc,fragmentName:'NftBalanceLookup',id:id});if(_data!=null&&_data.ownedAsset){return _data;}}catch(_unused){continue;}}return null;},[client,cacheIds]);var skipQuery=!owner||!contractAddress||!tokenId||!!(cached!=null&&cached.ownedAsset);var _useNftBalanceQuery=(0,_typesAndHooks.useNftBalanceQuery)({variables:{ownerAddress:owner!=null?owner:'',filter:{assets:[{address:contractAddress!=null?contractAddress:'',tokenId:tokenId!=null?tokenId:''}]},first:1},skip:skipQuery}),data=_useNftBalanceQuery.data,loading=_useNftBalanceQuery.loading,refetch=_useNftBalanceQuery.refetch;var nftFromQuery=(0,_react.useMemo)(function(){var _data$nftBalances,_nftContract;if(cached!=null&&cached.ownedAsset){return cached.ownedAsset;}var node=data==null||(_data$nftBalances=data.nftBalances)==null||(_data$nftBalances=_data$nftBalances.edges)==null||(_data$nftBalances=_data$nftBalances[0])==null?void 0:_data$nftBalances.node;var asset=node==null?void 0:node.ownedAsset;if(!asset){return undefined;}if(((_nftContract=asset.nftContract)==null?void 0:_nftContract.address)===contractAddress&&asset.tokenId===tokenId){return asset;}return undefined;},[cached,data,contractAddress,tokenId]);var refetchFn=(0,_react.useMemo)(function(){if(cached!=null&&cached.ownedAsset){return function(){client.refetchQueries({include:['NftBalance','Nfts']}).catch(function(){});};}return refetch;},[client,cached==null?void 0:cached.ownedAsset,refetch]);return{data:nftFromQuery,loading:skipQuery?false:loading,refetch:refetchFn};}

/***/ }),

/***/ 335704:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 371374:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ NFTAssetDetails)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var hooks_useDisableNFTRoutes__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(246672);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(359352);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(656894);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_features_nfts_useWebNFT__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(852226);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__);
/* harmony import */ var uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(720720);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334080 _maxWidth-400px ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexGrow-1 _flexDirection-column _alignItems-center _justifyContent-center _gap-t-space-spa1360334076 _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pb-t-space-spa1360334047 _pl-t-space-spa1360334047 ";








function NFTAssetDetails() {
    var _account, _asset_nftContract_chain, _asset_nftContract, _asset, _asset_image, _asset_image1, _asset_collection;
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { contractAddress, tokenId } = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_2__/* .useParams */ .UO)();
    const account = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_3__/* .useAccount */ .m)();
    const owner = (_account = account) === null || _account === void 0 ? void 0 : _account.address;
    const shouldDisableNFTRoutes = (0,hooks_useDisableNFTRoutes__WEBPACK_IMPORTED_MODULE_4__/* .useDisableNFTRoutes */ .S)();
    const { data: asset, loading } = (0,uniswap_src_features_nfts_useWebNFT__WEBPACK_IMPORTED_MODULE_5__/* .useWebNFT */ .o)(owner, contractAddress ?? void 0, tokenId ?? void 0);
    if (shouldDisableNFTRoutes) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_router_dom__WEBPACK_IMPORTED_MODULE_2__/* .Navigate */ .Fg, {
            to: "/swap",
            replace: true
        });
    }
    const chainName = ((_asset = asset) === null || _asset === void 0 ? void 0 : (_asset_nftContract = _asset.nftContract) === null || _asset_nftContract === void 0 ? void 0 : (_asset_nftContract_chain = _asset_nftContract.chain) === null || _asset_nftContract_chain === void 0 ? void 0 : _asset_nftContract_chain.toLowerCase()) ?? "ethereum";
    const openSeaHref = contractAddress && tokenId ? `https://opensea.io/assets/${chainName}/${contractAddress}/${tokenId}` : void 0;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_6__["default"], {
        logImpression: true,
        page: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__.InterfacePageName.NFT_DETAILS_PAGE,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__.Text, {
                    variant: "heading1",
                    children: t("nft.assetDetails")
                }),
                loading && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__.Text, {
                    variant: "body2",
                    color: "$neutral2",
                    children: t("common.loading")
                }),
                !loading && !asset && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__.Text, {
                    variant: "body2",
                    color: "$neutral2",
                    children: owner ? t("nft.assetNotFound") : t("nft.assetInfo", {
                        address: contractAddress ?? "",
                        tokenId: tokenId ?? ""
                    })
                }),
                !loading && asset && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn2,
                    children: [
                        ((_asset_image = asset.image) === null || _asset_image === void 0 ? void 0 : _asset_image.url) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("img", {
                            src: (_asset_image1 = asset.image) === null || _asset_image1 === void 0 ? void 0 : _asset_image1.url,
                            alt: asset.name ?? "",
                            style: {
                                width: "100%",
                                maxWidth: 400,
                                borderRadius: 12,
                                objectFit: "contain"
                            }
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__.Text, {
                            variant: "body1",
                            children: asset.name ?? t("nft.unnamed")
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__.Text, {
                            variant: "body2",
                            color: "$neutral2",
                            children: ((_asset_collection = asset.collection) === null || _asset_collection === void 0 ? void 0 : _asset_collection.name) ?? "—"
                        }),
                        openSeaHref && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("a", {
                            href: openSeaHref,
                            target: "_blank",
                            rel: "noopener noreferrer",
                            style: {
                                color: "var(--accent1)"
                            },
                            children: t("common.opensea.link")
                        })
                    ]
                }),
                !loading && !asset && contractAddress && tokenId && owner && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__.Text, {
                    variant: "body3",
                    color: "$neutral3",
                    children: t("nft.assetInfo", {
                        address: contractAddress,
                        tokenId
                    })
                })
            ]
        })
    });
}
__webpack_require__(335704);


/***/ })

}]);