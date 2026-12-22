"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[7246],{

/***/ 997246:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  WalletOneLinkQR: () => (/* binding */ WalletOneLinkQR)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
;// CONCATENATED MODULE: ./src/utils/publicAssetUrl.ts

function getPublicAssetUrl(pathUnderPublic) {
    const path = pathUnderPublic.startsWith("/") ? pathUnderPublic : `/${pathUnderPublic}`;
    const base = ("" ?? 0).replace(/\/$/, "");
    return `${base}${path}`;
}

;// CONCATENATED MODULE: ./src/components/WalletOneLinkQR.tsx




const WalletOneLinkQR = (props)=>{
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    const name = theme.darkMode ? "wallet/wallet-one-link-qr-dark.svg" : "wallet/wallet-one-link-qr-light.svg";
    const src = getPublicAssetUrl(name);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("img", {
        src: src,
        alt: "",
        ...props
    });
};


/***/ })

}]);