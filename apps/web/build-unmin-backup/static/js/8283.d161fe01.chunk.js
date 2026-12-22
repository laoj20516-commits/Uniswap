(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8283],{

/***/ 647305:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.jb=getOverrides;__webpack_unused_export__=isStatsigReady;var _statsig=__webpack_require__(604896);function isStatsigReady(client){return client.loadingStatus==='Ready';}function getOverrides(_client){var statsigOverrides=(0,_statsig.getOverrideAdapter)().getAllOverrides();var filterNumbers=function filterNumbers(value){return isNaN(parseInt(value[0],10));};var gateOverrides=Object.entries(statsigOverrides.gate).filter(filterNumbers);var configOverrides=Object.entries(statsigOverrides.dynamicConfig).filter(filterNumbers);return{configOverrides:configOverrides,gateOverrides:gateOverrides};}

/***/ }),

/***/ 430240:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 838283:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ DevFlagsBox)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/hooks/useModalState.ts
var useModalState = __webpack_require__(101033);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/settings.js
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Settings=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("circle",{cx:"12",cy:"12",r:"3"}),react.createElement("path",{d:"M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"}))}));Settings.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Settings.displayName="Settings";/* harmony default export */ const settings = (Settings);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/flag.js
function flag_extends(){return flag_extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},flag_extends.apply(this,arguments)}function flag_objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=flag_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function flag_objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Flag=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=flag_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",flag_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("path",{d:"M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"}),react.createElement("line",{x1:"4",y1:"22",x2:"4",y2:"15"}))}));Flag.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Flag.displayName="Flag";/* harmony default export */ const flag = (Flag);
// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var es = __webpack_require__(127201);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ../../packages/ui/src/theme/shadows.ts
var shadows = __webpack_require__(623795);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/behaviorHistory/slice.ts
var slice = __webpack_require__(348458);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/localOverrideAdapterEvents.ts
var localOverrideAdapterEvents = __webpack_require__(606644);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/sdk/statsig.ts
var statsig = __webpack_require__(604896);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/utils.ts
var utils = __webpack_require__(647305);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ../../packages/utilities/src/environment/env.web.ts
var env_web = __webpack_require__(194490);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
;// CONCATENATED MODULE: ./src/dev/DevFlagsBox.tsx


const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _alignItems-center _justifyContent-space-betwe3241 ";















const Override = (name, value)=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(components_text/* ThemedText */.T.LabelSmall, {
        children: [
            name,
            ": ",
            JSON.stringify(value)
        ]
    }, name);
};
function DevFlagsBox() {
    const { client: statsigClient } = (0,react.useContext)(statsig.StatsigContext);
    const [localOverrideRevision, setLocalOverrideRevision] = (0,react.useState)(0);
    (0,react.useEffect)(()=>{
        if (typeof window === "undefined") {
            return void 0;
        }
        const bumpLocalOverrideRevision = ()=>{
            setLocalOverrideRevision((n)=>n + 1);
        };
        const onLocalOverridesEvent = ()=>{
            bumpLocalOverrideRevision();
        };
        const onStorage = (e)=>{
            if (e.storageArea !== window.localStorage) {
                return;
            }
            const storageKey = (0,statsig.getStatsigLocalOverridesStorageKey)();
            if (!storageKey) {
                return;
            }
            if (e.key !== null && e.key !== storageKey) {
                return;
            }
            (0,statsig.getOverrideAdapter)().syncFromStorage();
        };
        window.addEventListener(localOverrideAdapterEvents.LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT, onLocalOverridesEvent);
        window.addEventListener("storage", onStorage);
        return ()=>{
            window.removeEventListener(localOverrideAdapterEvents.LOCAL_STATSIG_OVERRIDES_CHANGED_EVENT, onLocalOverridesEvent);
            window.removeEventListener("storage", onStorage);
        };
    }, []);
    const overridesData = (0,react.useMemo)(()=>{
        void localOverrideRevision;
        if (!statsigClient) {
            return {
                gateOverrides: [],
                configOverrides: []
            };
        }
        try {
            return (0,utils/* getOverrides */.jb)(statsigClient);
        } catch (error) {
            (0,logger.getLogger)().debug("DevFlagsBox", "useMemo", "Failed to get overrides:", error);
            return {
                gateOverrides: [],
                configOverrides: []
            };
        }
    }, [
        statsigClient,
        localOverrideRevision
    ]);
    const { gateOverrides, configOverrides } = overridesData;
    const shadowProps = (0,shadows/* useShadowPropsShort */.Y6)();
    const overrides = [
        ...gateOverrides,
        ...configOverrides
    ].map(([name, value])=>Override(name, value));
    const hasOverrides = overrides.some((g)=>g !== null);
    const [isOpen, setIsOpen] = (0,react.useState)(false);
    const { toggleModal: toggleFeatureFlagsModal } = (0,useModalState/* useModalState */.X)(events.ModalName.FeatureFlags);
    const dispatch = (0,es.useDispatch)();
    const onPressReset = ()=>{
        dispatch((0,slice.resetUniswapBehaviorHistory)());
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        "$platform-web": {
            position: "fixed",
            ...shadowProps
        },
        $sm: {
            bottom: 30
        },
        bottom: "$spacing24",
        left: "$spacing24",
        zIndex: Number.MAX_SAFE_INTEGER,
        p: "$spacing10",
        borderWidth: 1,
        borderColor: "$surface3",
        borderRadius: "$rounded8",
        cursor: "pointer",
        backgroundColor: "$surface1",
        hoverStyle: {
            backgroundColor: "$surface1Hovered"
        },
        testID: testIDs.TestID.DevFlagsBox,
        onPress: ()=>{
            setIsOpen((prev)=>!prev);
        },
        children: [
            isOpen ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(components_text/* ThemedText */.T.SubHeader, {
                        children: [
                            (0,env_web.isDevEnv)() && "Local Overrides",
                            (0,env_web.isBetaEnv)() && "Staging Overrides"
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                        size: Tooltip/* TooltipSize */.Oz.Small,
                        text: "Protip: Set feature flags by adding '?featureFlagOverride={flag_name}' to the URL",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                            centered: true,
                            width: 30,
                            height: 30,
                            borderRadius: "$rounded8",
                            testID: testIDs.TestID.DevFlagsSettingsToggle,
                            hoverStyle: {
                                backgroundColor: "$surface1Hovered"
                            },
                            onPress: (e)=>{
                                e.stopPropagation();
                                toggleFeatureFlagsModal();
                            },
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(settings, {
                                width: 15,
                                height: 15
                            })
                        })
                    })
                ]
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(flag, {}),
            isOpen && (hasOverrides ? overrides : /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.LabelSmall, {
                children: "No overrides"
            })),
            isOpen && /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                variant: "branded",
                emphasis: "secondary",
                size: "small",
                onPress: onPressReset,
                mt: "$spacing8",
                children: "Reset behavior history"
            })
        ]
    });
}
__webpack_require__(430240);


/***/ })

}]);