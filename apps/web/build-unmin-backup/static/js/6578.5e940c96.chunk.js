(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[6578],{

/***/ 990685:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});__webpack_unused_export__=ExperimentRow;exports.fP=LayerRow;var _slicedToArray2=_interopRequireDefault(__webpack_require__(856631));var _defineProperty2=_interopRequireDefault(__webpack_require__(658328));var _react=__webpack_require__(566112);var _src=__webpack_require__(322373);var _experiments=__webpack_require__(609858);var _hooks=__webpack_require__(807182);var _statsig=__webpack_require__(604896);var _jsxRuntime=__webpack_require__(384250);function LayerRow(_ref){var layerName=_ref.value,_ref$layerDefault=_ref.layerDefault,layerDefault=_ref$layerDefault===void 0?false:_ref$layerDefault;var exposureOpts=(0,_react.useMemo)(function(){return(0,_hooks.mergeGateExposureOptions)(undefined);},[]);var _useLayer=(0,_statsig.useLayer)(layerName,exposureOpts),getLayerValue=_useLayer.get;var value=Object.values(_experiments.LayerProperties[layerName]).reduce(function(acc,key){var _getLayerValue;return Object.assign({},acc,(0,_defineProperty2.default)({},key,(_getLayerValue=getLayerValue(key))!=null?_getLayerValue:layerDefault));},{});var overrideValue=(0,_react.useCallback)(function(newPairs){(0,_statsig.getOverrideAdapter)().overrideLayer(layerName,Object.assign({},value,newPairs));},[layerName,value]);return(0,_jsxRuntime.jsx)(Row,{target:layerName,values:value,overrideValue:overrideValue});}function ExperimentRow(_ref2){var experimentName=_ref2.value;var exposureOpts=(0,_react.useMemo)(function(){return(0,_hooks.mergeGateExposureOptions)(undefined);},[]);var _useExperiment=(0,_statsig.useExperiment)(experimentName,exposureOpts),value=_useExperiment.value;var overrideValue=(0,_react.useCallback)(function(newPairs){(0,_statsig.getOverrideAdapter)().overrideExperiment(experimentName,newPairs);},[experimentName]);return(0,_jsxRuntime.jsx)(Row,{target:experimentName,values:value,overrideValue:overrideValue});}function Row(_ref3){var target=_ref3.target,values=_ref3.values,overrideValue=_ref3.overrideValue;var handleBooleanChange=(0,_react.useCallback)(function(key){return function(newValue){overrideValue((0,_defineProperty2.default)({},key,newValue));};},[overrideValue]);var handleNumberChange=(0,_react.useCallback)(function(key){return function(newValue){overrideValue((0,_defineProperty2.default)({},key,Number(newValue)));};},[overrideValue]);var handleStringChange=(0,_react.useCallback)(function(key){return function(newValue){overrideValue((0,_defineProperty2.default)({},key,newValue));};},[overrideValue]);var paramRows=Object.entries(values).map(function(_ref4){var _ref5=(0,_slicedToArray2.default)(_ref4,2),key=_ref5[0],val=_ref5[1];var valueElement;if(typeof val==='boolean'){valueElement=(0,_jsxRuntime.jsx)(_src.Switch,{checked:val,variant:"branded",onCheckedChange:handleBooleanChange(key)},key);}else if(typeof val==='number'){valueElement=(0,_jsxRuntime.jsx)(_src.Input,{value:val.toString(),onChangeText:handleNumberChange(key)});}else if(typeof val==='string'){valueElement=(0,_jsxRuntime.jsx)(_src.Input,{value:val,onChangeText:handleStringChange(key)});}return valueElement&&(0,_jsxRuntime.jsxs)(_src.Flex,{row:true,alignItems:"center",gap:"$spacing16",justifyContent:"space-between",children:[(0,_jsxRuntime.jsx)(_src.Text,{variant:"body1",children:key}),valueElement]},key);});return(0,_jsxRuntime.jsxs)(_src.Flex,{children:[(0,_jsxRuntime.jsx)(_src.Text,{variant:"body1",children:target}),(0,_jsxRuntime.jsx)(_src.Flex,{children:(0,_jsxRuntime.jsx)(_src.Flex,{gap:"$spacing8",pl:"$spacing8",children:paramRows})})]});}

/***/ }),

/***/ 12590:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 106578:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ FeatureFlagModal)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(101033);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(893636);
/* harmony import */ var pages_ExtensionPasskeyAuthPopUp_useExternallyConnectableExtensionId__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(249731);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(725563);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(481970);
/* harmony import */ var uniswap_src_components_gating_Rows__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(990685);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(721910);
/* harmony import */ var uniswap_src_features_gating_experiments__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(609858);
/* harmony import */ var uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(744437);
/* harmony import */ var uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(807182);
/* harmony import */ var uniswap_src_features_gating_sdk_statsig__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(604896);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__);
/* harmony import */ var utilities_src_environment_env__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(194490);
/* harmony import */ var utilities_src_environment_extensionId__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(679091);


const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _ml-t-space-pad95589114 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _maxHeight-600px _pb-t-space-gap56 _overflowX-scroll _overflowY-scroll ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _flexGrow-1 _alignItems-center _justifyContent-space-betwe3241 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-gap1598 _pb-t-space-gap1598 _pr-t-space-gap1573 _pl-t-space-gap1573 _gap-t-space-gap56 ";















const CenteredRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    py: "$gap8",
    maxWidth: "100%",
    gap: "$gap4"
});
const FlagInfo = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    pl: "$padding8",
    flexShrink: 1
});
function FeatureFlagGroup({ name, children }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(CenteredRow, {
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                    variant: "body1",
                    children: name
                })
            }, name),
            children
        ]
    });
}
const FlagVariantSelection = lib_styled_components__WEBPACK_IMPORTED_MODULE_5__/* ["default"] */ .ZP.select.attrs(({ title })=>({
        title: title ?? "Feature flag variant selection"
    }))`
  border-radius: 12px;
  padding: 8px;
  background: ${({ theme })=>theme.surface3};
  font-weight: 535;
  font-size: 16px;
  border: none;
  color: ${({ theme })=>theme.neutral1};
  cursor: pointer;
  :hover {
    background: ${({ theme })=>theme.surface3};
  }
`;
function Variant({ option }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("option", {
        value: option,
        children: option
    });
}
function FeatureFlagOption({ flag, label }) {
    const enabled = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_6__.useFeatureFlagWithExposureLoggingDisabled)(flag);
    const name = (0,uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.getFeatureFlagName)(flag);
    const onFlagVariantChange = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((e)=>{
        (0,uniswap_src_features_gating_sdk_statsig__WEBPACK_IMPORTED_MODULE_8__.getOverrideAdapter)().overrideGate(name, e.target.value === "Enabled");
    }, [
        name
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(CenteredRow, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FlagInfo, {
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: "body2",
                        children: name
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: "body4",
                        color: "$neutral2",
                        children: label
                    })
                ]
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("label", {
                htmlFor: `ff-${name}`,
                className: "sr-only",
                children: label
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FlagVariantSelection, {
                id: `ff-${name}`,
                "aria-label": label,
                title: label,
                onChange: onFlagVariantChange,
                value: enabled ? "Enabled" : "Disabled",
                children: [
                    "Enabled",
                    "Disabled"
                ].map((variant)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Variant, {
                        option: variant
                    }, variant))
            })
        ]
    }, flag);
}
function DynamicConfigDropdown({ config, configKey, label, options, selected, parser, allowMultiple = true }) {
    const handleSelectChange = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((e)=>{
        const selectedValues = Array.from(e.target.selectedOptions, (opt)=>parser(opt.value));
        (0,uniswap_src_features_gating_sdk_statsig__WEBPACK_IMPORTED_MODULE_8__.getOverrideAdapter)().overrideDynamicConfig(config, {
            [configKey]: allowMultiple ? selectedValues : selectedValues[0]
        });
    }, [
        allowMultiple,
        config,
        configKey,
        parser
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(CenteredRow, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FlagInfo, {
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: "body2",
                        children: String(config)
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: "body4",
                        color: "$neutral2",
                        children: label
                    })
                ]
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("label", {
                htmlFor: `dc-${config}-${String(configKey)}`,
                className: "sr-only",
                children: label
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("select", {
                id: `dc-${config}-${String(configKey)}`,
                multiple: allowMultiple,
                onChange: handleSelectChange,
                "aria-label": label,
                title: label,
                defaultValue: allowMultiple ? selected : selected[0] !== void 0 && selected[0] !== null ? String(selected[0]) : "",
                children: Array.isArray(options) ? options.map((opt)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("option", {
                        value: String(opt),
                        children: opt
                    }, opt)) : Object.entries(options).map(([key, value])=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("option", {
                        value: String(value),
                        children: key
                    }, key))
            })
        ]
    }, String(config));
}
function FeatureFlagModal() {
    const { isOpen, closeModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_9__/* .useModalState */ .X)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__.ModalName.FeatureFlags);
    const removeAllOverrides = ()=>{
        (0,uniswap_src_features_gating_sdk_statsig__WEBPACK_IMPORTED_MODULE_8__.getOverrideAdapter)().removeAllOverrides();
    };
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_11__.Modal, {
        name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__.ModalName.FeatureFlags,
        isModalOpen: isOpen,
        onClose: closeModal,
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(CenteredRow, {
                    borderBottomColor: "$surface3",
                    borderBottomWidth: 1,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn2,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                                    variant: "subheading2",
                                    children: "Feature Flag Settings"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_12__/* .Button */ .z, {
                                    onPress: removeAllOverrides,
                                    variant: "branded",
                                    size: "small",
                                    fill: false,
                                    children: "Clear Overrides"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_13__/* .ModalCloseIcon */ .Su, {
                            onClose: closeModal
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn3,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagGroup, {
                            name: "Swap Refactor",
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.ServiceBasedSwapTransactionInfo,
                                label: "Enable service-based swap transaction info"
                            })
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "Swap Features",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.BatchedSwaps,
                                    label: "Enable Batched Swaps"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.IndicativeSwapQuotes,
                                    label: "Enable FASTEST quote preview (/v1/quote)"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.UniquoteEnabled,
                                    label: "Enable Uniquote"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.ViemProviderEnabled,
                                    label: "Enable Viem Provider"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.InstantTokenBalanceUpdate,
                                    label: "Instant token balance update"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.LimitsFees,
                                    label: "Enable Limits fees"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.EnablePermitMismatchUX,
                                    label: "Enable Permit2 mismatch detection"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.ForcePermitTransactions,
                                    label: "Force Permit2 transaction instead of signatures, always"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.SwapSettingsV4HooksToggle,
                                    label: "Swap Settings V4 Hooks Toggle"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.ForceDisableWalletGetCapabilities,
                                    label: "Force disable wallet get capabilities result"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "UniswapX",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.UniswapX,
                                    label: "Enable UniswapX"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.UniswapXPriorityOrdersBase,
                                    label: "UniswapX Priority Orders (on Base)"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.UniswapXPriorityOrdersUnichain,
                                    label: "UniswapX Priority Orders (on Unichain)"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.ArbitrumDutchV3,
                                    label: "Enable Dutch V3 on Arbitrum"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "LP",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.LpIncentives,
                                    label: "Enable LP Incentives"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.PositionPageV2,
                                    label: "Enable Position Page V2"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "Embedded Wallet",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.EmbeddedWallet,
                                    label: "Add internal embedded wallet functionality"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(DynamicConfigDropdown, {
                                    selected: [
                                        (0,pages_ExtensionPasskeyAuthPopUp_useExternallyConnectableExtensionId__WEBPACK_IMPORTED_MODULE_14__/* .useExternallyConnectableExtensionId */ .M)()
                                    ],
                                    options: utilities_src_environment_extensionId__WEBPACK_IMPORTED_MODULE_15__/* .TRUSTED_CHROME_EXTENSION_IDS */ .J,
                                    parser: (id)=>id,
                                    config: uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_16__.DynamicConfigs.ExternallyConnectableExtension,
                                    configKey: uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_16__.ExternallyConnectableExtensionConfigKey.ExtensionId,
                                    label: "Which Extension the web app will communicate with",
                                    allowMultiple: false
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "Search",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.SearchRevamp,
                                    label: "Enable search revamp"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.PoolSearch,
                                    label: "Enable pool search (turn on search_revamp as well to see)"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "New Chains",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.Monad,
                                    label: "Enable Monad"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.Soneium,
                                    label: "Enable Soneium"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.MonadDown,
                                    label: "Enable Monad Down Banner"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagGroup, {
                            name: "Network Requests",
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(DynamicConfigDropdown, {
                                selected: [
                                    30
                                ],
                                options: [
                                    1,
                                    10,
                                    20,
                                    30
                                ],
                                parser: Number.parseInt,
                                config: uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_16__.DynamicConfigs.NetworkRequests,
                                configKey: uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_16__.NetworkRequestsConfigKey.BalanceMaxRefetchAttempts,
                                label: "Max refetch attempts"
                            })
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FeatureFlagGroup, {
                            name: "Debug",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.TraceJsonRpc,
                                    label: "Enables JSON-RPC tracing"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.AATestWeb,
                                    label: "A/A Test for Web"
                                }),
                                (0,utilities_src_environment_env__WEBPACK_IMPORTED_MODULE_17__.isPlaywrightEnv)() && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagOption, {
                                    flag: uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_7__.FeatureFlags.DummyFlagTest,
                                    label: "Dummy Flag Test"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagGroup, {
                            name: "Misc"
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagGroup, {
                            name: "Experiments",
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                                className: _cn4
                            })
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FeatureFlagGroup, {
                            name: "Layers",
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                                className: _cn4,
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_gating_Rows__WEBPACK_IMPORTED_MODULE_18__/* .LayerRow */ .fP, {
                                    value: uniswap_src_features_gating_experiments__WEBPACK_IMPORTED_MODULE_19__.Layers.SwapPage
                                })
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_12__/* .Button */ .z, {
                    onPress: window.location.reload,
                    variant: "default",
                    emphasis: "secondary",
                    size: "small",
                    fill: false,
                    children: "Reload"
                })
            ]
        })
    });
}
__webpack_require__(12590);


/***/ }),

/***/ 249731:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   M: () => (/* binding */ useExternallyConnectableExtensionId)
/* harmony export */ });
/* harmony import */ var uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(721910);
/* harmony import */ var uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(807182);
/* harmony import */ var utilities_src_environment_env__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(194490);
/* harmony import */ var utilities_src_environment_extensionId__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(679091);
/* harmony import */ var utilities_src_environment_statsigGatingEnv__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(565065);






function getDefaultExternallyConnectableExtensionId() {
    if ((0,utilities_src_environment_env__WEBPACK_IMPORTED_MODULE_0__.isDevEnv)() || (0,utilities_src_environment_statsigGatingEnv__WEBPACK_IMPORTED_MODULE_1__.isReactAppGatingUseLocalEnabled)()) {
        return utilities_src_environment_extensionId__WEBPACK_IMPORTED_MODULE_2__/* .TRUSTED_CHROME_EXTENSION_IDS */ .J.local;
    }
    return utilities_src_environment_extensionId__WEBPACK_IMPORTED_MODULE_2__/* .TRUSTED_CHROME_EXTENSION_IDS */ .J.prod;
}
function useExternallyConnectableExtensionId() {
    const extensionId = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_3__.useDynamicConfigValue)(uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_4__.DynamicConfigs.ExternallyConnectableExtension, uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_4__.ExternallyConnectableExtensionConfigKey.ExtensionId, getDefaultExternallyConnectableExtensionId());
    return extensionId;
}


/***/ })

}]);