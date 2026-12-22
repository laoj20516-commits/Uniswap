(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4802],{

/***/ 315935:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.t=getInitialLogoUrl;var _tokens=__webpack_require__(167759);var _chainInfo=__webpack_require__(136859);var _types=__webpack_require__(468799);var _buildPreferredTokenLogoSources=__webpack_require__(247007);var _addresses=__webpack_require__(588851);var _string=__webpack_require__(694876);var _constants=__webpack_require__(174233);var _tokenLogoUrl=__webpack_require__(797090);function erc20UniswapAssetsGithubUrl(chainId,checksummed){var lower=checksummed.toLowerCase();if((0,_types.isUniverseChainId)(chainId)){var u=(0,_buildPreferredTokenLogoSources.buildUniswapAssetsMasterLogoUrl)(chainId,lower);if(u){return u;}}return(0,_buildPreferredTokenLogoSources.buildUniswapEthereumMainnetAssetsLogoUrl)(lower);}function mainnetNativeLogoHttpsFallback(){var _buildNativeUniswapAs;return(_buildNativeUniswapAs=(0,_buildPreferredTokenLogoSources.buildNativeUniswapAssetsHttps)(_types.UniverseChainId.Mainnet))!=null?_buildNativeUniswapAs:undefined;}function isCeloWrappedNativeCase(address,chainId){return!!(chainId&&(0,_tokens.isCelo)(chainId)&&address===(0,_tokens.nativeOnChain)(chainId).wrapped.address);}function logoUrlForCeloWrappedNative(chainId){var wrapped=(0,_addresses.isAddress)((0,_tokens.nativeOnChain)(chainId).wrapped.address);if(wrapped&&(0,_types.isUniverseChainId)(chainId)){var _buildUniswapAssetsMa;return(_buildUniswapAssetsMa=(0,_buildPreferredTokenLogoSources.buildUniswapAssetsMasterLogoUrl)(chainId,wrapped.toLowerCase()))!=null?_buildUniswapAssetsMa:undefined;}return undefined;}function isNativeAddressPlaceholder(address){if(address===null||address===undefined){return true;}var t=(0,_string.trimmedNonEmptyOrUndefined)(address);if(t===undefined){return false;}if((0,_constants.isNativeTokenAddressInput)(t)){return true;}return t.toLowerCase()===_chainInfo.DEFAULT_NATIVE_ADDRESS.toLowerCase();}function nativeUniverseLogoOrFallback(chainId){var _preferLocalWebMirror,_buildNativeUniswapAs2;return(_preferLocalWebMirror=(0,_buildPreferredTokenLogoSources.preferLocalWebMirrorForLogoUrl)((_buildNativeUniswapAs2=(0,_buildPreferredTokenLogoSources.buildNativeUniswapAssetsHttps)(chainId))!=null?_buildNativeUniswapAs2:undefined))!=null?_preferLocalWebMirror:(0,_buildPreferredTokenLogoSources.preferLocalWebMirrorForLogoUrl)(mainnetNativeLogoHttpsFallback());}function resolveWhenChecksummedWithChain(checksummedAddress,chainId,isNativeToken,normalizedBackup){if(isNativeToken){if((0,_types.isUniverseChainId)(chainId)){return nativeUniverseLogoOrFallback(chainId);}return mainnetNativeLogoHttpsFallback();}if(normalizedBackup){return normalizedBackup;}return erc20UniswapAssetsGithubUrl(chainId,checksummedAddress);}function getInitialLogoUrl(address,chainId,backupImg){var normalizedBackup=(0,_tokenLogoUrl.normalizeTokenLogoUrl)(backupImg!=null?backupImg:undefined);var checksummedAddress=(0,_addresses.isAddress)(address);if(isCeloWrappedNativeCase(address,chainId)){return logoUrlForCeloWrappedNative(chainId);}var isNativeToken=isNativeAddressPlaceholder(address);if(checksummedAddress&&chainId){return resolveWhenChecksummedWithChain(checksummedAddress,chainId,isNativeToken,normalizedBackup);}if(normalizedBackup){return normalizedBackup;}if(checksummedAddress){return erc20UniswapAssetsGithubUrl(chainId,checksummedAddress);}if(isNativeToken&&(0,_types.isUniverseChainId)(chainId)){return nativeUniverseLogoOrFallback(chainId);}return undefined;}

/***/ }),

/***/ 3975:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 574725:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 883984:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 300706:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 711558:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 998761:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 775863:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 293575:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  Z: () => (/* binding */ Liquidity_LPIncentiveFeeStatTooltip)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/Logo/CurrencyLogo.tsx
var CurrencyLogo = __webpack_require__(468445);
// EXTERNAL MODULE: ./src/components/LpIncentives/constants.ts
var constants = __webpack_require__(863445);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/Magic.tsx




const [Magic, AnimatedMagic] = (0,createIcon/* createIcon */.I)({
    name: "Magic",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 18 19",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M9.01511 16.2499C8.85761 16.2499 8.7151 16.1449 8.6701 15.9949L8.1151 14.0599C7.6126 12.2824 6.22509 10.9024 4.44759 10.3999L2.50512 9.84487C2.31762 9.79237 2.2051 9.59737 2.2576 9.40987C2.2876 9.28987 2.38512 9.19987 2.50512 9.16237L4.44759 8.60736C6.22509 8.10486 7.6126 6.72486 8.1151 4.94736L8.6701 3.01237C8.7226 2.82487 8.91762 2.71237 9.11262 2.76487C9.23262 2.80237 9.32258 2.89237 9.36008 3.01237L9.91508 4.94736C10.4176 6.72486 11.8051 8.10486 13.5826 8.60736L15.5251 9.16237C15.7126 9.23737 15.8026 9.45487 15.7276 9.64237C15.6901 9.73237 15.6151 9.80737 15.5251 9.84487L13.5826 10.3999C11.8051 10.9024 10.4176 12.2899 9.91508 14.0599L9.36008 15.9949C9.31508 16.1449 9.17261 16.2499 9.01511 16.2499ZM4.38012 16.1749L4.5526 15.5899C4.7026 15.0574 5.12258 14.6449 5.65508 14.4949L6.2401 14.3299C6.3001 14.3074 6.32262 14.2399 6.30012 14.1874C6.28512 14.1574 6.2701 14.1424 6.2401 14.1274L5.65508 13.9624C5.12258 13.8124 4.7026 13.3999 4.5526 12.8674L4.38012 12.2824C4.36512 12.2224 4.30508 12.1924 4.24508 12.2074C4.20758 12.2149 4.1851 12.2449 4.1701 12.2824L4.00512 12.8674C3.85512 13.3999 3.43509 13.8124 2.90259 13.9624L2.31762 14.1274C2.25762 14.1424 2.22759 14.2024 2.24259 14.2624C2.25009 14.2999 2.28012 14.3224 2.31762 14.3374L2.90259 14.5024C3.43509 14.6524 3.85512 15.0649 4.00512 15.5974L4.1701 16.1824C4.1851 16.2424 4.24509 16.2724 4.30509 16.2574C4.34259 16.2499 4.36512 16.2199 4.38012 16.1824V16.1749ZM14.4751 5.39737L14.5876 5.00736C14.6851 4.65486 14.9626 4.37736 15.3226 4.27986L15.7126 4.16737C15.7501 4.15237 15.7651 4.10736 15.7501 4.06986C15.7426 4.05486 15.7276 4.03987 15.7126 4.03237L15.3226 3.91986C14.9701 3.82236 14.6926 3.54486 14.5876 3.19236L14.4751 2.80237C14.4676 2.76487 14.4226 2.74236 14.3851 2.75736C14.3626 2.75736 14.3476 2.77987 14.3401 2.80237L14.2276 3.19236C14.1301 3.54486 13.8526 3.82236 13.4926 3.91986L13.1026 4.03237C13.0651 4.03987 13.0426 4.08487 13.0576 4.12237C13.0576 4.14487 13.0801 4.15987 13.1026 4.16737L13.4926 4.27986C13.8451 4.37736 14.1226 4.65486 14.2276 5.00736L14.3401 5.39737C14.3476 5.43487 14.3926 5.45736 14.4301 5.44236C14.4526 5.44236 14.4676 5.41987 14.4751 5.39737Z",
                fill: "#FF37C7"
            })
        })
});

// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/SplitLogo.tsx
var SplitLogo = __webpack_require__(678811);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
;// CONCATENATED MODULE: ./src/components/Liquidity/LPIncentiveFeeStatTooltip.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _pt-t-space-spa94665587 _flexShrink-0 ";








function LPIncentiveFeeStatTooltip({ currency0Info, currency1Info, poolApr, lpIncentiveRewardApr, totalApr, chainId = types.UniverseChainId.Mainnet }) {
    const { t } = (0,es.useTranslation)();
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const displayPoolApr = poolApr ? formatPercent(poolApr) : "-";
    const displayRewardApr = lpIncentiveRewardApr ? formatPercent(lpIncentiveRewardApr) : "-";
    const displayTotalApr = totalApr ? formatPercent(totalApr) : "-";
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        flexDirection: "column",
        gap: "$spacing4",
        id: "boosted-apr-tooltip",
        pt: "$spacing8",
        pb: 5,
        px: "$spacing4",
        maxWidth: 256,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TooltipRow, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipLabel, {
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(SplitLogo.SplitLogo, {
                            inputCurrencyInfo: currency0Info,
                            outputCurrencyInfo: currency1Info,
                            size: 12,
                            chainId: chainId
                        }),
                        label: t("pool.aprText")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$neutral1",
                        flexShrink: 0,
                        children: displayPoolApr
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TooltipRow, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipLabel, {
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo/* default */.Z, {
                            currency: constants.LP_INCENTIVES_REWARD_TOKEN,
                            size: 12
                        }),
                        label: t("pool.rewardAPR")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$neutral1",
                        flexShrink: 0,
                        children: displayRewardApr
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TooltipRow, {
                backgroundColor: "$accent2",
                borderBottomLeftRadius: "$rounded6",
                borderBottomRightRadius: "$rounded6",
                alignItems: "center",
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipLabel, {
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Magic, {
                            size: "$icon.12",
                            color: "$accent1"
                        }),
                        label: t("pool.totalAPR"),
                        color: "$accent1",
                        alignItems: "center"
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$accent1",
                        flexShrink: 0,
                        children: displayTotalApr
                    })
                ]
            })
        ]
    });
}
/* harmony default export */ const Liquidity_LPIncentiveFeeStatTooltip = (LPIncentiveFeeStatTooltip);
const TooltipRow = ({ children, backgroundColor, borderBottomLeftRadius, borderBottomRightRadius, alignItems = "flex-start" })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        row: true,
        justifyContent: "space-between",
        alignItems: alignItems,
        px: "$spacing8",
        minHeight: "$spacing24",
        gap: "$spacing8",
        backgroundColor: backgroundColor,
        borderBottomLeftRadius: borderBottomLeftRadius,
        borderBottomRightRadius: borderBottomRightRadius,
        children: children
    });
const TooltipLabel = ({ icon, label, color = "$neutral2", alignItems = "flex-start" })=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        row: true,
        alignItems: alignItems,
        gap: "$spacing6",
        flex: 1,
        maxWidth: "80%",
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn,
                children: icon
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body4",
                color: color,
                flex: 1,
                numberOfLines: 0,
                children: label
            })
        ]
    });
__webpack_require__(3975);


/***/ }),

/***/ 863445:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LP_INCENTIVES_REWARD_TOKEN: () => (/* binding */ LP_INCENTIVES_REWARD_TOKEN),
/* harmony export */   X: () => (/* binding */ LP_INCENTIVES_CHAIN_ID)
/* harmony export */ });
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(167759);
/* harmony import */ var uniswap_src_features_chains_types__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(468799);



const LP_INCENTIVES_CHAIN_ID = uniswap_src_features_chains_types__WEBPACK_IMPORTED_MODULE_0__.UniverseChainId.Mainnet;
const LP_INCENTIVES_REWARD_TOKEN = uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__.UNI[LP_INCENTIVES_CHAIN_ID];


/***/ }),

/***/ 968612:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   c: () => (/* binding */ useUpdateManualOutage),
/* harmony export */   r: () => (/* binding */ manualChainOutageAtom)
/* harmony export */ });
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(780387);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(jotai_utils__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(58175);





const manualChainOutageAtom = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.atomWithReset)(void 0);
function useUpdateManualOutage({ chainId, errorV3, errorV2 }) {
    const setManualOutage = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.useSetAtom)(manualChainOutageAtom);
    const resetManualOutage = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.useResetAtom)(manualChainOutageAtom);
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(()=>{
        resetManualOutage();
        if (errorV3 && chainId) {
            setManualOutage({
                chainId
            });
        } else if (errorV2 && chainId) {
            setManualOutage({
                chainId,
                version: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_3__.ProtocolVersion.V2
            });
        }
    }, [
        chainId,
        errorV3,
        errorV2,
        resetManualOutage,
        setManualOutage
    ]);
}


/***/ }),

/***/ 487342:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   l: () => (/* binding */ dedupePoolTransactions)
/* harmony export */ });
/* unused harmony export poolTransactionDedupeKey */
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(58175);


const PROTOCOL_RANK = {
    [uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.ProtocolVersion.V2]: 2,
    [uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.ProtocolVersion.V3]: 3,
    [uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.ProtocolVersion.V4]: 4
};
function poolTransactionDedupeKey(tx) {
    var _tx_hash;
    if (tx.id) {
        return tx.id.toLowerCase();
    }
    const hash = (_tx_hash = tx.hash) === null || _tx_hash === void 0 ? void 0 : _tx_hash.toLowerCase();
    if (hash) {
        return `${tx.chain}:${hash}`;
    }
    return `${tx.chain}:${tx.timestamp}:${hash ?? "unknown"}`;
}
function dedupePoolTransactions(transactions) {
    const byKey = /* @__PURE__ */ new Map();
    for (const tx of transactions){
        const key = poolTransactionDedupeKey(tx);
        const existing = byKey.get(key);
        if (!existing) {
            byKey.set(key, tx);
            continue;
        }
        const existingRank = PROTOCOL_RANK[existing.protocolVersion] ?? 0;
        const nextRank = PROTOCOL_RANK[tx.protocolVersion] ?? 0;
        if (nextRank > existingRank) {
            byKey.set(key, tx);
        }
    }
    return Array.from(byKey.values());
}


/***/ }),

/***/ 931205:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AL: () => (/* binding */ protocolTransactionFetchMoreConfig),
/* harmony export */   DO: () => (/* binding */ asApolloTransactionFetchMore),
/* harmony export */   p: () => (/* binding */ runMultiProtocolTransactionFetchMore)
/* harmony export */ });
/* unused harmony exports areLoadingMoreSlotsIdle, clearLoadingMoreSlot, maybeFinishPagedLoad, getLastTransactionTimestampCursor, runProtocolFetchMore */

function areLoadingMoreSlotsIdle(slots) {
    return slots.every((slot)=>!slot.current);
}
function clearLoadingMoreSlot(slot) {
    slot.current = false;
}
function maybeFinishPagedLoad(slots, onComplete) {
    if (areLoadingMoreSlotsIdle(slots)) {
        var _onComplete;
        (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
    }
}
function getLastTransactionTimestampCursor(transactions) {
    var _transactions;
    if (!((_transactions = transactions) === null || _transactions === void 0 ? void 0 : _transactions.length)) {
        return void 0;
    }
    for(let i = transactions.length - 1; i >= 0; i--){
        var _transactions_i;
        const cursor = (_transactions_i = transactions[i]) === null || _transactions_i === void 0 ? void 0 : _transactions_i.timestamp;
        if (typeof cursor === "number") {
            return cursor;
        }
    }
    return void 0;
}
function protocolTransactionFetchMoreConfig(config) {
    return config;
}
function asApolloTransactionFetchMore(fetchMore) {
    return fetchMore;
}
function runMultiProtocolTransactionFetchMore(configs, onComplete) {
    const activeSlots = [];
    for (const config of configs){
        const cursor = getLastTransactionTimestampCursor(config.transactions);
        if (cursor === void 0) {
            continue;
        }
        activeSlots.push(config.slot);
        config.slot.current = true;
        runProtocolFetchMore(config.slot, activeSlots, config.fetchMore, {
            variables: config.buildVariables(cursor),
            updateQuery: (prev, options)=>{
                const next = config.updateQuery(prev, options);
                clearLoadingMoreSlot(config.slot);
                maybeFinishPagedLoad(activeSlots, onComplete);
                return next;
            }
        }, onComplete);
    }
    if (activeSlots.length === 0) {
        var _onComplete;
        (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
        return false;
    }
    return true;
}
function runProtocolFetchMore(slot, allSlots, fetchMore, options, onComplete) {
    void fetchMore(options).catch(()=>void 0).finally(()=>{
        if (slot.current) {
            clearLoadingMoreSlot(slot);
            maybeFinishPagedLoad(allSlots, onComplete);
        }
    });
}


/***/ }),

/***/ 828798:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  j: () => (/* binding */ useSwapTaxes)
});

// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ../../packages/universal-router-sdk/dist/esm/src/index.js + 24 modules
var esm_src = __webpack_require__(488314);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/constants/tokens.ts
var tokens = __webpack_require__(463690);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useContract.ts + 2 modules
var useContract = __webpack_require__(86514);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ../../packages/uniswap/src/abis/fee-on-transfer-detector.json
const fee_on_transfer_detector_namespaceObject = /*#__PURE__*/JSON.parse('[{"inputs":[{"internalType":"address","name":"_factoryV2","type":"address"}],"stateMutability":"nonpayable","type":"constructor"},{"inputs":[],"name":"PairLookupFailed","type":"error"},{"inputs":[],"name":"SameToken","type":"error"},{"inputs":[{"internalType":"address[]","name":"tokens","type":"address[]"},{"internalType":"address","name":"baseToken","type":"address"},{"internalType":"uint256","name":"amountToBorrow","type":"uint256"}],"name":"batchValidate","outputs":[{"components":[{"internalType":"uint256","name":"buyFeeBps","type":"uint256"},{"internalType":"uint256","name":"sellFeeBps","type":"uint256"}],"internalType":"struct TokenFees[]","name":"fotResults","type":"tuple[]"}],"stateMutability":"nonpayable","type":"function"},{"inputs":[{"internalType":"address","name":"","type":"address"},{"internalType":"uint256","name":"amount0","type":"uint256"},{"internalType":"uint256","name":"","type":"uint256"},{"internalType":"bytes","name":"data","type":"bytes"}],"name":"uniswapV2Call","outputs":[],"stateMutability":"nonpayable","type":"function"},{"inputs":[{"internalType":"address","name":"token","type":"address"},{"internalType":"address","name":"baseToken","type":"address"},{"internalType":"uint256","name":"amountToBorrow","type":"uint256"}],"name":"validate","outputs":[{"components":[{"internalType":"uint256","name":"buyFeeBps","type":"uint256"},{"internalType":"uint256","name":"sellFeeBps","type":"uint256"}],"internalType":"struct TokenFees","name":"fotResult","type":"tuple"}],"stateMutability":"nonpayable","type":"function"}]');
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
;// CONCATENATED MODULE: ./src/hooks/useSwapTaxes.ts

function asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
    try {
        var info = gen[key](arg);
        var value = info.value;
    } catch (error) {
        reject(error);
        return;
    }
    if (info.done) {
        resolve(value);
    } else {
        Promise.resolve(value).then(_next, _throw);
    }
}
function _async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}













function useFeeOnTransferDetectorContract(chainId) {
    const account = (0,useAccount/* useAccount */.m)();
    const contract = (0,useContract/* useContract */.cq)((0,chainInfo.getFeeOnTransferDetectorAddress)(chainId), fee_on_transfer_detector_namespaceObject, true, chainId);
    (0,react.useEffect)(()=>{
        if (contract && account.address) {
            (0,send_web.sendAnalyticsEvent)(events.InterfaceEventName.WALLET_PROVIDER_USED, {
                source: "useFeeOnTransferDetectorContract",
                contract: {
                    name: "FeeOnTransferDetector",
                    address: (0,chainInfo.getFeeOnTransferDetectorAddress)(chainId)
                }
            });
        }
    }, [
        account.address,
        chainId,
        contract
    ]);
    return contract;
}
const AMOUNT_TO_BORROW = 1e4;
const FEE_CACHE = {};
const ZERO_TAX_ROW = {
    sellTax: misc/* ZERO_PERCENT */.fI,
    buyTax: misc/* ZERO_PERCENT */.fI
};
function addressMatchesCurrency(addr, currency) {
    if (!addr || !currency || currency.isNative) {
        return false;
    }
    return currency.wrapped.address.toLowerCase() === addr.toLowerCase();
}
function feeCacheKey(chainId, tokenAddress) {
    return `${chainId}:${tokenAddress.toLowerCase()}`;
}
function isTransientFotRpcFailure(error) {
    if (!(error instanceof Error)) {
        return false;
    }
    const msg = error.message;
    return /missing revert data/i.test(msg) || /CALL_EXCEPTION/i.test(msg) || /Transaction reverted without a reason string/i.test(msg) || /PairLookupFailed/i.test(msg);
}
function validateOneToken(fotDetector, tokenAddress, chainId) {
    return _validateOneToken.apply(this, arguments);
}
function _validateOneToken() {
    _validateOneToken = _async_to_generator(function*(fotDetector, tokenAddress, chainId) {
        const key = feeCacheKey(chainId, tokenAddress);
        const cached = FEE_CACHE[key];
        if (cached) {
            return cached;
        }
        const baseToken = (0,esm_src/* WETH_ADDRESS */.tG)(chainId);
        let lastError;
        for(let attempt = 0; attempt < 2; attempt++){
            try {
                const row = yield fotDetector.callStatic.validate(tokenAddress, baseToken, AMOUNT_TO_BORROW);
                const result = {
                    sellTax: new src.Percent(row.sellFeeBps.toNumber(), misc/* BIPS_BASE */.PM),
                    buyTax: new src.Percent(row.buyFeeBps.toNumber(), misc/* BIPS_BASE */.PM)
                };
                FEE_CACHE[key] = result;
                return result;
            } catch (e) {
                lastError = e;
                if (attempt === 0 && isTransientFotRpcFailure(e)) {
                    yield new Promise((r)=>setTimeout(r, 150));
                    continue;
                }
                break;
            }
        }
        FEE_CACHE[key] = ZERO_TAX_ROW;
        if (isTransientFotRpcFailure(lastError)) {
            (0,logger.getLogger)().debug("useSwapTaxes", "validateOneToken", "Fee-on-transfer validate soft-failed (using 0 tax)", {
                tokenAddress,
                chainId,
                error: lastError instanceof Error ? lastError.message : String(lastError)
            });
        } else {
            (0,logger.getLogger)().warn("useSwapTaxes", "validateOneToken", "Fee-on-transfer validate failed for token", {
                tokenAddress,
                chainId,
                error: lastError
            });
        }
        return ZERO_TAX_ROW;
    });
    return _validateOneToken.apply(this, arguments);
}
function getSwapTaxes(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata) {
    return _getSwapTaxes.apply(this, arguments);
}
function _getSwapTaxes() {
    _getSwapTaxes = _async_to_generator(function*(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata) {
        var _feeMetadata, _feeMetadata1;
        let inputTax = misc/* ZERO_PERCENT */.fI;
        let outputTax = misc/* ZERO_PERCENT */.fI;
        const inputMeta = (_feeMetadata = feeMetadata) === null || _feeMetadata === void 0 ? void 0 : _feeMetadata.inputCurrency;
        const outputMeta = (_feeMetadata1 = feeMetadata) === null || _feeMetadata1 === void 0 ? void 0 : _feeMetadata1.outputCurrency;
        const inputSellFromMeta = inputTokenAddress && inputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && addressMatchesCurrency(inputTokenAddress, inputMeta) && inputMeta && !inputMeta.isNative && inputMeta.wrapped.sellFeeBps !== void 0;
        const outputBuyFromMeta = outputTokenAddress && outputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && addressMatchesCurrency(outputTokenAddress, outputMeta) && outputMeta && !outputMeta.isNative && outputMeta.wrapped.buyFeeBps !== void 0;
        if (inputSellFromMeta && inputMeta && !inputMeta.isNative) {
            inputTax = new src.Percent(inputMeta.wrapped.sellFeeBps.toNumber(), misc/* BIPS_BASE */.PM);
        }
        if (outputBuyFromMeta && outputMeta && !outputMeta.isNative) {
            outputTax = new src.Percent(outputMeta.wrapped.buyFeeBps.toNumber(), misc/* BIPS_BASE */.PM);
        }
        const inputAddrOk = Boolean(inputTokenAddress && inputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && (0,addresses.isAddress)(inputTokenAddress));
        const outputAddrOk = Boolean(outputTokenAddress && outputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && (0,addresses.isAddress)(outputTokenAddress));
        const needInputChain = inputAddrOk && !inputSellFromMeta;
        const needOutputChain = outputAddrOk && !outputBuyFromMeta;
        const addressesToValidate = /* @__PURE__ */ new Set();
        if (needInputChain && inputTokenAddress && FEE_CACHE[feeCacheKey(chainId, inputTokenAddress)] === void 0) {
            addressesToValidate.add(inputTokenAddress);
        }
        if (needOutputChain && outputTokenAddress && FEE_CACHE[feeCacheKey(chainId, outputTokenAddress)] === void 0) {
            addressesToValidate.add(outputTokenAddress);
        }
        if (addressesToValidate.size > 0 && fotDetector) {
            yield Promise.all([
                ...addressesToValidate
            ].map(function() {
                var _ref = _async_to_generator(function*(addr) {
                    yield validateOneToken(fotDetector, addr, chainId);
                });
                return function(addr) {
                    return _ref.apply(this, arguments);
                };
            }()));
        }
        if (needInputChain && inputTokenAddress) {
            const row = FEE_CACHE[feeCacheKey(chainId, inputTokenAddress)];
            if (row) {
                inputTax = row.sellTax;
            }
        }
        if (needOutputChain && outputTokenAddress) {
            const row = FEE_CACHE[feeCacheKey(chainId, outputTokenAddress)];
            if (row) {
                outputTax = row.buyTax;
            }
        }
        return {
            inputTax,
            outputTax
        };
    });
    return _getSwapTaxes.apply(this, arguments);
}
function useSwapTaxes(inputTokenAddress, outputTokenAddress, tokenChainId, feeMetadata) {
    var _feeMetadata_inputCurrency_wrapped, _feeMetadata_inputCurrency, _feeMetadata, _feeMetadata_inputCurrency_wrapped_sellFeeBps, _feeMetadata_inputCurrency_wrapped1, _feeMetadata_inputCurrency1, _feeMetadata1, _feeMetadata_outputCurrency_wrapped, _feeMetadata_outputCurrency, _feeMetadata2, _feeMetadata_outputCurrency_wrapped_buyFeeBps, _feeMetadata_outputCurrency_wrapped1, _feeMetadata_outputCurrency1, _feeMetadata3;
    const account = (0,useAccount/* useAccount */.m)();
    const chainId = tokenChainId ?? account.chainId;
    const fotDetector = useFeeOnTransferDetectorContract(chainId);
    const [{ inputTax, outputTax }, setTaxes] = (0,react.useState)({
        inputTax: misc/* ZERO_PERCENT */.fI,
        outputTax: misc/* ZERO_PERCENT */.fI
    });
    const feeInputWrappedAddress = (_feeMetadata = feeMetadata) === null || _feeMetadata === void 0 ? void 0 : (_feeMetadata_inputCurrency = _feeMetadata.inputCurrency) === null || _feeMetadata_inputCurrency === void 0 ? void 0 : (_feeMetadata_inputCurrency_wrapped = _feeMetadata_inputCurrency.wrapped) === null || _feeMetadata_inputCurrency_wrapped === void 0 ? void 0 : _feeMetadata_inputCurrency_wrapped.address;
    const feeInputSellFeeBpsStr = (_feeMetadata1 = feeMetadata) === null || _feeMetadata1 === void 0 ? void 0 : (_feeMetadata_inputCurrency1 = _feeMetadata1.inputCurrency) === null || _feeMetadata_inputCurrency1 === void 0 ? void 0 : (_feeMetadata_inputCurrency_wrapped1 = _feeMetadata_inputCurrency1.wrapped) === null || _feeMetadata_inputCurrency_wrapped1 === void 0 ? void 0 : (_feeMetadata_inputCurrency_wrapped_sellFeeBps = _feeMetadata_inputCurrency_wrapped1.sellFeeBps) === null || _feeMetadata_inputCurrency_wrapped_sellFeeBps === void 0 ? void 0 : _feeMetadata_inputCurrency_wrapped_sellFeeBps.toString();
    const feeOutputWrappedAddress = (_feeMetadata2 = feeMetadata) === null || _feeMetadata2 === void 0 ? void 0 : (_feeMetadata_outputCurrency = _feeMetadata2.outputCurrency) === null || _feeMetadata_outputCurrency === void 0 ? void 0 : (_feeMetadata_outputCurrency_wrapped = _feeMetadata_outputCurrency.wrapped) === null || _feeMetadata_outputCurrency_wrapped === void 0 ? void 0 : _feeMetadata_outputCurrency_wrapped.address;
    const feeOutputBuyFeeBpsStr = (_feeMetadata3 = feeMetadata) === null || _feeMetadata3 === void 0 ? void 0 : (_feeMetadata_outputCurrency1 = _feeMetadata3.outputCurrency) === null || _feeMetadata_outputCurrency1 === void 0 ? void 0 : (_feeMetadata_outputCurrency_wrapped1 = _feeMetadata_outputCurrency1.wrapped) === null || _feeMetadata_outputCurrency_wrapped1 === void 0 ? void 0 : (_feeMetadata_outputCurrency_wrapped_buyFeeBps = _feeMetadata_outputCurrency_wrapped1.buyFeeBps) === null || _feeMetadata_outputCurrency_wrapped_buyFeeBps === void 0 ? void 0 : _feeMetadata_outputCurrency_wrapped_buyFeeBps.toString();
    (0,react.useEffect)(()=>{
        if (!chainId) {
            return;
        }
        getSwapTaxes(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata).then(({ inputTax: inputTax2, outputTax: outputTax2 })=>{
            setTaxes({
                inputTax: inputTax2,
                outputTax: outputTax2
            });
        }).catch((e)=>{
            (0,logger.getLogger)().warn("useSwapTaxes", "getSwapTaxes", "Failed to get taxes", e);
        });
    }, [
        fotDetector,
        inputTokenAddress,
        outputTokenAddress,
        chainId,
        feeInputWrappedAddress,
        feeInputSellFeeBpsStr,
        feeOutputWrappedAddress,
        feeOutputBuyFeeBpsStr
    ]);
    return {
        inputTax,
        outputTax
    };
}


/***/ }),

/***/ 311537:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ TokenDetailsPage)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/BreadcrumbNav/index.tsx
var BreadcrumbNav = __webpack_require__(537241);
// EXTERNAL MODULE: ./src/components/NavBar/MobileBottomBar/MobileBottomBar.tsx
var MobileBottomBar = __webpack_require__(968405);
// EXTERNAL MODULE: ./src/components/Icons/CreditCard.tsx
var CreditCard = __webpack_require__(608429);
;// CONCATENATED MODULE: ./src/components/Icons/Sell.tsx


function Sell(props) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("svg", {
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        ...props,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("path", {
            fillRule: "evenodd",
            clipRule: "evenodd",
            d: "M1.28516 11.9999C1.28516 6.08243 6.08194 1.28564 11.9994 1.28564C17.9169 1.28564 22.7137 6.08243 22.7137 11.9999C22.7137 17.9174 17.9169 22.7142 11.9994 22.7142C6.08194 22.7142 1.28516 17.9174 1.28516 11.9999ZM10.9816 7.49994C10.9816 6.9378 11.4373 6.48209 11.9995 6.48209C12.5616 6.48209 13.0173 6.9378 13.0173 7.49994V14.0426L15.7798 11.2802C16.1772 10.8827 16.8217 10.8827 17.2192 11.2802C17.6167 11.6777 17.6167 12.3222 17.2192 12.7197L12.7192 17.2197C12.3217 17.6172 11.6772 17.6172 11.2798 17.2197L6.77975 12.7197C6.38225 12.3222 6.38225 11.6777 6.77975 11.2802C7.17725 10.8827 7.82172 10.8827 8.21922 11.2802L10.9816 14.0426V7.49994Z",
            fill: props.fill || "white"
        })
    });
}

// EXTERNAL MODULE: ./src/components/Icons/Send.tsx
var Send = __webpack_require__(660035);
// EXTERNAL MODULE: ./src/constants/tokens.ts
var tokens = __webpack_require__(463690);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useSwitchChain.ts
var useSwitchChain = __webpack_require__(480557);
// EXTERNAL MODULE: ./src/pages/TokenDetails/TDPContext.tsx
var TDPContext = __webpack_require__(157941);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
;// CONCATENATED MODULE: ./src/components/NavBar/MobileBottomBar/TDPActionTabs.tsx

function asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
    try {
        var info = gen[key](arg);
        var value = info.value;
    } catch (error) {
        reject(error);
        return;
    }
    if (info.done) {
        resolve(value);
    } else {
        Promise.resolve(value).then(_next, _throw);
    }
}
function _async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}

const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center _gap-t-space-spa94665593 _width-10037 ";











function TDPActionTabs() {
    const { t } = (0,es.useTranslation)();
    const { currencyChain, currencyChainId, address, tokenColor } = (0,TDPContext/* useTDPContext */.U)();
    const switchChain = (0,useSwitchChain/* useSwitchChain */.o)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const account = (0,useAccount/* useAccount */.m)();
    const chainUrlParam = currencyChain.toLowerCase();
    const addressUrlParam = address === tokens/* NATIVE_CHAIN_ID */.dt ? "ETH" : address;
    const media = (0,useMedia/* useMedia */.GS)();
    const showIcons = !media.xs;
    const toActionLink = (0,react.useCallback)(function() {
        var _ref = _async_to_generator(function*(href) {
            if (account.chainId && account.chainId !== currencyChainId) {
                yield switchChain(currencyChainId);
            }
            navigate(href);
        });
        return function(href) {
            return _ref.apply(this, arguments);
        };
    }(), [
        account,
        currencyChainId,
        switchChain,
        navigate
    ]);
    const tabs = [
        {
            label: t("common.buy.label"),
            href: `/swap/?chain=${chainUrlParam}&outputCurrency=${addressUrlParam}`,
            icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(CreditCard/* CreditCardIcon */.c, {
                fill: "currentColor"
            })
        },
        {
            label: t("common.sell.label"),
            href: `/swap?chain=${chainUrlParam}&inputCurrency=${addressUrlParam}`,
            icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Sell, {
                fill: "currentColor"
            })
        },
        {
            label: t("common.send.button"),
            href: `/send?chain=${chainUrlParam}&inputCurrency=${addressUrlParam}`,
            icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Send/* Send */.v, {
                fill: "currentColor"
            })
        }
    ];
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn,
        children: tabs.map((tab)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                onPress: ()=>toActionLink(tab.href),
                backgroundColor: tokenColor,
                icon: showIcons ? tab.icon : void 0,
                size: "medium",
                children: tab.label
            }, tab.label))
    });
}
__webpack_require__(711558);

// EXTERNAL MODULE: ../../node_modules/@apollo/client/errors/index.js
var errors = __webpack_require__(342038);
// EXTERNAL MODULE: ./src/components/Pools/PoolTable/PoolTable.tsx
var PoolTable = __webpack_require__(697871);
// EXTERNAL MODULE: ./src/featureFlags/flags/outageBanner.ts
var outageBanner = __webpack_require__(968612);
// EXTERNAL MODULE: ./src/graphql/data/pools/useTopPools.ts
var useTopPools = __webpack_require__(920881);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var utils = __webpack_require__(872765);
;// CONCATENATED MODULE: ./src/graphql/data/pools/usePoolsFromTokenAddress.ts






const DEFAULT_QUERY_SIZE = 20;
function usePoolsFromTokenAddress(tokenAddress, sortState, chainId) {
    var _dataV2, _dataV3, _dataV4, _dataV21, _dataV31, _dataV41;
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const chain = (0,utils.toGraphQLChain)(chainId ?? defaultChainId);
    const { loading: loadingV4, error: errorV4, data: dataV4, fetchMore: fetchMoreV4 } = (0,types_and_hooks.useTopV4PoolsQuery)({
        variables: {
            first: DEFAULT_QUERY_SIZE,
            tokenAddress,
            chain
        }
    });
    const { loading: loadingV3, error: errorV3, data: dataV3, fetchMore: fetchMoreV3 } = (0,types_and_hooks.useTopV3PoolsQuery)({
        variables: {
            first: DEFAULT_QUERY_SIZE,
            tokenAddress,
            chain
        }
    });
    const { loading: loadingV2, error: errorV2, data: dataV2, fetchMore: fetchMoreV2 } = (0,types_and_hooks.useTopV2PairsQuery)({
        variables: {
            first: DEFAULT_QUERY_SIZE,
            tokenAddress,
            chain
        },
        skip: !chainId
    });
    const loading = loadingV4 || loadingV3 || loadingV2;
    const loadingMoreV4 = (0,react.useRef)(false);
    const loadingMoreV3 = (0,react.useRef)(false);
    const loadingMoreV2 = (0,react.useRef)(false);
    const sizeRef = (0,react.useRef)(DEFAULT_QUERY_SIZE);
    const loadMore = (0,react.useCallback)(({ onComplete })=>{
        var _dataV4_topV4Pools__totalLiquidity, _dataV4_topV4Pools_, _dataV4_topV4Pools, _dataV4, _dataV3_topV3Pools__totalLiquidity, _dataV3_topV3Pools_, _dataV3_topV3Pools, _dataV3, _dataV2_topV2Pairs__totalLiquidity, _dataV2_topV2Pairs_, _dataV2_topV2Pairs, _dataV2;
        if (loadingMoreV4.current || loadingMoreV3.current || loadingMoreV2.current) {
            return;
        }
        loadingMoreV4.current = true;
        loadingMoreV3.current = true;
        loadingMoreV2.current = true;
        sizeRef.current += DEFAULT_QUERY_SIZE;
        fetchMoreV4({
            variables: {
                cursor: (_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : (_dataV4_topV4Pools = _dataV4.topV4Pools) === null || _dataV4_topV4Pools === void 0 ? void 0 : (_dataV4_topV4Pools_ = _dataV4_topV4Pools[dataV4.topV4Pools.length - 1]) === null || _dataV4_topV4Pools_ === void 0 ? void 0 : (_dataV4_topV4Pools__totalLiquidity = _dataV4_topV4Pools_.totalLiquidity) === null || _dataV4_topV4Pools__totalLiquidity === void 0 ? void 0 : _dataV4_topV4Pools__totalLiquidity.value
            },
            updateQuery: (prev, { fetchMoreResult })=>{
                if (!fetchMoreResult || !prev || !Object.keys(prev).length) {
                    loadingMoreV4.current = false;
                    return prev;
                }
                if (!loadingMoreV3.current && !loadingMoreV2.current) {
                    var _onComplete;
                    (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
                }
                const mergedData = {
                    topV4Pools: [
                        ...(prev.topV4Pools ?? []).slice(),
                        ...(fetchMoreResult.topV4Pools ?? []).slice()
                    ]
                };
                loadingMoreV4.current = false;
                return mergedData;
            }
        });
        fetchMoreV3({
            variables: {
                cursor: (_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : (_dataV3_topV3Pools = _dataV3.topV3Pools) === null || _dataV3_topV3Pools === void 0 ? void 0 : (_dataV3_topV3Pools_ = _dataV3_topV3Pools[dataV3.topV3Pools.length - 1]) === null || _dataV3_topV3Pools_ === void 0 ? void 0 : (_dataV3_topV3Pools__totalLiquidity = _dataV3_topV3Pools_.totalLiquidity) === null || _dataV3_topV3Pools__totalLiquidity === void 0 ? void 0 : _dataV3_topV3Pools__totalLiquidity.value
            },
            updateQuery: (prev, { fetchMoreResult })=>{
                if (!fetchMoreResult || !prev || !Object.keys(prev).length) {
                    loadingMoreV3.current = false;
                    return prev;
                }
                if (!loadingMoreV2.current && !loadingMoreV4.current) {
                    var _onComplete;
                    (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
                }
                const mergedData = {
                    topV3Pools: [
                        ...(prev.topV3Pools ?? []).slice(),
                        ...(fetchMoreResult.topV3Pools ?? []).slice()
                    ]
                };
                loadingMoreV3.current = false;
                return mergedData;
            }
        });
        fetchMoreV2({
            variables: {
                cursor: (_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : (_dataV2_topV2Pairs = _dataV2.topV2Pairs) === null || _dataV2_topV2Pairs === void 0 ? void 0 : (_dataV2_topV2Pairs_ = _dataV2_topV2Pairs[dataV2.topV2Pairs.length - 1]) === null || _dataV2_topV2Pairs_ === void 0 ? void 0 : (_dataV2_topV2Pairs__totalLiquidity = _dataV2_topV2Pairs_.totalLiquidity) === null || _dataV2_topV2Pairs__totalLiquidity === void 0 ? void 0 : _dataV2_topV2Pairs__totalLiquidity.value
            },
            updateQuery: (prev, { fetchMoreResult })=>{
                if (!fetchMoreResult || !prev || !Object.keys(prev).length) {
                    loadingMoreV2.current = false;
                    return prev;
                }
                if (!loadingMoreV3.current && !loadingMoreV4.current) {
                    var _onComplete;
                    (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
                }
                const mergedData = {
                    topV2Pairs: [
                        ...(prev.topV2Pairs ?? []).slice(),
                        ...(fetchMoreResult.topV2Pairs ?? []).slice()
                    ]
                };
                loadingMoreV2.current = false;
                return mergedData;
            }
        });
    }, [
        (_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : _dataV2.topV2Pairs,
        (_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : _dataV3.topV3Pools,
        (_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : _dataV4.topV4Pools,
        fetchMoreV2,
        fetchMoreV3,
        fetchMoreV4
    ]);
    return (0,react.useMemo)(()=>{
        var _dataV4_topV4Pools, _dataV4, _dataV3_topV3Pools, _dataV3, _dataV2_topV2Pairs, _dataV2;
        const topV4Pools = ((_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : (_dataV4_topV4Pools = _dataV4.topV4Pools) === null || _dataV4_topV4Pools === void 0 ? void 0 : _dataV4_topV4Pools.map((pool)=>{
            var _pool_totalLiquidity, _pool_volume24h, _pool_volume30d, _pool_volume24h1, _pool_totalLiquidity1, _pool_volume24h2, _pool_totalLiquidity2, _pool_hook;
            return {
                hash: pool.poolId,
                token0: pool.token0,
                token1: pool.token1,
                tvl: (_pool_totalLiquidity = pool.totalLiquidity) === null || _pool_totalLiquidity === void 0 ? void 0 : _pool_totalLiquidity.value,
                volume24h: (_pool_volume24h = pool.volume24h) === null || _pool_volume24h === void 0 ? void 0 : _pool_volume24h.value,
                volume30d: (_pool_volume30d = pool.volume30d) === null || _pool_volume30d === void 0 ? void 0 : _pool_volume30d.value,
                volOverTvl: (0,useTopPools/* calculate1DVolOverTvl */.DF)((_pool_volume24h1 = pool.volume24h) === null || _pool_volume24h1 === void 0 ? void 0 : _pool_volume24h1.value, (_pool_totalLiquidity1 = pool.totalLiquidity) === null || _pool_totalLiquidity1 === void 0 ? void 0 : _pool_totalLiquidity1.value),
                apr: (0,useTopPools/* calculateApr */.r6)((_pool_volume24h2 = pool.volume24h) === null || _pool_volume24h2 === void 0 ? void 0 : _pool_volume24h2.value, (_pool_totalLiquidity2 = pool.totalLiquidity) === null || _pool_totalLiquidity2 === void 0 ? void 0 : _pool_totalLiquidity2.value, pool.feeTier),
                feeTier: pool.feeTier,
                protocolVersion: pool.protocolVersion,
                hookAddress: (_pool_hook = pool.hook) === null || _pool_hook === void 0 ? void 0 : _pool_hook.address
            };
        })) ?? [];
        const topV3Pools = ((_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : (_dataV3_topV3Pools = _dataV3.topV3Pools) === null || _dataV3_topV3Pools === void 0 ? void 0 : _dataV3_topV3Pools.map((pool)=>{
            var _pool_totalLiquidity, _pool_volume24h, _pool_volume30d, _pool_volume24h1, _pool_totalLiquidity1, _pool_volume24h2, _pool_totalLiquidity2;
            return {
                hash: pool.address,
                token0: pool.token0,
                token1: pool.token1,
                tvl: (_pool_totalLiquidity = pool.totalLiquidity) === null || _pool_totalLiquidity === void 0 ? void 0 : _pool_totalLiquidity.value,
                volume24h: (_pool_volume24h = pool.volume24h) === null || _pool_volume24h === void 0 ? void 0 : _pool_volume24h.value,
                volume30d: (_pool_volume30d = pool.volume30d) === null || _pool_volume30d === void 0 ? void 0 : _pool_volume30d.value,
                volOverTvl: (0,useTopPools/* calculate1DVolOverTvl */.DF)((_pool_volume24h1 = pool.volume24h) === null || _pool_volume24h1 === void 0 ? void 0 : _pool_volume24h1.value, (_pool_totalLiquidity1 = pool.totalLiquidity) === null || _pool_totalLiquidity1 === void 0 ? void 0 : _pool_totalLiquidity1.value),
                apr: (0,useTopPools/* calculateApr */.r6)((_pool_volume24h2 = pool.volume24h) === null || _pool_volume24h2 === void 0 ? void 0 : _pool_volume24h2.value, (_pool_totalLiquidity2 = pool.totalLiquidity) === null || _pool_totalLiquidity2 === void 0 ? void 0 : _pool_totalLiquidity2.value, pool.feeTier),
                feeTier: pool.feeTier,
                protocolVersion: pool.protocolVersion
            };
        })) ?? [];
        const topV2Pairs = ((_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : (_dataV2_topV2Pairs = _dataV2.topV2Pairs) === null || _dataV2_topV2Pairs === void 0 ? void 0 : _dataV2_topV2Pairs.map((pool)=>{
            var _pool_totalLiquidity, _pool_volume24h, _pool_volume30d, _pool_volume24h1, _pool_totalLiquidity1, _pool_volume24h2, _pool_totalLiquidity2;
            return {
                hash: pool.address,
                token0: pool.token0,
                token1: pool.token1,
                tvl: (_pool_totalLiquidity = pool.totalLiquidity) === null || _pool_totalLiquidity === void 0 ? void 0 : _pool_totalLiquidity.value,
                volume24h: (_pool_volume24h = pool.volume24h) === null || _pool_volume24h === void 0 ? void 0 : _pool_volume24h.value,
                volume30d: (_pool_volume30d = pool.volume30d) === null || _pool_volume30d === void 0 ? void 0 : _pool_volume30d.value,
                volOverTvl: (0,useTopPools/* calculate1DVolOverTvl */.DF)((_pool_volume24h1 = pool.volume24h) === null || _pool_volume24h1 === void 0 ? void 0 : _pool_volume24h1.value, (_pool_totalLiquidity1 = pool.totalLiquidity) === null || _pool_totalLiquidity1 === void 0 ? void 0 : _pool_totalLiquidity1.value),
                apr: (0,useTopPools/* calculateApr */.r6)((_pool_volume24h2 = pool.volume24h) === null || _pool_volume24h2 === void 0 ? void 0 : _pool_volume24h2.value, (_pool_totalLiquidity2 = pool.totalLiquidity) === null || _pool_totalLiquidity2 === void 0 ? void 0 : _pool_totalLiquidity2.value, useTopPools/* V2_BIPS */.y9),
                feeTier: useTopPools/* V2_BIPS */.y9,
                protocolVersion: pool.protocolVersion
            };
        })) ?? [];
        const pools = (0,useTopPools/* sortPools */.s$)([
            ...topV4Pools,
            ...topV3Pools,
            ...topV2Pairs
        ], sortState).slice(0, sizeRef.current);
        return {
            loading,
            errorV2,
            errorV3,
            errorV4,
            pools,
            loadMore
        };
    }, [
        (_dataV21 = dataV2) === null || _dataV21 === void 0 ? void 0 : _dataV21.topV2Pairs,
        (_dataV31 = dataV3) === null || _dataV31 === void 0 ? void 0 : _dataV31.topV3Pools,
        (_dataV41 = dataV4) === null || _dataV41 === void 0 ? void 0 : _dataV41.topV4Pools,
        errorV2,
        errorV3,
        errorV4,
        loadMore,
        loading,
        sortState
    ]);
}

// EXTERNAL MODULE: ./src/graphql/data/util.tsx
var util = __webpack_require__(153152);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../node_modules/jotai/utils.js
var jotai_utils = __webpack_require__(780387);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/tables/TokenDetailsPoolsTable.tsx


const TokenDetailsPoolsTable_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";









const HIDDEN_COLUMNS = [
    useTopPools/* PoolSortFields */.ay.VolOverTvl,
    useTopPools/* PoolSortFields */.ay.RewardApr
];
function TokenDetailsPoolsTable({ chainId, referenceToken }) {
    const sortMethod = (0,jotai.useAtomValue)(PoolTable/* sortMethodAtom */.AY);
    const sortAscending = (0,jotai.useAtomValue)(PoolTable/* sortAscendingAtom */.$E);
    const sortState = (0,react.useMemo)(()=>({
            sortBy: sortMethod,
            sortDirection: sortAscending ? util/* OrderDirection */.N9.Asc : util/* OrderDirection */.N9.Desc
        }), [
        sortAscending,
        sortMethod
    ]);
    const { pools, loading, errorV2, errorV3, loadMore } = usePoolsFromTokenAddress(referenceToken.address, sortState, chainId);
    const combinedError = errorV2 && errorV3 ? new errors/* ApolloError */.cA({
        errorMessage: `Could not retrieve V2 and V3 Pools for token ${referenceToken.address} on chain: ${chainId}`
    }) : void 0;
    const allDataStillLoading = loading && !pools.length;
    (0,outageBanner/* useUpdateManualOutage */.c)({
        chainId,
        errorV3,
        errorV2
    });
    const resetSortMethod = (0,jotai_utils.useResetAtom)(PoolTable/* sortMethodAtom */.AY);
    const resetSortAscending = (0,jotai_utils.useResetAtom)(PoolTable/* sortAscendingAtom */.$E);
    (0,react.useEffect)(()=>{
        resetSortMethod();
        resetSortAscending();
    }, [
        resetSortAscending,
        resetSortMethod
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        "data-testid": `tdp-pools-table-${referenceToken.address.toLowerCase()}`,
        className: TokenDetailsPoolsTable_cn,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolTable/* PoolsTable */.NE, {
            pools: pools,
            loading: allDataStillLoading,
            error: combinedError,
            maxHeight: 600,
            hiddenColumns: HIDDEN_COLUMNS,
            loadMore: loadMore,
            forcePinning: true
        })
    });
}
__webpack_require__(574725);

// EXTERNAL MODULE: ../../node_modules/@tanstack/table-core/build/lib/index.mjs
var lib = __webpack_require__(873705);
// EXTERNAL MODULE: ./src/components/Table/index.tsx + 2 modules
var Table = __webpack_require__(100700);
// EXTERNAL MODULE: ./src/components/Table/Cell.tsx
var Cell = __webpack_require__(839739);
// EXTERNAL MODULE: ./src/components/Table/Filter.tsx
var Filter = __webpack_require__(838142);
// EXTERNAL MODULE: ./src/components/Table/styled.tsx
var styled = __webpack_require__(106411);
// EXTERNAL MODULE: ./src/hooks/useIsWindowVisible.ts
var useIsWindowVisible = __webpack_require__(830316);
// EXTERNAL MODULE: ./src/graphql/data/transactionLoadMore.ts
var transactionLoadMore = __webpack_require__(931205);
// EXTERNAL MODULE: ./src/graphql/data/mergePoolTransactions.ts
var mergePoolTransactions = __webpack_require__(487342);
;// CONCATENATED MODULE: ./src/graphql/data/useTokenTransactions.ts








var TokenTransactionType = /* @__PURE__ */ ((TokenTransactionType2)=>{
    TokenTransactionType2["BUY"] = "Buy";
    TokenTransactionType2["SELL"] = "Sell";
    return TokenTransactionType2;
})(TokenTransactionType || {});
const TokenTransactionDefaultQuerySize = 25;
function useTokenTransactions(address, chainId, filter = [
    "Buy" /* BUY */ ,
    "Sell" /* SELL */ 
]) {
    var _dataV2_token, _dataV2, _dataV3_token, _dataV3, _dataV4_token, _dataV4, _dataV2_token1, _dataV21, _dataV3_token1, _dataV31, _dataV4_token1, _dataV41;
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const isWindowVisible = (0,useIsWindowVisible/* default */.Z)();
    const { data: dataV4, loading: loadingV4, fetchMore: fetchMoreV4, error: errorV4 } = (0,types_and_hooks.useV4TokenTransactionsQuery)({
        variables: {
            address: address.toLowerCase(),
            chain: (0,utils.toGraphQLChain)(chainId ?? defaultChainId),
            first: TokenTransactionDefaultQuerySize
        },
        skip: !isWindowVisible
    });
    const { data: dataV3, loading: loadingV3, fetchMore: fetchMoreV3, error: errorV3 } = (0,types_and_hooks.useV3TokenTransactionsQuery)({
        variables: {
            address: address.toLowerCase(),
            chain: (0,utils.toGraphQLChain)(chainId ?? defaultChainId),
            first: TokenTransactionDefaultQuerySize
        },
        skip: !isWindowVisible
    });
    const { data: dataV2, loading: loadingV2, error: errorV2, fetchMore: fetchMoreV2 } = (0,types_and_hooks.useV2TokenTransactionsQuery)({
        variables: {
            address: address.toLowerCase(),
            first: TokenTransactionDefaultQuerySize,
            chain: (0,utils.toGraphQLChain)(chainId)
        },
        skip: !isWindowVisible
    });
    const loadingMoreV4 = (0,react.useRef)(false);
    const loadingMoreV3 = (0,react.useRef)(false);
    const loadingMoreV2 = (0,react.useRef)(false);
    const querySizeRef = (0,react.useRef)(TokenTransactionDefaultQuerySize);
    const loadMore = (0,react.useCallback)(({ onComplete })=>{
        var _dataV4_token, _dataV4, _dataV3_token, _dataV3, _dataV2_token, _dataV2;
        if (loadingMoreV4.current || loadingMoreV3.current || loadingMoreV2.current) {
            return;
        }
        querySizeRef.current += TokenTransactionDefaultQuerySize;
        if (!isWindowVisible) {
            var _onComplete;
            (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
            return;
        }
        (0,transactionLoadMore/* runMultiProtocolTransactionFetchMore */.p)([
            (0,transactionLoadMore/* protocolTransactionFetchMoreConfig */.AL)({
                slot: loadingMoreV4,
                transactions: (_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : (_dataV4_token = _dataV4.token) === null || _dataV4_token === void 0 ? void 0 : _dataV4_token.v4Transactions,
                fetchMore: (0,transactionLoadMore/* asApolloTransactionFetchMore */.DO)(fetchMoreV4),
                buildVariables: (cursor)=>({
                        cursor
                    }),
                updateQuery: (prev, { fetchMoreResult })=>{
                    var _prev_token, _prev, _prev_token1, _prev1, _prev_token2, _fetchMoreResult_token;
                    if (!fetchMoreResult) {
                        return prev;
                    }
                    return {
                        token: {
                            ...prev.token,
                            id: ((_prev = prev) === null || _prev === void 0 ? void 0 : (_prev_token = _prev.token) === null || _prev_token === void 0 ? void 0 : _prev_token.id) ?? "",
                            chain: ((_prev1 = prev) === null || _prev1 === void 0 ? void 0 : (_prev_token1 = _prev1.token) === null || _prev_token1 === void 0 ? void 0 : _prev_token1.chain) ?? types_and_hooks.Chain.Ethereum,
                            v4Transactions: [
                                ...((_prev_token2 = prev.token) === null || _prev_token2 === void 0 ? void 0 : _prev_token2.v4Transactions) ?? [],
                                ...((_fetchMoreResult_token = fetchMoreResult.token) === null || _fetchMoreResult_token === void 0 ? void 0 : _fetchMoreResult_token.v4Transactions) ?? []
                            ]
                        }
                    };
                }
            }),
            (0,transactionLoadMore/* protocolTransactionFetchMoreConfig */.AL)({
                slot: loadingMoreV3,
                transactions: (_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : (_dataV3_token = _dataV3.token) === null || _dataV3_token === void 0 ? void 0 : _dataV3_token.v3Transactions,
                fetchMore: (0,transactionLoadMore/* asApolloTransactionFetchMore */.DO)(fetchMoreV3),
                buildVariables: (cursor)=>({
                        cursor
                    }),
                updateQuery: (prev, { fetchMoreResult })=>{
                    var _prev_token, _prev, _prev_token1, _prev1, _prev_token2, _fetchMoreResult_token;
                    if (!fetchMoreResult) {
                        return prev;
                    }
                    return {
                        token: {
                            ...prev.token,
                            id: ((_prev = prev) === null || _prev === void 0 ? void 0 : (_prev_token = _prev.token) === null || _prev_token === void 0 ? void 0 : _prev_token.id) ?? "",
                            chain: ((_prev1 = prev) === null || _prev1 === void 0 ? void 0 : (_prev_token1 = _prev1.token) === null || _prev_token1 === void 0 ? void 0 : _prev_token1.chain) ?? types_and_hooks.Chain.Ethereum,
                            v3Transactions: [
                                ...((_prev_token2 = prev.token) === null || _prev_token2 === void 0 ? void 0 : _prev_token2.v3Transactions) ?? [],
                                ...((_fetchMoreResult_token = fetchMoreResult.token) === null || _fetchMoreResult_token === void 0 ? void 0 : _fetchMoreResult_token.v3Transactions) ?? []
                            ]
                        }
                    };
                }
            }),
            (0,transactionLoadMore/* protocolTransactionFetchMoreConfig */.AL)({
                slot: loadingMoreV2,
                transactions: (_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : (_dataV2_token = _dataV2.token) === null || _dataV2_token === void 0 ? void 0 : _dataV2_token.v2Transactions,
                fetchMore: (0,transactionLoadMore/* asApolloTransactionFetchMore */.DO)(fetchMoreV2),
                buildVariables: (cursor)=>({
                        cursor
                    }),
                updateQuery: (prev, { fetchMoreResult })=>{
                    var _prev_token, _prev, _prev_token1, _prev1, _prev_token2, _fetchMoreResult_token;
                    if (!fetchMoreResult) {
                        return prev;
                    }
                    return {
                        token: {
                            ...prev.token,
                            id: ((_prev = prev) === null || _prev === void 0 ? void 0 : (_prev_token = _prev.token) === null || _prev_token === void 0 ? void 0 : _prev_token.id) ?? "",
                            chain: ((_prev1 = prev) === null || _prev1 === void 0 ? void 0 : (_prev_token1 = _prev1.token) === null || _prev_token1 === void 0 ? void 0 : _prev_token1.chain) ?? types_and_hooks.Chain.Ethereum,
                            v2Transactions: [
                                ...((_prev_token2 = prev.token) === null || _prev_token2 === void 0 ? void 0 : _prev_token2.v2Transactions) ?? [],
                                ...((_fetchMoreResult_token = fetchMoreResult.token) === null || _fetchMoreResult_token === void 0 ? void 0 : _fetchMoreResult_token.v2Transactions) ?? []
                            ]
                        }
                    };
                }
            })
        ], onComplete);
    }, [
        (_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : (_dataV2_token = _dataV2.token) === null || _dataV2_token === void 0 ? void 0 : _dataV2_token.v2Transactions,
        (_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : (_dataV3_token = _dataV3.token) === null || _dataV3_token === void 0 ? void 0 : _dataV3_token.v3Transactions,
        (_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : (_dataV4_token = _dataV4.token) === null || _dataV4_token === void 0 ? void 0 : _dataV4_token.v4Transactions,
        fetchMoreV2,
        fetchMoreV3,
        fetchMoreV4,
        isWindowVisible
    ]);
    const filterTransaction = (0,react.useCallback)((tx)=>{
        var _tokenBeingSold_address;
        if (!tx) {
            return false;
        }
        const tokenBeingSold = parseFloat(tx.token0Quantity) > 0 ? tx.token0 : tx.token1;
        const isSell = ((_tokenBeingSold_address = tokenBeingSold.address) === null || _tokenBeingSold_address === void 0 ? void 0 : _tokenBeingSold_address.toLowerCase()) === address.toLowerCase();
        return tx.type === types_and_hooks.PoolTransactionType.Swap && filter.includes(isSell ? "Sell" /* SELL */  : "Buy" /* BUY */ );
    }, [
        address,
        filter
    ]);
    const transactions = (0,react.useMemo)(()=>{
        var _dataV4_token, _dataV4, _dataV3_token, _dataV3, _dataV2_token, _dataV2;
        return (0,mergePoolTransactions/* dedupePoolTransactions */.l)([
            ...((_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : (_dataV4_token = _dataV4.token) === null || _dataV4_token === void 0 ? void 0 : _dataV4_token.v4Transactions) ?? [],
            ...((_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : (_dataV3_token = _dataV3.token) === null || _dataV3_token === void 0 ? void 0 : _dataV3_token.v3Transactions) ?? [],
            ...((_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : (_dataV2_token = _dataV2.token) === null || _dataV2_token === void 0 ? void 0 : _dataV2_token.v2Transactions) ?? []
        ].filter(filterTransaction)).sort((a, b)=>{
            var _a, _b, _a1;
            return ((_a = a) === null || _a === void 0 ? void 0 : _a.timestamp) && ((_b = b) === null || _b === void 0 ? void 0 : _b.timestamp) ? b.timestamp - a.timestamp : ((_a1 = a) === null || _a1 === void 0 ? void 0 : _a1.timestamp) === null ? -1 : 1;
        }).slice(0, querySizeRef.current);
    }, [
        (_dataV21 = dataV2) === null || _dataV21 === void 0 ? void 0 : (_dataV2_token1 = _dataV21.token) === null || _dataV2_token1 === void 0 ? void 0 : _dataV2_token1.v2Transactions,
        (_dataV31 = dataV3) === null || _dataV31 === void 0 ? void 0 : (_dataV3_token1 = _dataV31.token) === null || _dataV3_token1 === void 0 ? void 0 : _dataV3_token1.v3Transactions,
        (_dataV41 = dataV4) === null || _dataV41 === void 0 ? void 0 : (_dataV4_token1 = _dataV41.token) === null || _dataV4_token1 === void 0 ? void 0 : _dataV4_token1.v4Transactions,
        filterTransaction
    ]);
    return (0,react.useMemo)(()=>{
        return {
            transactions: transactions.filter((tx)=>tx !== void 0),
            loading: loadingV4 || loadingV3 || loadingV2 || !isWindowVisible,
            errorV2,
            errorV3,
            errorV4,
            loadMore
        };
    }, [
        transactions,
        loadingV4,
        loadingV3,
        loadingV2,
        isWindowVisible,
        loadMore,
        errorV2,
        errorV3,
        errorV4
    ]);
}

// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var esm_styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/fiatCurrency/hooks.ts
var hooks = __webpack_require__(678987);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/tables/TransactionsTable.tsx


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _justifyContent-flex-end ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _justifyContent-flex-end _alignItems-center ";
const TransactionsTable_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
















const TableWrapper = (0,esm_styled/* styled */.z)(Flex.Flex, {
    position: "relative",
    minHeight: 158
});
function TransactionsTable({ chainId, referenceToken }) {
    const activeLocalCurrency = (0,hooks.useAppFiatCurrency)();
    const { formatNumber, formatFiatPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    const [filterModalIsOpen, toggleFilterModal] = (0,react.useReducer)((s)=>!s, false);
    const filterAnchorRef = (0,react.useRef)(null);
    const [filter, setFilters] = (0,react.useState)([
        TokenTransactionType.BUY,
        TokenTransactionType.SELL
    ]);
    const { transactions, loading, loadMore, errorV2, errorV3 } = useTokenTransactions(referenceToken.address, chainId, filter);
    const combinedError = errorV2 && errorV3 ? new errors/* ApolloError */.cA({
        errorMessage: `Could not retrieve V2 and V3 Transactions for token: ${referenceToken.address} on chain: ${chainId}`
    }) : void 0;
    const allDataStillLoading = loading && !transactions.length;
    (0,outageBanner/* useUpdateManualOutage */.c)({
        chainId,
        errorV3,
        errorV2
    });
    const unwrappedReferenceToken = (0,util/* unwrapToken */.vR)(chainId, referenceToken);
    const data = (0,react.useMemo)(()=>transactions.map((transaction)=>{
            const swapLeg0 = {
                address: transaction.token0.address,
                symbol: transaction.token0.symbol,
                amount: parseFloat(transaction.token0Quantity),
                token: transaction.token0
            };
            const swapLeg1 = {
                address: transaction.token1.address,
                symbol: transaction.token1.symbol,
                amount: parseFloat(transaction.token1Quantity),
                token: transaction.token1
            };
            const token0IsBeingSold = parseFloat(transaction.token0Quantity) > 0;
            return {
                hash: transaction.hash,
                timestamp: transaction.timestamp,
                input: token0IsBeingSold ? swapLeg0 : swapLeg1,
                output: token0IsBeingSold ? swapLeg1 : swapLeg0,
                usdValue: transaction.usdValue.value,
                makerAddress: transaction.account
            };
        }), [
        transactions
    ]);
    const media = (0,useMedia/* useMedia */.GS)();
    const showLoadingSkeleton = allDataStillLoading || !!combinedError;
    const columns = (0,react.useMemo)(()=>{
        const columnHelper = (0,lib/* createColumnHelper */.Cl)();
        return [
            columnHelper.accessor((row)=>row, {
                id: "timestamp",
                maxSize: 80,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-start",
                        grow: true,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: TransactionsTable_cn,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.time"
                                })
                            })
                        })
                    }),
                cell: (row)=>{
                    var _row_getValue, _row, _row_getValue1, _row1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-start",
                        grow: true,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TimestampCell */._q, {
                            timestamp: Number((_row_getValue = (_row = row).getValue) === null || _row_getValue === void 0 ? void 0 : _row_getValue.call(_row).timestamp),
                            link: (0,linking.getExplorerLink)(chainId, (_row_getValue1 = (_row1 = row).getValue) === null || _row_getValue1 === void 0 ? void 0 : _row_getValue1.call(_row1).hash, linking.ExplorerDataType.TRANSACTION)
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.output.address, {
                id: "swap-type",
                maxSize: 80,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-start",
                        grow: true,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* FilterHeaderRow */.j4, {
                            clickable: filterModalIsOpen,
                            onPress: filterModalIsOpen ? void 0 : toggleFilterModal,
                            alignItems: "center",
                            ref: filterAnchorRef,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Filter/* Filter */.w, {
                                    allFilters: Object.values(TokenTransactionType),
                                    activeFilter: filter,
                                    setFilters: setFilters,
                                    isOpen: filterModalIsOpen,
                                    toggleFilterModal: toggleFilterModal,
                                    anchorRef: filterAnchorRef
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.type.label"
                                    })
                                })
                            ]
                        })
                    }),
                cell: (outputTokenAddress)=>{
                    var _outputTokenAddress_getValue, _outputTokenAddress;
                    const isBuy = String((_outputTokenAddress_getValue = (_outputTokenAddress = outputTokenAddress).getValue) === null || _outputTokenAddress_getValue === void 0 ? void 0 : _outputTokenAddress_getValue.call(_outputTokenAddress)).toLowerCase() === referenceToken.address.toLowerCase();
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-start",
                        grow: true,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            color: isBuy ? "$statusSuccess" : "$statusCritical",
                            children: isBuy ? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.buy.label"
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.sell.label"
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>{
                var _row_input_address;
                return ((_row_input_address = row.input.address) === null || _row_input_address === void 0 ? void 0 : _row_input_address.toLowerCase()) === referenceToken.address.toLowerCase() ? row.input.amount : row.output.amount;
            }, {
                id: "reference-amount",
                maxSize: 80,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: [
                                "$",
                                unwrappedReferenceToken.symbol
                            ]
                        })
                    }),
                cell: (inputTokenAmount)=>{
                    var _inputTokenAmount_getValue, _inputTokenAmount;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: formatNumber({
                                input: Math.abs((_inputTokenAmount_getValue = (_inputTokenAmount = inputTokenAmount).getValue) === null || _inputTokenAmount_getValue === void 0 ? void 0 : _inputTokenAmount_getValue.call(_inputTokenAmount)) || 0
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>{
                var _row_input_address;
                const nonReferenceSwapLeg = ((_row_input_address = row.input.address) === null || _row_input_address === void 0 ? void 0 : _row_input_address.toLowerCase()) === referenceToken.address.toLowerCase() ? row.output : row.input;
                return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* EllipsisText */.Dd, {
                            maxWidth: 75,
                            children: formatNumber({
                                input: Math.abs(nonReferenceSwapLeg.amount) || 0,
                                type: formatNumbers/* NumberType */.sw.TokenQuantityStats
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TokenLinkCell */.Jn, {
                            token: nonReferenceSwapLeg.token
                        })
                    ]
                });
            }, {
                id: "non-reference-amount",
                maxSize: 160,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.for"
                            })
                        })
                    }),
                cell: (swapOutput)=>{
                    var _swapOutput_getValue, _swapOutput;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: (_swapOutput_getValue = (_swapOutput = swapOutput).getValue) === null || _swapOutput_getValue === void 0 ? void 0 : _swapOutput_getValue.call(_swapOutput)
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.usdValue, {
                id: "fiat-value",
                maxSize: 100,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn3,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderSortText */.Hu, {
                                children: activeLocalCurrency
                            })
                        })
                    }),
                cell: (fiat)=>{
                    var _fiat_getValue, _fiat;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: formatFiatPrice({
                                price: (_fiat_getValue = (_fiat = fiat).getValue) === null || _fiat_getValue === void 0 ? void 0 : _fiat_getValue.call(_fiat)
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.makerAddress, {
                id: "maker-address",
                maxSize: 130,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.wallet.label"
                            })
                        })
                    }),
                cell: (makerAddress)=>{
                    var _makerAddress_getValue, _makerAddress, _makerAddress_getValue1, _makerAddress1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* StyledExternalLink */.Bq, {
                            href: (0,linking.getExplorerLink)(chainId, (_makerAddress_getValue = (_makerAddress = makerAddress).getValue) === null || _makerAddress_getValue === void 0 ? void 0 : _makerAddress_getValue.call(_makerAddress), linking.ExplorerDataType.ADDRESS),
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                                children: (0,addresses.shortenAddress)((_makerAddress_getValue1 = (_makerAddress1 = makerAddress).getValue) === null || _makerAddress_getValue1 === void 0 ? void 0 : _makerAddress_getValue1.call(_makerAddress1))
                            })
                        })
                    });
                }
            })
        ];
    }, [
        showLoadingSkeleton,
        chainId,
        filterModalIsOpen,
        filter,
        referenceToken.address,
        unwrappedReferenceToken.symbol,
        formatNumber,
        activeLocalCurrency,
        formatFiatPrice
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TableWrapper, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table/* Table */.i, {
            columns: columns,
            data: data,
            loading: allDataStillLoading,
            error: combinedError,
            loadMore: loadMore,
            maxHeight: 600,
            defaultPinnedColumns: [
                "timestamp",
                "swap-type"
            ],
            forcePinning: media.xxl
        })
    });
}
__webpack_require__(775863);

// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/ActivitySection.tsx










const Container = (0,esm_styled/* styled */.z)(Flex.Flex, {
    width: "100%"
});
const Tab = (0,esm_styled/* styled */.z)(Text.Text, {
    color: "$neutral1",
    variant: "heading3",
    ...clickable/* ClickableTamaguiStyle */.G
});
var ActivityTab = /* @__PURE__ */ ((ActivityTab2)=>{
    ActivityTab2[ActivityTab2["Txs"] = 0] = "Txs";
    ActivityTab2[ActivityTab2["Pools"] = 1] = "Pools";
    return ActivityTab2;
})(ActivityTab || {});
function ActivitySection() {
    const { wrapped: referenceToken, chainId } = (0,TDPContext/* useTDPContext */.U)().currency;
    const [activityInView, setActivityInView] = (0,react.useState)(0 /* Txs */ );
    if (!referenceToken) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Container, {
        "data-testid": testIDs.TestID.TokenDetailsActivitySection,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                row: true,
                gap: "$spacing24",
                mb: "$spacing24",
                id: "activity-header",
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Tab, {
                        color: activityInView === 0 /* Txs */  ? "$neutral1" : "$neutral2",
                        onPress: ()=>setActivityInView(0 /* Txs */ ),
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.transactions"
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Tab, {
                        color: activityInView === 1 /* Pools */  ? "$neutral1" : "$neutral2",
                        onPress: ()=>setActivityInView(1 /* Pools */ ),
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.pools"
                        })
                    })
                ]
            }),
            activityInView === 0 /* Txs */  && /*#__PURE__*/ (0,jsx_runtime.jsx)(TransactionsTable, {
                chainId: chainId,
                referenceToken: referenceToken
            }),
            activityInView === 1 /* Pools */  && /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenDetailsPoolsTable, {
                chainId: chainId,
                referenceToken: referenceToken
            })
        ]
    });
}

// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioLogo.tsx + 1 modules
var PortfolioLogo = __webpack_require__(104344);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ../../packages/ui/src/theme/breakpoints.ts
var breakpoints = __webpack_require__(15935);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/BalanceSummary.tsx
















const BalancesCard = styled_components/* default */.ZP.div`
  color: ${({ theme })=>theme.neutral1};
  display: flex;
  flex-direction: column;
  gap: 24px;
  height: fit-content;
  width: 100%;

  @media screen and (min-width: ${breakpoints/* breakpoints */.AV.lg}px) {
    display: flex;
  }
`;
const BalanceSection = styled_components/* default */.ZP.div`
  height: fit-content;
  width: 100%;
`;
const BalanceRow = styled_components/* default */.ZP.div`
  align-items: center;
  display: flex;
  flex-direction: row;
  margin-top: 12px;
`;
const BalanceItem = styled_components/* default */.ZP.div`
  display: flex;
  align-items: center;
`;
const BalanceAmountsContainer = styled_components/* default */.ZP.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  margin-left: 12px;
  ${({ $alignLeft })=>$alignLeft && `
    justify-content: start;
    gap: 8px;
  `}
`;
const Balance = ({ currency, chainId = types.UniverseChainId.Mainnet, gqlBalance, alignLeft = false, onClick })=>{
    var _gqlBalance, _gqlBalance_denominatedValue, _gqlBalance1, _gqlBalance_token_project_logo, _gqlBalance_token_project, _gqlBalance_token, _gqlBalance2;
    const { formatNumber } = (0,formatNumbers/* useFormatter */.Gb)();
    const currencies = (0,react.useMemo)(()=>[
            currency
        ], [
        currency
    ]);
    const formattedGqlBalance = formatNumber({
        input: (_gqlBalance = gqlBalance) === null || _gqlBalance === void 0 ? void 0 : _gqlBalance.quantity,
        type: formatNumbers/* NumberType */.sw.TokenNonTx
    });
    const formattedUsdGqlValue = formatNumber({
        input: (_gqlBalance1 = gqlBalance) === null || _gqlBalance1 === void 0 ? void 0 : (_gqlBalance_denominatedValue = _gqlBalance1.denominatedValue) === null || _gqlBalance_denominatedValue === void 0 ? void 0 : _gqlBalance_denominatedValue.value,
        type: formatNumbers/* NumberType */.sw.PortfolioBalance
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BalanceRow, {
        onClick: onClick,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioLogo/* PortfolioLogo */.V, {
                currencies: currencies,
                chainId: chainId,
                images: [
                    (_gqlBalance2 = gqlBalance) === null || _gqlBalance2 === void 0 ? void 0 : (_gqlBalance_token = _gqlBalance2.token) === null || _gqlBalance_token === void 0 ? void 0 : (_gqlBalance_token_project = _gqlBalance_token.project) === null || _gqlBalance_token_project === void 0 ? void 0 : (_gqlBalance_token_project_logo = _gqlBalance_token_project.logo) === null || _gqlBalance_token_project_logo === void 0 ? void 0 : _gqlBalance_token_project_logo.url
                ],
                size: 32
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BalanceAmountsContainer, {
                $alignLeft: alignLeft,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(BalanceItem, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.BodyPrimary, {
                            children: formattedUsdGqlValue
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(BalanceItem, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.BodySecondary, {
                            children: formattedGqlBalance
                        })
                    })
                ]
            })
        ]
    });
};
const PageChainBalanceSummary = ({ pageChainBalance, alignLeft = false })=>{
    var _currency;
    if (!pageChainBalance || !pageChainBalance.token) {
        return null;
    }
    const currency = (0,util/* gqlToCurrency */.Pc)(pageChainBalance.token);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BalanceSection, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.HeadlineSmall, {
                color: "neutral1",
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                    i18nKey: "tdp.balanceSummary.title"
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Balance, {
                currency: currency,
                chainId: (_currency = currency) === null || _currency === void 0 ? void 0 : _currency.chainId,
                gqlBalance: pageChainBalance,
                alignLeft: alignLeft
            })
        ]
    });
};
const OtherChainsBalanceSummary = ({ otherChainBalances, hasPageChainBalance })=>{
    const navigate = (0,dist/* useNavigate */.s0)();
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    if (!otherChainBalances.length) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BalanceSection, {
        children: [
            hasPageChainBalance ? /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.SubHeaderSmall, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                    i18nKey: "tdp.balanceSummary.otherNetworks",
                    children: "On other networks"
                })
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.HeadlineSmall, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                    i18nKey: "tdp.balanceSummary.otherNetworksBalance",
                    children: "Balance on other networks"
                })
            }),
            otherChainBalances.map((balance)=>{
                const currency = balance.token ? (0,util/* gqlToCurrency */.Pc)(balance.token) : void 0;
                const chainId = (balance.token && (0,util/* supportedChainIdFromGQLChain */.Tz)(balance.token.chain)) ?? defaultChainId;
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(Balance, {
                    currency: currency,
                    chainId: chainId,
                    gqlBalance: balance,
                    onClick: ()=>{
                        var _balance_token, _balance_token1;
                        return navigate((0,util/* getTokenDetailsURL */.dG)({
                            address: (_balance_token = balance.token) === null || _balance_token === void 0 ? void 0 : _balance_token.address,
                            chain: ((_balance_token1 = balance.token) === null || _balance_token1 === void 0 ? void 0 : _balance_token1.chain) ?? types_and_hooks.Chain.Ethereum
                        }));
                    }
                }, balance.id);
            })
        ]
    });
};
function BalanceSummary() {
    var _multiChainMap_currencyChain;
    const account = (0,useAccount/* useAccount */.m)();
    const { currencyChain, multiChainMap } = (0,TDPContext/* useTDPContext */.U)();
    const pageChainBalance = (_multiChainMap_currencyChain = multiChainMap[currencyChain]) === null || _multiChainMap_currencyChain === void 0 ? void 0 : _multiChainMap_currencyChain.balance;
    const otherChainBalances = [];
    for (const [key, value] of Object.entries(multiChainMap)){
        var _value;
        if (key !== currencyChain && ((_value = value) === null || _value === void 0 ? void 0 : _value.balance) !== void 0) {
            otherChainBalances.push(value.balance);
        }
    }
    const hasBalances = pageChainBalance || Boolean(otherChainBalances.length);
    if (!account.isConnected || !hasBalances) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BalancesCard, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PageChainBalanceSummary, {
                pageChainBalance: pageChainBalance
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(OtherChainsBalanceSummary, {
                otherChainBalances: otherChainBalances,
                hasPageChainBalance: !!pageChainBalance
            })
        ]
    });
}

// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/ChartSection/index.tsx + 11 modules
var ChartSection = __webpack_require__(654085);
// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/Skeleton.tsx + 2 modules
var Skeleton = __webpack_require__(931748);
// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/StatsSection.tsx + 1 modules
var StatsSection = __webpack_require__(797478);
// EXTERNAL MODULE: ./src/components/Icons/Etherscan.tsx
var Etherscan = __webpack_require__(61243);
;// CONCATENATED MODULE: ./src/components/Icons/Globe.tsx


const Globe = (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)("svg", {
        width: "18",
        height: "18",
        viewBox: "0 0 18 18",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        stroke: "transparent",
        ...props,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("path", {
            d: "M5.12245 9.5625C5.23495 11.8725 6.01495 14.2275 7.37245 16.32C4.19245 15.615 1.76996 12.8925 1.52246 9.5625H5.12245ZM7.37245 1.67999C4.19245 2.38499 1.76996 5.1075 1.52246 8.4375H5.12245C5.23495 6.1275 6.01495 3.77249 7.37245 1.67999ZM9.14997 1.5H8.84995L8.62496 1.82249C7.19996 3.84749 6.36745 6.1725 6.24745 8.4375H11.7525C11.6325 6.1725 10.8 3.84749 9.37496 1.82249L9.14997 1.5ZM6.24745 9.5625C6.36745 11.8275 7.19996 14.1525 8.62496 16.1775L8.84995 16.5H9.14997L9.37496 16.1775C10.8 14.1525 11.6325 11.8275 11.7525 9.5625H6.24745ZM12.8775 9.5625C12.765 11.8725 11.985 14.2275 10.6275 16.32C13.8075 15.615 16.23 12.8925 16.4775 9.5625H12.8775ZM16.4775 8.4375C16.23 5.1075 13.8075 2.38499 10.6275 1.67999C11.985 3.77249 12.765 6.1275 12.8775 8.4375H16.4775Z",
            fill: props.fill ?? "#607BEE"
        })
    });

// EXTERNAL MODULE: ./src/components/Icons/TwitterX.tsx
var TwitterX = __webpack_require__(123908);
// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/shared.ts
var shared = __webpack_require__(922643);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/components/swap/SwapLineItem.tsx + 6 modules
var SwapLineItem = __webpack_require__(508518);
// EXTERNAL MODULE: ./src/hooks/useCopyClipboard.ts
var useCopyClipboard = __webpack_require__(588641);
// EXTERNAL MODULE: ./src/hooks/useSwapTaxes.ts + 1 modules
var useSwapTaxes = __webpack_require__(828798);
// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/copy.js
var icons_copy = __webpack_require__(397688);
// EXTERNAL MODULE: ./src/theme/components/Links.tsx + 1 modules
var Links = __webpack_require__(974752);
// EXTERNAL MODULE: ./src/theme/components/styles/ellipsis.tsx
var ellipsis = __webpack_require__(582034);
// EXTERNAL MODULE: ../../node_modules/@tamagui/text/dist/esm/Paragraph.mjs
var Paragraph = __webpack_require__(778994);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/TokenDescription.tsx


const TokenDescription_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 ";






















const TokenInfoSection = (0,esm_styled/* styled */.z)(Flex.Flex, {
    gap: "$gap16",
    width: "100%",
    $xl: {
        gap: 24
    }
});
const TokenNameRow = (0,esm_styled/* styled */.z)(Flex.Flex, {
    row: true,
    gap: "$gap8",
    width: "100%"
});
const TokenButtonRow = (0,esm_styled/* styled */.z)(TokenNameRow, {
    flexWrap: "wrap"
});
const TokenInfoButton = (0,esm_styled/* styled */.z)(Flex.Flex, {
    row: true,
    alignItems: "center",
    gap: "$gap4",
    py: "$padding8",
    px: "$padding12",
    borderRadius: "$rounded20",
    backgroundColor: "$surface2",
    width: "max-content",
    ...clickable/* ClickableTamaguiStyle */.G
});
const TokenDescriptionContainer = (0,esm_styled/* styled */.z)(Text.Text, {
    variant: "body1",
    color: "$neutral1",
    maxWidth: "100%",
    maxHeight: "fit-content",
    ...ellipsis/* EllipsisTamaguiStyle */.w,
    whiteSpace: "pre-wrap",
    lineHeight: 24
});
const DescriptionVisibilityWrapper = (0,esm_styled/* styled */.z)(Paragraph/* Paragraph */.n, {
    fontWeight: "$book",
    variants: {
        visible: {
            true: {
                display: "inline"
            },
            false: {
                display: "none"
            }
        }
    }
});
const TRUNCATE_CHARACTER_COUNT = 200;
function TokenDescription() {
    var _tokenQuery_data_token, _tokenQuery_data;
    const { t } = (0,es.useTranslation)();
    const { address, currency, tokenQuery } = (0,TDPContext/* useTDPContext */.U)();
    const { neutral1 } = (0,styled_components_browser_esm/* useTheme */.Fg)();
    const { description, homepageUrl, twitterName } = ((_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : (_tokenQuery_data_token = _tokenQuery_data.token) === null || _tokenQuery_data_token === void 0 ? void 0 : _tokenQuery_data_token.project) ?? {};
    const explorerUrl = (0,linking.getExplorerLink)(currency.chainId, address, currency.isNative ? linking.ExplorerDataType.NATIVE : linking.ExplorerDataType.TOKEN);
    const [isCopied, setCopied] = (0,useCopyClipboard/* default */.Z)();
    const copy = (0,react.useCallback)(()=>{
        setCopied(address);
    }, [
        address,
        setCopied
    ]);
    const [isDescriptionTruncated, toggleIsDescriptionTruncated] = (0,react.useReducer)((x)=>!x, true);
    const truncatedDescription = (0,shared/* truncateDescription */.Nt)(description ?? "", TRUNCATE_CHARACTER_COUNT);
    const shouldTruncate = !!description && description.length > TRUNCATE_CHARACTER_COUNT;
    const showTruncatedDescription = shouldTruncate && isDescriptionTruncated;
    const { inputTax: sellFee, outputTax: buyFee } = (0,useSwapTaxes/* useSwapTaxes */.j)(address, address, currency.chainId, {
        inputCurrency: currency,
        outputCurrency: currency
    });
    const { formatPercent } = (0,formatNumbers/* useFormatter */.Gb)();
    const { sellFeeString, buyFeeString } = {
        sellFeeString: formatPercent(sellFee),
        buyFeeString: formatPercent(buyFee)
    };
    const hasFee = Boolean(parseFloat(sellFeeString)) || Boolean(parseFloat(buyFee.toFixed(2)));
    const sameFee = sellFeeString === buyFeeString;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenInfoSection, {
        "data-testid": testIDs.TestID.TokenDetailsInfoSection,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "heading3",
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                    i18nKey: "common.info.label"
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenButtonRow, {
                "data-testid": testIDs.TestID.TokenDetailsInfoLinks,
                children: [
                    !currency.isNative && /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                        disabled: true,
                        placement: "bottom",
                        size: Tooltip/* TooltipSize */.Oz.Max,
                        forceShow: isCopied,
                        text: t("common.copied"),
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenInfoButton, {
                            onPress: copy,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(icons_copy/* default */.Z, {
                                    width: "18px",
                                    height: "18px",
                                    color: neutral1
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    color: "$neutral1",
                                    children: (0,addresses.shortenAddress)(currency.address)
                                })
                            ]
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Links/* ExternalLink */.d, {
                        href: explorerUrl,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenInfoButton, {
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Etherscan/* EtherscanLogo */.P, {
                                    width: "18px",
                                    height: "18px",
                                    fill: neutral1
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    color: "$neutral1",
                                    children: currency.chainId === types.UniverseChainId.Mainnet ? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.etherscan"
                                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.explorer"
                                    })
                                })
                            ]
                        })
                    }),
                    homepageUrl && /*#__PURE__*/ (0,jsx_runtime.jsx)(Links/* ExternalLink */.d, {
                        href: homepageUrl,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenInfoButton, {
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Globe, {
                                    width: "18px",
                                    height: "18px",
                                    fill: neutral1
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    color: "$neutral1",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.website"
                                    })
                                })
                            ]
                        })
                    }),
                    twitterName && /*#__PURE__*/ (0,jsx_runtime.jsx)(Links/* ExternalLink */.d, {
                        href: `https://x.com/${twitterName}`,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenInfoButton, {
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(TwitterX/* TwitterXLogo */.E, {
                                    width: "18px",
                                    height: "18px",
                                    fill: neutral1
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    color: "$neutral1",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.twitter"
                                    })
                                })
                            ]
                        })
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TokenDescriptionContainer, {
                children: [
                    !description && /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* NoInfoAvailable */.aZ, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "tdp.noInfoAvailable"
                        })
                    }),
                    description && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DescriptionVisibilityWrapper, {
                                "data-testid": "token-description-full",
                                visible: !showTruncatedDescription,
                                children: description
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DescriptionVisibilityWrapper, {
                                "data-testid": "token-description-truncated",
                                visible: showTruncatedDescription,
                                children: truncatedDescription
                            })
                        ]
                    }),
                    shouldTruncate && /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        display: "flex",
                        color: "neutral2",
                        fontWeight: "485",
                        variant: "body2",
                        pt: "0.5em",
                        $sm: {
                            mb: "2rem"
                        },
                        onPress: toggleIsDescriptionTruncated,
                        ...clickable/* ClickableTamaguiStyle */.G,
                        "data-testid": "token-description-show-more-button",
                        children: isDescriptionTruncated ? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.showMore.button"
                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.hide.button"
                        })
                    })
                ]
            }),
            hasFee && /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                placement: "left",
                size: Tooltip/* TooltipSize */.Oz.Small,
                text: /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.Caption, {
                    color: "neutral2",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(SwapLineItem/* FOTTooltipContent */.gE, {})
                }),
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: TokenDescription_cn,
                    children: sameFee ? /*#__PURE__*/ (0,jsx_runtime.jsxs)(components_text/* ThemedText */.T.BodyPrimary, {
                        children: [
                            currency.symbol,
                            "\xa0",
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "token.fee.label"
                            }),
                            ":\xa0",
                            sellFeeString
                        ]
                    }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(components_text/* ThemedText */.T.BodyPrimary, {
                                children: [
                                    currency.symbol,
                                    "\xa0",
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "token.fee.buy.label"
                                    }),
                                    ":\xa0",
                                    buyFeeString
                                ]
                            }),
                            " ",
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(components_text/* ThemedText */.T.BodyPrimary, {
                                children: [
                                    currency.symbol,
                                    "\xa0",
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "token.fee.sell.label"
                                    }),
                                    ":\xa0",
                                    sellFeeString
                                ]
                            }),
                            " "
                        ]
                    })
                })
            })
        ]
    });
}
__webpack_require__(300706);

// EXTERNAL MODULE: ./src/components/Icons/ExplorerIcon.tsx
var ExplorerIcon = __webpack_require__(971890);
// EXTERNAL MODULE: ./src/components/Icons/Share.tsx
var Share = __webpack_require__(855713);
// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/ShareButton.tsx
var ShareButton = __webpack_require__(519384);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/link.js
var icons_link = __webpack_require__(486570);
// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/more-horizontal.js
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var MoreHorizontal=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("circle",{cx:"12",cy:"12",r:"1"}),react.createElement("circle",{cx:"19",cy:"12",r:"1"}),react.createElement("circle",{cx:"5",cy:"12",r:"1"}))}));MoreHorizontal.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},MoreHorizontal.displayName="MoreHorizontal";/* harmony default export */ const more_horizontal = (MoreHorizontal);
// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var react_router_dom_dist = __webpack_require__(679961);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/modal/AdaptiveWebModalWebBottomSheet.tsx + 1 modules
var AdaptiveWebModalWebBottomSheet = __webpack_require__(93601);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Check.tsx
var Check = __webpack_require__(666778);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/TokenDetailsHeader.tsx


const _cn7 = "  _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _display-inline-flex ";
const _cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _gap-t-space-spa1360334080 _pr-t-space-spa94665593 _pl-t-space-spa94665593 _pt-10px _pb-10px _alignItems-center _cursor-pointer _borderTopLeftRadius-t-radius-ro840690002 _borderTopRightRadius-t-radius-ro840690002 _borderBottomRightRadius-t-radius-ro840690002 _borderBottomLeftRadius-t-radius-ro840690002 _backgroundColor-0hover-surface3 ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665593 _mb-t-space-spa1360334076 ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center ";
const TokenDetailsHeader_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const TokenDetailsHeader_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center ";
const TokenDetailsHeader_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap1569  _alignItems-_sm_flex-start _flexDirection-_sm_column";





















const TokenDetailsHeader = ()=>{
    var _tokenQuery_data_token, _tokenQuery_data, _currency, _currency1;
    const { address, currency, tokenQuery } = (0,TDPContext/* useTDPContext */.U)();
    const { t } = (0,es.useTranslation)();
    const colors = (0,useSporeColors.useSporeColors)();
    const media = (0,useMedia/* useMedia */.GS)();
    const isMobileScreen = media.sm;
    const [mobileSheetOpen, toggleMobileSheet] = (0,react.useState)(false);
    const tokenSymbolName = currency.symbol ?? t("tdp.symbolNotFound");
    const explorerUrl = (0,linking.getExplorerLink)(currency.chainId, address, currency.isNative ? linking.ExplorerDataType.NATIVE : linking.ExplorerDataType.TOKEN);
    const { homepageUrl, twitterName } = ((_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : (_tokenQuery_data_token = _tokenQuery_data.token) === null || _tokenQuery_data_token === void 0 ? void 0 : _tokenQuery_data_token.project) ?? {};
    const twitterUrl = twitterName && `https://x.com/${twitterName}`;
    const [searchParams] = (0,react_router_dom_dist.useSearchParams)();
    const utmTag = `${searchParams.size > 0 ? "&" : "?"}utm_source=share-tdp&utm_medium=${isMobileScreen ? "mobile" : "web"}`;
    const currentLocation = window.location.href + utmTag;
    const twitterShareName = currency.name && currency.symbol ? `${currency.name} (${currency.symbol})` : ((_currency = currency) === null || _currency === void 0 ? void 0 : _currency.name) || ((_currency1 = currency) === null || _currency1 === void 0 ? void 0 : _currency1.symbol) || "";
    const [isCopied, setCopied] = (0,useCopyClipboard/* default */.Z)();
    const HeaderActions = (0,react.useMemo)(()=>{
        return [
            {
                title: t("common.explorer"),
                icon: currency.chainId === types.UniverseChainId.Mainnet ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Etherscan/* EtherscanLogo */.P, {
                    width: "18px",
                    height: "18px",
                    fill: colors.neutral1.val
                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(ExplorerIcon/* ExplorerIcon */.J, {
                    width: "18px",
                    height: "18px",
                    fill: colors.neutral1.val
                }),
                onPress: ()=>window.open(explorerUrl, "_blank"),
                show: !!explorerUrl
            },
            {
                title: t("common.website"),
                icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Globe, {
                    width: "18px",
                    height: "18px",
                    fill: colors.neutral1.val
                }),
                onPress: ()=>window.open(homepageUrl, "_blank"),
                show: !!homepageUrl
            },
            {
                title: t("common.twitter"),
                icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(TwitterX/* TwitterXLogo */.E, {
                    width: "18px",
                    height: "18px",
                    fill: colors.neutral1.val
                }),
                onPress: ()=>window.open(twitterUrl, "_blank"),
                show: !!twitterUrl
            },
            {
                title: isCopied ? t("common.copied") : t("common.copyLink.button"),
                icon: isCopied ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Check.Check, {
                    size: 16,
                    p: 1,
                    color: colors.statusSuccess.val
                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(icons_link/* default */.Z, {
                    size: 18,
                    color: colors.neutral1.val
                }),
                onPress: ()=>setCopied(currentLocation),
                show: isMobileScreen
            },
            {
                title: t("common.share.shareToTwitter"),
                icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Share/* Share */.m, {
                    fill: colors.neutral1.val,
                    width: 18,
                    height: 18
                }),
                onPress: ()=>(0,ShareButton/* openShareTweetWindow */.D)(twitterShareName),
                show: isMobileScreen
            }
        ];
    }, [
        t,
        currency.chainId,
        colors.neutral1.val,
        colors.statusSuccess.val,
        explorerUrl,
        homepageUrl,
        twitterUrl,
        isCopied,
        isMobileScreen,
        setCopied,
        currentLocation,
        twitterShareName
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        row: true,
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        mb: "$spacing20",
        $sm: {
            mb: "$spacing8",
            alignItems: "flex-start"
        },
        animation: "quick",
        "data-testid": testIDs.TestID.TokenInfoContainer,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: TokenDetailsHeader_cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioLogo/* PortfolioLogo */.V, {
                        currencies: [
                            currency
                        ],
                        chainId: currency.chainId,
                        size: 32
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        "data-testid": testIDs.TestID.TokenDetailsHeaderText,
                        className: TokenDetailsHeader_cn2,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "heading3",
                                minWidth: 40,
                                ...ellipsis/* EllipsisTamaguiStyle */.w,
                                children: currency.name ?? t("tdp.nameNotFound")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "heading3",
                                textTransform: "uppercase",
                                color: "$neutral2",
                                $sm: {
                                    display: "none"
                                },
                                children: tokenSymbolName
                            })
                        ]
                    })
                ]
            }),
            isMobileScreen ? /*#__PURE__*/ (0,jsx_runtime.jsx)(MobileTokenActions, {
                mobileSheetOpen: mobileSheetOpen,
                toggleMobileSheet: toggleMobileSheet,
                HeaderActions: HeaderActions
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(DesktopTokenActions, {
                HeaderActions: HeaderActions,
                twitterShareName: twitterShareName
            })
        ]
    });
};
function MobileTokenActions({ mobileSheetOpen, toggleMobileSheet, HeaderActions }) {
    const colors = (0,useSporeColors.useSporeColors)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: TokenDetailsHeader_cn3,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                height: 32,
                onPress: ()=>toggleMobileSheet(true),
                ...shared/* ActionButtonStyle */.TX,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn4,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(more_horizontal, {
                        size: 20,
                        fill: colors.neutral2.val
                    })
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(AdaptiveWebModalWebBottomSheet/* WebBottomSheet */.L, {
                isOpen: mobileSheetOpen,
                onClose: ()=>toggleMobileSheet(false),
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn5,
                    children: HeaderActions.map((action)=>action.show && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            onClick: ()=>{
                                toggleMobileSheet(false);
                                action.onPress();
                            },
                            className: _cn6,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                    className: _cn4,
                                    children: action.icon
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body2",
                                    children: action.title
                                })
                            ]
                        }, action.title))
                })
            })
        ]
    });
}
function DesktopTokenActions({ HeaderActions, twitterShareName }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: TokenDetailsHeader_cn2,
        children: [
            HeaderActions.map((action)=>action.show && /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                    text: action.title,
                    placement: "top",
                    size: Tooltip/* TooltipSize */.Oz.Max,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        onPress: action.onPress,
                        ...shared/* ActionButtonStyle */.TX,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn7,
                            children: action.icon
                        })
                    })
                }, action.title)),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ShareButton/* default */.Z, {
                name: twitterShareName,
                utmSource: "share-tdp"
            })
        ]
    });
}
__webpack_require__(998761);

// EXTERNAL MODULE: ./src/hooks/Tokens.ts
var Tokens = __webpack_require__(846608);
// EXTERNAL MODULE: ./src/hooks/useScroll.ts
var useScroll = __webpack_require__(198332);
// EXTERNAL MODULE: ./src/pages/Swap/index.tsx + 87 modules
var Swap = __webpack_require__(872822);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/chevron-right.js
var chevron_right = __webpack_require__(233900);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useIsTouchDevice.mjs
var useIsTouchDevice = __webpack_require__(66113);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/addresses.ts
var constants_addresses = __webpack_require__(58981);
// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UrlContext.tsx
var UrlContext = __webpack_require__(211336);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/TokenWarningCard.tsx
var TokenWarningCard = __webpack_require__(894853);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/TokenWarningModal.tsx
var TokenWarningModal = __webpack_require__(228906);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/useCurrencyInfo.ts
var useCurrencyInfo = __webpack_require__(195383);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/getInitialLogoUrl.ts
var getInitialLogoUrl = __webpack_require__(315935);
// EXTERNAL MODULE: ./src/utils/addressesAreEquivalent.ts
var addressesAreEquivalent = __webpack_require__(214787);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/shouldStayOnTokenDetailsPage.ts



function getCurrencyURLAddress(currency) {
    if (!currency) {
        return "";
    }
    if (currency.isToken) {
        return currency.address;
    }
    return tokens/* NATIVE_CHAIN_ID */.dt;
}
function shouldStayOnTokenDetailsPage({ tokens, tdpAddress, tdpChainId, isBridgePair }) {
    var _tokens_inputCurrency, _tokens_outputCurrency;
    const inputCurrencyURLAddress = getCurrencyURLAddress(tokens.inputCurrency);
    const outputCurrencyURLAddress = getCurrencyURLAddress(tokens.outputCurrency);
    const inputEquivalent = (0,addressesAreEquivalent/* addressesAreEquivalent */.K)(inputCurrencyURLAddress, tdpAddress) && ((_tokens_inputCurrency = tokens.inputCurrency) === null || _tokens_inputCurrency === void 0 ? void 0 : _tokens_inputCurrency.chainId) === tdpChainId;
    const outputEquivalent = (0,addressesAreEquivalent/* addressesAreEquivalent */.K)(outputCurrencyURLAddress, tdpAddress) && ((_tokens_outputCurrency = tokens.outputCurrency) === null || _tokens_outputCurrency === void 0 ? void 0 : _tokens_outputCurrency.chainId) === tdpChainId;
    return inputEquivalent || outputEquivalent || !!isBridgePair;
}

// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenDetails/index.tsx


const TokenDetails_cn5 = " _display-none";
const TokenDetails_cn4 = " _display-flex";
const TokenDetails_cn3 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1602  ";
const TokenDetails_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360333989 ";
const TokenDetails_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1569 ";



































const DividerLine = (0,styled_components/* default */.ZP)((0,shared.Hr))`
  margin-top: 40px;
  margin-bottom: 40px;
  @media screen and (max-width: ${({ theme })=>theme.breakpoint.md}px) {
    opacity: 0;
    margin-bottom: 0;
  }
`;
function TDPBreadcrumb() {
    const { address, currency, currencyChain } = (0,TDPContext/* useTDPContext */.U)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavContainer */.zG, {
        "aria-label": "breadcrumb-nav",
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                to: `/explore/${currencyChain.toLowerCase()}`,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "common.explore"
                    }),
                    " ",
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_right/* default */.Z, {
                        size: 14
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                to: `/explore/tokens/${currencyChain.toLowerCase()}`,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "common.tokens"
                    }),
                    " ",
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_right/* default */.Z, {
                        size: 14
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(BreadcrumbNav/* CurrentPageBreadcrumb */.f3, {
                address: address,
                currency: currency
            })
        ]
    });
}
function TokenDetails_getCurrencyURLAddress(currency) {
    if (!currency) {
        return "";
    }
    if (currency.isToken) {
        return currency.address;
    }
    return tokens/* NATIVE_CHAIN_ID */.dt;
}
function useSwapInitialInputCurrency() {
    const { currency } = (0,TDPContext/* useTDPContext */.U)();
    const { useParsedQueryString } = (0,UrlContext.useUrlContext)();
    const parsedQs = useParsedQueryString();
    const inputTokenAddress = (0,react.useMemo)(()=>{
        return typeof parsedQs.inputCurrency === "string" ? parsedQs.inputCurrency : currency.isNative ? void 0 : (0,constants_addresses.getNativeAddress)(currency.chainId);
    }, [
        currency.chainId,
        currency.isNative,
        parsedQs.inputCurrency
    ]);
    return (0,Tokens/* useCurrency */.U8)(inputTokenAddress, currency.chainId);
}
function TDPSwapComponent() {
    const { address, currency, currencyChainId, tokenColor } = (0,TDPContext/* useTDPContext */.U)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const currencyInfo = (0,useCurrencyInfo.useCurrencyInfo)((0,currencyId.currencyId)(currency));
    const handleCurrencyChange = (0,react.useCallback)((tokens, isBridgePair)=>{
        if (shouldStayOnTokenDetailsPage({
            tokens,
            tdpAddress: address,
            tdpChainId: currencyChainId,
            isBridgePair
        })) {
            return;
        }
        const inputCurrencyURLAddress = TokenDetails_getCurrencyURLAddress(tokens.inputCurrency);
        const newDefaultToken = tokens.outputCurrency ?? tokens.inputCurrency;
        if (!newDefaultToken) {
            return;
        }
        const preloadedLogoSrc = (0,getInitialLogoUrl/* getInitialLogoUrl */.t)(newDefaultToken.wrapped.address, newDefaultToken.chainId);
        const url = (0,util/* getTokenDetailsURL */.dG)({
            // The function falls back to "NATIVE" if the address is null
            address: newDefaultToken.isNative ? null : newDefaultToken.address,
            chain: (0,utils.toGraphQLChain)((0,types.isUniverseChainId)(newDefaultToken.chainId) ? newDefaultToken.chainId : currencyChainId),
            inputAddress: // If only one token was selected before we navigate, then it was the default token and it's being replaced.
            // On the new page, the *new* default token becomes the output, and we don't have another option to set as the input token.
            tokens.inputCurrency && tokens.inputCurrency !== newDefaultToken ? inputCurrencyURLAddress : null
        });
        navigate(url, {
            state: {
                preloadedLogoSrc
            }
        });
    }, [
        address,
        currencyChainId,
        navigate
    ]);
    const initialInputCurrency = useSwapInitialInputCurrency();
    const isSell = (0,currencyId.areCurrenciesEqual)(initialInputCurrency, currency);
    const [showWarningModal, setShowWarningModal] = (0,react.useState)(false);
    const closeWarningModal = (0,react.useCallback)(()=>setShowWarningModal(false), []);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: TokenDetails_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Swap/* Swap */.H, {
                syncTabToUrl: false,
                chainId: currency.chainId,
                initialInputCurrency: initialInputCurrency,
                initialOutputCurrency: isSell ? void 0 : currency,
                onCurrencyChange: handleCurrencyChange,
                tokenColor: tokenColor
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenWarningCard.TokenWarningCard, {
                currencyInfo: currencyInfo,
                onPress: ()=>setShowWarningModal(true)
            }),
            currencyInfo && // Intentionally duplicative with the TokenWarningModal in the swap component; this one only displays when user clicks "i" Info button on the TokenWarningCard
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenWarningModal["default"], {
                currencyInfo0: currencyInfo,
                isInfoOnlyWarning: true,
                isVisible: showWarningModal,
                closeModalOnly: closeWarningModal,
                onAcknowledge: closeWarningModal
            })
        ]
    });
}
function TDPAnalytics({ children }) {
    const { address, currency } = (0,TDPContext/* useTDPContext */.U)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageName.TOKEN_DETAILS_PAGE,
        properties: {
            tokenAddress: address,
            tokenSymbol: currency.symbol,
            tokenName: currency.name,
            chainId: currency.chainId
        },
        children: children
    });
}
function TokenDetails() {
    var _tokenQuery_data, _multiChainMap_currencyChain;
    const { address, currency, tokenQuery, currencyChain, multiChainMap } = (0,TDPContext/* useTDPContext */.U)();
    const tokenQueryData = (_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : _tokenQuery_data.token;
    const pageChainBalance = (_multiChainMap_currencyChain = multiChainMap[currencyChain]) === null || _multiChainMap_currencyChain === void 0 ? void 0 : _multiChainMap_currencyChain.balance;
    const media = (0,useMedia/* useMedia */.GS)();
    const showRightPanel = !media.xl;
    const { direction: scrollDirection } = (0,useScroll/* useScroll */.v)();
    const isTouchDevice = (0,useIsTouchDevice/* useIsTouchDevice */.Y)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TDPAnalytics, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Skeleton/* TokenDetailsLayout */.Gy, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Skeleton/* LeftPanel */.WQ, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TDPBreadcrumb, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenDetailsHeader, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(ChartSection/* default */.ZP, {}),
                        !showRightPanel && !!pageChainBalance && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: TokenDetails_cn2,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PageChainBalanceSummary, {
                                pageChainBalance: pageChainBalance,
                                alignLeft: true
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(StatsSection/* default */.ZP, {
                            chainId: currency.chainId,
                            address: address,
                            tokenQueryData: tokenQueryData
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(DividerLine, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(ActivitySection, {})
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Skeleton/* RightPanel */.QN, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: (0,esm/* concatClassName */.Ej)("" + (TokenDetails_cn3 + (showRightPanel ? TokenDetails_cn4 : TokenDetails_cn5))),
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(TDPSwapComponent, {}),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(BalanceSummary, {})
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenDescription, {})
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(MobileBottomBar/* MobileBottomBar */.t, {
                    hide: isTouchDevice && scrollDirection === useScroll/* ScrollDirection */.I.DOWN,
                    testID: testIDs.TestID.TokenDetailsMobileBottomBar,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TDPActionTabs, {})
                })
            ]
        })
    });
}

__webpack_require__(883984);

// EXTERNAL MODULE: ./src/graphql/data/apollo/AdaptiveTokenBalancesProvider.tsx
var AdaptiveTokenBalancesProvider = __webpack_require__(312521);
// EXTERNAL MODULE: ./src/graphql/data/types.ts
var data_types = __webpack_require__(427825);
// EXTERNAL MODULE: ./src/hooks/useColor.ts
var useColor = __webpack_require__(703470);
// EXTERNAL MODULE: ./src/pages/Explore/constants.ts
var constants = __webpack_require__(395817);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/nativeAddress.ts
var nativeAddress = __webpack_require__(705385);
;// CONCATENATED MODULE: ./src/pages/TokenDetails/utils.ts





function isNativeTokenUrlParam(tokenAddress) {
    if (tokenAddress === tokens/* NATIVE_CHAIN_ID */.dt) {
        return true;
    }
    return tokenAddress.toLowerCase() === nativeAddress/* DEFAULT_NATIVE_ADDRESS */.y.toLowerCase();
}
function getTokenPageTitle(t, currency, chainId) {
    var _currency, _currency1;
    const tokenName = (_currency = currency) === null || _currency === void 0 ? void 0 : _currency.name;
    const tokenSymbol = (_currency1 = currency) === null || _currency1 === void 0 ? void 0 : _currency1.symbol;
    const baseTitle = t("common.buyAndSell");
    if (!tokenName && !tokenSymbol) {
        return baseTitle;
    }
    const chainSuffix = chainId && chainId !== types.UniverseChainId.Mainnet ? ` on ${(0,utils.getChainLabel)(chainId)}` : "";
    if (!tokenName && tokenSymbol) {
        return `${tokenSymbol}${chainSuffix}: ${baseTitle}`;
    }
    if (tokenName && !tokenSymbol) {
        return `${tokenName}${chainSuffix}: ${baseTitle}`;
    }
    return `${tokenName} (${tokenSymbol})${chainSuffix}: ${baseTitle}`;
}
const getTokenPageDescription = (currency, chainId)=>{
    var _currency, _currency1, _currency2, _currency3, _currency4, _currency5;
    const tokenPageName = ((_currency = currency) === null || _currency === void 0 ? void 0 : _currency.name) && ((_currency1 = currency) === null || _currency1 === void 0 ? void 0 : _currency1.symbol) ? `${(_currency2 = currency) === null || _currency2 === void 0 ? void 0 : _currency2.name} (${(_currency3 = currency) === null || _currency3 === void 0 ? void 0 : _currency3.symbol})` : ((_currency4 = currency) === null || _currency4 === void 0 ? void 0 : _currency4.name) ?? ((_currency5 = currency) === null || _currency5 === void 0 ? void 0 : _currency5.symbol) ?? "tokens";
    const chainSuffix = chainId && chainId !== types.UniverseChainId.Mainnet ? ` on ${(0,utils.getChainLabel)(chainId)}` : "";
    return `Buy, sell, and swap ${tokenPageName}${chainSuffix}. Real-time prices, charts, transaction data, and more.`;
};

// EXTERNAL MODULE: ./src/pages/metatags.ts
var pages_metatags = __webpack_require__(370957);
// EXTERNAL MODULE: ../../node_modules/react-helmet-async/lib/index.js
var react_helmet_async_lib = __webpack_require__(2011);
;// CONCATENATED MODULE: ./src/shared-cloud/metatags.ts

function trimmedNonEmpty(value) {
    if (value === void 0) {
        return void 0;
    }
    const s = String(value).trim();
    return s.length > 0 ? s : void 0;
}
function resolveMetaDescriptionContent(data) {
    return trimmedNonEmpty(data.description) ?? trimmedNonEmpty(data.name);
}
function formatTokenMetatagTitleName(symbol, name) {
    if (symbol) {
        return "Get " + symbol + " on Uniswap";
    }
    if (name) {
        return "Get " + name + " on Uniswap";
    }
    return "View Token on Uniswap";
}

// EXTERNAL MODULE: ../../packages/uniswap/src/constants/tokens.ts
var constants_tokens = __webpack_require__(167759);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
// EXTERNAL MODULE: ./src/utils/nativeTokens.ts
var nativeTokens = __webpack_require__(731554);
;// CONCATENATED MODULE: ./src/pages/TokenDetails/index.tsx





























function useOnChainToken(address, chainId, skip) {
    var _token;
    const token = (0,Tokens/* useCurrency */.U8)(!skip ? address : void 0, chainId);
    if (skip || !address || token && ((_token = token) === null || _token === void 0 ? void 0 : _token.symbol) === tokens/* UNKNOWN_TOKEN_SYMBOL */.eu) {
        return void 0;
    } else {
        return token;
    }
}
function useTDPCurrency(tokenQuery, tokenAddress, currencyChainId, isNative) {
    var _tokenQuery_data;
    const { chainId } = (0,useAccount/* useAccount */.m)();
    const appChainId = chainId ?? types.UniverseChainId.Mainnet;
    const queryCurrency = (0,react.useMemo)(()=>{
        var _tokenQuery_data;
        if (isNative) {
            return (0,constants_tokens.nativeOnChain)(currencyChainId);
        }
        if ((_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : _tokenQuery_data.token) {
            var _gqlTokenToCurrencyInfo;
            return (_gqlTokenToCurrencyInfo = (0,data_types/* gqlTokenToCurrencyInfo */.l)(tokenQuery.data.token)) === null || _gqlTokenToCurrencyInfo === void 0 ? void 0 : _gqlTokenToCurrencyInfo.currency;
        }
        return void 0;
    }, [
        isNative,
        currencyChainId,
        (_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : _tokenQuery_data.token
    ]);
    const skipOnChainFetch = Boolean(queryCurrency) || currencyChainId !== appChainId;
    const onChainToken = useOnChainToken(tokenAddress, currencyChainId, skipOnChainFetch);
    const currency = queryCurrency ?? onChainToken;
    const currencyWasFetchedOnChain = !queryCurrency;
    return {
        currency,
        currencyWasFetchedOnChain
    };
}
function useMultiChainMap(tokenQuery) {
    var _balanceQuery, _tokenQuery_data_token_project, _tokenQuery_data_token, _tokenQuery_data;
    const { data: balanceQuery } = (0,AdaptiveTokenBalancesProvider/* useTokenBalancesQuery */.vv)();
    return (0,react.useMemo)(()=>{
        var _balanceQuery_portfolios_, _balanceQuery_portfolios, _balanceQuery, _tokenQuery_data_token_project, _tokenQuery_data_token, _tokenQuery_data;
        const tokenBalances = (_balanceQuery = balanceQuery) === null || _balanceQuery === void 0 ? void 0 : (_balanceQuery_portfolios = _balanceQuery.portfolios) === null || _balanceQuery_portfolios === void 0 ? void 0 : (_balanceQuery_portfolios_ = _balanceQuery_portfolios[0]) === null || _balanceQuery_portfolios_ === void 0 ? void 0 : _balanceQuery_portfolios_.tokenBalances;
        const tokensAcrossChains = (_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : (_tokenQuery_data_token = _tokenQuery_data.token) === null || _tokenQuery_data_token === void 0 ? void 0 : (_tokenQuery_data_token_project = _tokenQuery_data_token.project) === null || _tokenQuery_data_token_project === void 0 ? void 0 : _tokenQuery_data_token_project.tokens;
        if (!tokensAcrossChains) {
            return {};
        }
        return tokensAcrossChains.reduce((map, current)=>{
            if (current) {
                var _tokenBalances;
                if (!map[current.chain]) {
                    map[current.chain] = {};
                }
                const update = map[current.chain] ?? {};
                update.address = current.address;
                update.balance = (_tokenBalances = tokenBalances) === null || _tokenBalances === void 0 ? void 0 : _tokenBalances.find((tokenBalance)=>{
                    var _tokenBalance_token, _tokenBalance;
                    return ((_tokenBalance = tokenBalance) === null || _tokenBalance === void 0 ? void 0 : (_tokenBalance_token = _tokenBalance.token) === null || _tokenBalance_token === void 0 ? void 0 : _tokenBalance_token.id) === current.id;
                });
                map[current.chain] = update;
            }
            return map;
        }, {});
    }, [
        (_balanceQuery = balanceQuery) === null || _balanceQuery === void 0 ? void 0 : _balanceQuery.portfolios,
        (_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : (_tokenQuery_data_token = _tokenQuery_data.token) === null || _tokenQuery_data_token === void 0 ? void 0 : (_tokenQuery_data_token_project = _tokenQuery_data_token.project) === null || _tokenQuery_data_token_project === void 0 ? void 0 : _tokenQuery_data_token_project.tokens
    ]);
}
function useCreateTDPContext() {
    var _tokenQuery_data_token_project_logo, _tokenQuery_data_token_project, _tokenQuery_data_token, _tokenQuery_data, _tokenQuery_data_token1, _tokenQuery_data1, _tokenQuery_data_token_project1, _tokenQuery_data_token2, _tokenQuery_data2;
    const { tokenAddress } = (0,dist/* useParams */.UO)();
    if (!tokenAddress) {
        throw new Error("Invalid token details route: token address URL param is undefined");
    }
    const currencyChainInfo = (0,chainInfo.getChainInfo)((0,chainParams/* useChainIdFromUrlParam */._4)() ?? types.UniverseChainId.Mainnet);
    const isNative = isNativeTokenUrlParam(tokenAddress);
    const tokenDBAddress = isNative ? (0,nativeTokens/* getNativeTokenDBAddress */.P)(currencyChainInfo.backendChain.chain) : tokenAddress;
    const tokenQuery = (0,types_and_hooks.useTokenWebQuery)({
        variables: {
            address: tokenDBAddress,
            chain: currencyChainInfo.backendChain.chain
        },
        errorPolicy: "all"
    });
    const chartState = (0,ChartSection/* useCreateTDPChartState */.Gn)(tokenDBAddress, currencyChainInfo.backendChain.chain);
    const multiChainMap = useMultiChainMap(tokenQuery);
    const { currency, currencyWasFetchedOnChain } = useTDPCurrency(tokenQuery, tokenAddress, currencyChainInfo.id, isNative);
    const colors = (0,useSporeColors.useSporeColors)();
    const { preloadedLogoSrc } = (0,dist/* useLocation */.TH)().state ?? {};
    const extractedColorSrc = ((_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : (_tokenQuery_data_token = _tokenQuery_data.token) === null || _tokenQuery_data_token === void 0 ? void 0 : (_tokenQuery_data_token_project = _tokenQuery_data_token.project) === null || _tokenQuery_data_token_project === void 0 ? void 0 : (_tokenQuery_data_token_project_logo = _tokenQuery_data_token_project.logo) === null || _tokenQuery_data_token_project_logo === void 0 ? void 0 : _tokenQuery_data_token_project_logo.url) ?? preloadedLogoSrc;
    const tokenColor = (0,useColor/* useSrcColor */.HX)(extractedColorSrc, ((_tokenQuery_data1 = tokenQuery.data) === null || _tokenQuery_data1 === void 0 ? void 0 : (_tokenQuery_data_token1 = _tokenQuery_data1.token) === null || _tokenQuery_data_token1 === void 0 ? void 0 : _tokenQuery_data_token1.name) ?? ((_tokenQuery_data2 = tokenQuery.data) === null || _tokenQuery_data2 === void 0 ? void 0 : (_tokenQuery_data_token2 = _tokenQuery_data2.token) === null || _tokenQuery_data_token2 === void 0 ? void 0 : (_tokenQuery_data_token_project1 = _tokenQuery_data_token2.project) === null || _tokenQuery_data_token_project1 === void 0 ? void 0 : _tokenQuery_data_token_project1.name), colors.surface2.val).tokenColor ?? void 0;
    return (0,react.useMemo)(()=>{
        var _currency, _currency1;
        const contextValue = {
            currency,
            currencyChain: currencyChainInfo.backendChain.chain,
            currencyChainId: currencyChainInfo.id,
            // `currency.address` is checksummed, whereas the `tokenAddress` url param may not be
            address: (((_currency = currency) === null || _currency === void 0 ? void 0 : _currency.isNative) ? tokens/* NATIVE_CHAIN_ID */.dt : (_currency1 = currency) === null || _currency1 === void 0 ? void 0 : _currency1.address) ?? tokenAddress,
            currencyWasFetchedOnChain,
            tokenQuery,
            chartState,
            multiChainMap,
            tokenColor
        };
        return currency ? contextValue : contextValue;
    }, [
        currency,
        currencyChainInfo.backendChain.chain,
        currencyChainInfo.id,
        tokenAddress,
        currencyWasFetchedOnChain,
        tokenQuery,
        chartState,
        multiChainMap,
        tokenColor
    ]);
}
function TokenDetailsPage() {
    var _tokenQuery_data, _tokenQueryData, _tokenQueryData1;
    const { t } = (0,es.useTranslation)();
    const { tokenAddress: tokenAddressFromRoute } = (0,dist/* useParams */.UO)();
    const isNativeFromUrl = typeof tokenAddressFromRoute === "string" && isNativeTokenUrlParam(tokenAddressFromRoute);
    const contextValue = useCreateTDPContext();
    const { address, currency, currencyChain, currencyChainId, tokenQuery } = contextValue;
    const navigate = (0,dist/* useNavigate */.s0)();
    const tokenQueryData = (_tokenQuery_data = tokenQuery.data) === null || _tokenQuery_data === void 0 ? void 0 : _tokenQuery_data.token;
    const metatagProperties = (0,react.useMemo)(()=>{
        var _tokenQueryData, _tokenQueryData1, _currency;
        return {
            title: formatTokenMetatagTitleName((_tokenQueryData = tokenQueryData) === null || _tokenQueryData === void 0 ? void 0 : _tokenQueryData.symbol, (_tokenQueryData1 = tokenQueryData) === null || _tokenQueryData1 === void 0 ? void 0 : _tokenQueryData1.name),
            image: window.location.origin + "/api/image/tokens/" + currencyChain.toLowerCase() + "/" + (((_currency = currency) === null || _currency === void 0 ? void 0 : _currency.isNative) ? (0,nativeTokens/* getNativeTokenDBAddress */.P)(currencyChain) : address),
            url: window.location.href,
            description: getTokenPageDescription(currency, currencyChainId)
        };
    }, [
        address,
        currency,
        currencyChain,
        currencyChainId,
        (_tokenQueryData = tokenQueryData) === null || _tokenQueryData === void 0 ? void 0 : _tokenQueryData.name,
        (_tokenQueryData1 = tokenQueryData) === null || _tokenQueryData1 === void 0 ? void 0 : _tokenQueryData1.symbol
    ]);
    const metatags = (0,pages_metatags/* useDynamicMetatags */.X)(metatagProperties);
    (0,react.useEffect)(()=>{
        if (!isNativeFromUrl && tokenAddressFromRoute && !(0,addresses.isAddress)(tokenAddressFromRoute)) {
            return;
        }
        if (!tokenQuery.loading && !currency) {
            navigate(`/explore?type=${constants/* ExploreTab */.g.Tokens}&result=${events.ModalName.NotFound}`, {
                replace: true
            });
        }
    }, [
        currency,
        tokenQuery.loading,
        navigate,
        isNativeFromUrl,
        tokenAddressFromRoute
    ]);
    if (!isNativeFromUrl && tokenAddressFromRoute && !(0,addresses.isAddress)(tokenAddressFromRoute)) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(dist/* Navigate */.Fg, {
            to: `/explore?type=${constants/* ExploreTab */.g.Tokens}&result=${events.ModalName.NotFound}`,
            replace: true
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(react_helmet_async_lib.Helmet, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("title", {
                        children: getTokenPageTitle(t, currency, currencyChainId)
                    }),
                    metatags.map((tag, index)=>/*#__PURE__*/ (0,jsx_runtime.jsx)("meta", {
                            ...tag
                        }, index))
                ]
            }),
            (()=>{
                if (!currency) {
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Skeleton/* TokenDetailsPageSkeleton */.lJ, {});
                }
                if (tokenQuery.loading && !isNativeFromUrl) {
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Skeleton/* TokenDetailsPageSkeleton */.lJ, {});
                }
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(TDPContext/* TDPProvider */.A, {
                    contextValue: contextValue,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenDetails, {})
                });
            })()
        ]
    });
}


/***/ })

}]);