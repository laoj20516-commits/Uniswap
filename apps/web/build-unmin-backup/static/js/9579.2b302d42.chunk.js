"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[9579],{

/***/ 489579:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ PasskeyManagement),
/* harmony export */   handleRouteToPasskeyManagement: () => (/* binding */ handleRouteToPasskeyManagement)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(501739);
/* harmony import */ var components_AccountDrawer_constants__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(135156);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(359352);
/* harmony import */ var hooks_useDisconnect__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(279925);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(101033);
/* harmony import */ var hooks_useSignInWithPasskey__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(71820);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_8___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_8__);
/* harmony import */ var pages_Swap__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(872822);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_redux__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(127201);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(656894);
/* harmony import */ var uniswap_src_features_settings_slice__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(205638);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_11___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_11__);
/* harmony import */ var utilities_src_react_hooks__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(832047);
















function handleRouteToPasskeyManagement({ account, embeddedWalletAddress, dispatch, signInWithPasskey, accountDrawerHasBeenOpenedRef, passkeyConnectionAttemptedRef, navigate, closeRecentlyConnectedModal, accountDrawer, disconnect, navigateToPasskeyManagement }) {
    function handleUserNotConnected() {
        closeRecentlyConnectedModal();
        accountDrawer.open();
        signInWithPasskey();
        passkeyConnectionAttemptedRef.current = true;
        return;
    }
    function handleInvalidWalletAddress() {
        if (passkeyConnectionAttemptedRef.current) {
            navigate("/swap");
            return;
        }
        dispatch((0,uniswap_src_features_settings_slice__WEBPACK_IMPORTED_MODULE_3__.setIsTestnetModeEnabled)(false));
        disconnect();
        return;
    }
    function handleEmbeddedWalletConnected() {
        navigateToPasskeyManagement();
        return;
    }
    return function handlePasskeyEffect() {
        if (account.isConnecting || !embeddedWalletAddress) {
            return;
        }
        if (!account.address && !passkeyConnectionAttemptedRef.current && !accountDrawerHasBeenOpenedRef.current) {
            handleUserNotConnected();
            return;
        }
        if (account.address !== embeddedWalletAddress) {
            handleInvalidWalletAddress();
            return;
        }
        if (!accountDrawerHasBeenOpenedRef.current) {
            handleEmbeddedWalletConnected();
            return;
        }
    };
}
function PasskeyManagement() {
    const account = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_4__/* .useAccount */ .m)();
    const { walletAddress: embeddedWalletAddress } = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_5__/* .useParams */ .UO)();
    const { disconnect } = (0,hooks_useDisconnect__WEBPACK_IMPORTED_MODULE_6__/* .useDisconnect */ .q)();
    const accountDrawer = (0,components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_7__/* .useAccountDrawer */ .Q)();
    const dispatch = (0,react_redux__WEBPACK_IMPORTED_MODULE_2__.useDispatch)();
    const [, setMenu] = (0,jotai__WEBPACK_IMPORTED_MODULE_8__.useAtom)(components_AccountDrawer_constants__WEBPACK_IMPORTED_MODULE_9__/* .miniPortfolioMenuStateAtom */ .e2);
    const accountDrawerHasBeenOpenedRef = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)(accountDrawer.isOpen);
    const passkeyConnectionAttemptedRef = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)(false);
    const navigate = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_5__/* .useNavigate */ .s0)();
    const { closeModal: closeRecentlyConnectedModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_10__/* .useModalState */ .X)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_11__.ModalName.RecentlyConnectedModal);
    const navigateToPasskeyManagement = (0,utilities_src_react_hooks__WEBPACK_IMPORTED_MODULE_12__.useEvent)(()=>{
        setTimeout(()=>{
            setMenu(components_AccountDrawer_constants__WEBPACK_IMPORTED_MODULE_9__/* .MenuState */ .kH.PASSKEYS);
            accountDrawer.open();
            accountDrawerHasBeenOpenedRef.current = true;
        }, 125);
    });
    const { signInWithPasskey } = (0,hooks_useSignInWithPasskey__WEBPACK_IMPORTED_MODULE_13__/* .useSignInWithPasskey */ ._)({
        onSuccess: navigateToPasskeyManagement
    });
    const stableDisconnect = (0,utilities_src_react_hooks__WEBPACK_IMPORTED_MODULE_12__.useEvent)(()=>disconnect());
    const handlePasskeyEffect = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>handleRouteToPasskeyManagement({
            account,
            embeddedWalletAddress,
            dispatch,
            signInWithPasskey,
            accountDrawerHasBeenOpenedRef,
            passkeyConnectionAttemptedRef,
            navigate,
            closeRecentlyConnectedModal,
            accountDrawer,
            disconnect: stableDisconnect,
            navigateToPasskeyManagement
        }), [
        account,
        embeddedWalletAddress,
        dispatch,
        signInWithPasskey,
        navigate,
        closeRecentlyConnectedModal,
        accountDrawer,
        stableDisconnect,
        navigateToPasskeyManagement
    ]);
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        handlePasskeyEffect();
    }, [
        handlePasskeyEffect
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_Swap__WEBPACK_IMPORTED_MODULE_14__/* ["default"] */ .Z, {});
}


/***/ })

}]);