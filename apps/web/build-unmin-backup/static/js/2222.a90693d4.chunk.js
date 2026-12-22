(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[2222],{

/***/ 162466:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

Object.defineProperty(exports, "__esModule", ({value:true}));exports.MessageSchema=void 0;var _zod=__webpack_require__(151831);var MessageSchema=exports.MessageSchema=_zod.z.object({});

/***/ }),

/***/ 401748:
/***/ ((__unused_webpack_module, exports) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.k=parseMessage;function parseMessage(message,schema){try{return schema.parse(message);}catch(_unused){return undefined;}}

/***/ }),

/***/ 66825:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});__webpack_unused_export__=exports.Zp=__webpack_unused_export__=__webpack_unused_export__=exports.fC=__webpack_unused_export__=void 0;var _messageTypes=__webpack_require__(162466);var _zod=__webpack_require__(151831);var ExtensionToInterfaceRequestType=__webpack_unused_export__=function(ExtensionToInterfaceRequestType){ExtensionToInterfaceRequestType["PasskeyRequest"]="PasskeyRequest";return ExtensionToInterfaceRequestType;}({});var PasskeyRequestSchema=exports.Zp=_messageTypes.MessageSchema.extend({type:_zod.z.literal(ExtensionToInterfaceRequestType.PasskeyRequest),requestId:_zod.z.string(),challengeJson:_zod.z.string()});var InterfaceToExtensionRequestType=exports.fC=function(InterfaceToExtensionRequestType){InterfaceToExtensionRequestType["PasskeySignInFlowOpened"]="PasskeySignInFlowOpened";InterfaceToExtensionRequestType["PasskeyCredentialRetrieved"]="PasskeyCredentialRetrieved";InterfaceToExtensionRequestType["PasskeyCredentialError"]="PasskeyCredentialError";return InterfaceToExtensionRequestType;}({});var PasskeySignInFlowOpenedSchema=__webpack_unused_export__=_messageTypes.MessageSchema.extend({type:_zod.z.literal(InterfaceToExtensionRequestType.PasskeySignInFlowOpened),requestId:_zod.z.string()});var PasskeyCredentialRetrievedSchema=__webpack_unused_export__=_messageTypes.MessageSchema.extend({type:_zod.z.literal(InterfaceToExtensionRequestType.PasskeyCredentialRetrieved),requestId:_zod.z.string(),credential:_zod.z.string()});var PasskeyCredentialErrorSchema=__webpack_unused_export__=_messageTypes.MessageSchema.extend({type:_zod.z.literal(InterfaceToExtensionRequestType.PasskeyCredentialError),requestId:_zod.z.string(),error:_zod.z.string()});

/***/ }),

/***/ 400605:
/***/ ((__unused_webpack_module, exports) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.c=void 0;var ExtensionPasskeySignInDenialReason=exports.c={ExtensionUnavailable:'extension_unavailable',MissingRequestId:'missing_request_id',VerificationTimedOut:'verification_timed_out',InvalidExtensionResponse:'invalid_extension_response'};

/***/ }),

/***/ 60747:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 352222:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ ExtensionPasskeyAuthPopUp)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/Icons/EnvelopeHeart.tsx
var EnvelopeHeart = __webpack_require__(717736);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/passkey/extensionPasskeySignInDenialReason.ts
var extensionPasskeySignInDenialReason = __webpack_require__(400605);
;// CONCATENATED MODULE: ./src/pages/ExtensionPasskeyAuthPopUp/referrerDenial.ts


const ReferrerDenialReason = (/* unused pure expression or super */ null && (ExtensionPasskeySignInDenialReason));
const DENIAL_MESSAGE_KEYS = {
    [extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.ExtensionUnavailable]: "extensionPasskeyLogInPopUp.extensionUnavailable",
    [extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.MissingRequestId]: "extensionPasskeyLogInPopUp.missingRequestId",
    [extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.VerificationTimedOut]: "extensionPasskeyLogInPopUp.verificationTimedOut",
    [extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.InvalidExtensionResponse]: "extensionPasskeyLogInPopUp.invalidExtensionResponse"
};
function getReferrerDenialMessageKey(reason) {
    return DENIAL_MESSAGE_KEYS[reason];
}

// EXTERNAL MODULE: ./src/pages/ExtensionPasskeyAuthPopUp/useExternallyConnectableExtensionId.ts
var useExternallyConnectableExtensionId = __webpack_require__(249731);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var dist = __webpack_require__(679961);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../node_modules/tamagui/dist/esm/views/Anchor.mjs
var Anchor = __webpack_require__(920449);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/loading/SpinningLoader.web.tsx + 2 modules
var SpinningLoader_web = __webpack_require__(788611);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Passkey.tsx
var Passkey = __webpack_require__(934226);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/UniswapLogo.tsx
var UniswapLogo = __webpack_require__(657965);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/urls.ts
var urls = __webpack_require__(796058);
// EXTERNAL MODULE: ../../packages/uniswap/src/extension/messagePassing/platform.ts
var platform = __webpack_require__(401748);
// EXTERNAL MODULE: ../../packages/uniswap/src/extension/messagePassing/types/requests.ts
var requests = __webpack_require__(66825);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/passkey/passkey.web.ts
var passkey_web = __webpack_require__(791122);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/constants/interface.ts
var constants_interface = __webpack_require__(807196);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/constants/trace.ts
var trace = __webpack_require__(294191);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
// EXTERNAL MODULE: ../../packages/utilities/src/time/timing.ts
var timing = __webpack_require__(711246);
;// CONCATENATED MODULE: ./src/pages/ExtensionPasskeyAuthPopUp/index.tsx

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

const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _pt-t-space-spa1360334076 _pb-t-space-spa1360334076 ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _pr-t-space-spa1360333927 _pl-t-space-spa1360333927 ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-fit-content ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-flex-end ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _width-400px _pt-t-space-spa1360334076 _pr-t-space-spa1360334076 _pb-t-space-spa1360334076 _pl-t-space-spa1360334076 _flexDirection-column _gap-t-space-spa1360334076 ";






















const EXTENSION_REFERRER_VERIFICATION_TIMEOUT = time.ONE_SECOND_MS * 3;
var ReferrerVerification = /* @__PURE__ */ ((ReferrerVerification2)=>{
    ReferrerVerification2["Verifying"] = "Verifying";
    ReferrerVerification2["Allowed"] = "Allowed";
    ReferrerVerification2["Denied"] = "Denied";
    return ReferrerVerification2;
})(ReferrerVerification || {});
function ExtensionPasskeyAuthPopUp() {
    const { t } = (0,es.useTranslation)();
    const extensionId = (0,useExternallyConnectableExtensionId/* useExternallyConnectableExtensionId */.M)();
    const [signInAttemptStatus, setSignInAttemptStatus] = (0,react.useState)("Verifying" /* Verifying */ );
    const [denialReason, setDenialReason] = (0,react.useState)(null);
    const [passkeyRequestData, setPasskeyRequestData] = (0,react.useState)(null);
    const [searchParams] = (0,dist.useSearchParams)();
    const denyReferrer = (reason)=>{
        setDenialReason(reason);
        setSignInAttemptStatus("Denied" /* Denied */ );
    };
    (0,react.useEffect)(()=>{
        var _chrome;
        if (!((_chrome = chrome) === null || _chrome === void 0 ? void 0 : _chrome.runtime)) {
            (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "useEffect", "No `chrome.runtime` found");
            denyReferrer(extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.ExtensionUnavailable);
            return;
        }
        const requestId = searchParams.get("request_id");
        if (!requestId) {
            (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "useEffect", "No `request_id` found");
            denyReferrer(extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.MissingRequestId);
            return;
        }
        const handleMessageRequestPasskey = function() {
            var _ref = _async_to_generator(function*(message) {
                const parsedMessage = (0,platform/* parseMessage */.k)(message, requests/* PasskeyRequestSchema */.Zp);
                if (!parsedMessage) {
                    denyReferrer(extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.InvalidExtensionResponse);
                    return;
                }
                (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "handleMessageRequestPasskey", `Message received: ${parsedMessage.type}`);
                setSignInAttemptStatus("Allowed" /* Allowed */ );
                setPasskeyRequestData(parsedMessage);
            });
            return function handleMessageRequestPasskey(message) {
                return _ref.apply(this, arguments);
            };
        }();
        (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "useEffect", `Sending PasskeySignInFlowOpened message to extension ID ${extensionId}`);
        chrome.runtime.sendMessage(extensionId, {
            type: requests/* InterfaceToExtensionRequestType */.fC.PasskeySignInFlowOpened,
            requestId
        }, handleMessageRequestPasskey);
    }, []);
    (0,react.useEffect)(()=>{
        if (signInAttemptStatus !== "Denied" /* Denied */  || !denialReason) {
            return;
        }
        (0,send_web.sendAnalyticsEvent)(constants_interface.InterfaceEventNameLocal.ExtensionPasskeySignInReferrerDenied, {
            denialReason,
            page: trace.InterfacePageNameLocal.ExtensionPasskeySignInPage
        });
    }, [
        signInAttemptStatus,
        denialReason
    ]);
    const onPressSignIn = function() {
        var _ref = _async_to_generator(function*() {
            if (signInAttemptStatus !== "Allowed" /* Allowed */  || !passkeyRequestData) {
                (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "onPressSignIn", "Invalid state", {
                    signInAttemptStatus,
                    passkeyRequestData
                });
                return;
            }
            try {
                const credential = yield (0,passkey_web.authenticatePasskey)(passkeyRequestData.challengeJson);
                if (!credential) {
                    (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "onPressSignIn", `Sending PasskeyCredentialError message to extension ID ${extensionId}`);
                    chrome.runtime.sendMessage(extensionId, {
                        type: requests/* InterfaceToExtensionRequestType */.fC.PasskeyCredentialError,
                        requestId: passkeyRequestData.requestId,
                        error: "No credential returned"
                    });
                    return;
                }
                (0,logger.getLogger)().debug("ExtensionPasskeyAuthPopUp/index.tsx", "onPressSignIn", `Sending PasskeyCredentialRetrieved message to extension ID ${extensionId}`);
                chrome.runtime.sendMessage(extensionId, {
                    type: requests/* InterfaceToExtensionRequestType */.fC.PasskeyCredentialRetrieved,
                    requestId: passkeyRequestData.requestId,
                    credential
                });
            } catch (error) {
                (0,logger.getLogger)().error(error, {
                    tags: {
                        file: "ExtensionPasskeyAuthPopUp/index.tsx",
                        function: "onPressSignIn"
                    }
                });
            }
        });
        return function onPressSignIn() {
            return _ref.apply(this, arguments);
        };
    }();
    const signInAttemptStatusRef = (0,react.useRef)(signInAttemptStatus);
    signInAttemptStatusRef.current = signInAttemptStatus;
    (0,timing.useTimeout)(()=>{
        if (signInAttemptStatusRef.current === "Verifying" /* Verifying */ ) {
            denyReferrer(extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.VerificationTimedOut);
        }
    }, EXTENSION_REFERRER_VERIFICATION_TIMEOUT);
    return(// TODO(WALL-6386): add InterfacePageName.EXTENSION_PASSKEY_SIGN_IN_PAGE to @uniswap/analytics-events
    /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logImpression: true,
        page: "extension-passkey-sign-in-page",
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
            testID: testIDs.TestID.ExtensionPasskeyAuthPopUp,
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "100vh",
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn2,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn3,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Anchor/* Anchor */.e, {
                                target: "_blank",
                                rel: "noreferrer",
                                href: urls.uniswapUrls.helpArticleUrls.passkeysInfo,
                                textDecorationLine: "none",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(EnvelopeHeart/* EnvelopeHeartIcon */.T, {}),
                                    size: "xxsmall",
                                    emphasis: "secondary",
                                    children: t("common.getHelp.button")
                                })
                            })
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn4,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(UniswapLogo.UniswapLogo, {
                            size: "$icon.40",
                            color: "$accent1"
                        })
                    }),
                    signInAttemptStatus === "Denied" /* Denied */  ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        alignItems: "center",
                        px: "$spacing60",
                        testID: testIDs.TestID.ExtensionPasskeyAuthPopUpDenial,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            textAlign: "center",
                            children: t(getReferrerDenialMessageKey(denialReason ?? extensionPasskeySignInDenialReason/* ExtensionPasskeySignInDenialReason */.c.ExtensionUnavailable))
                        })
                    }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn4,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "subheading1",
                                    children: t("nav.logIn.button")
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn5,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    textAlign: "center",
                                    children: t("extensionPasskeyLogInPopUp.description")
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn6,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    testID: testIDs.TestID.ExtensionPasskeyAuthPopUpSignIn,
                                    icon: signInAttemptStatus === "Verifying" /* Verifying */  ? /*#__PURE__*/ (0,jsx_runtime.jsx)(SpinningLoader_web.SpinningLoader, {}) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Passkey.Passkey, {}),
                                    size: "large",
                                    variant: "branded",
                                    onPress: onPressSignIn,
                                    isDisabled: signInAttemptStatus !== "Allowed" /* Allowed */ ,
                                    children: signInAttemptStatus === "Allowed" /* Allowed */  ? t("nav.logIn.button") : void 0
                                })
                            })
                        ]
                    })
                ]
            })
        })
    }));
}
__webpack_require__(60747);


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