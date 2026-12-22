"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[5307],{

/***/ 264119:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 925994:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 838755:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 964810:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 57433:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 625307:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ NFTs)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/components/deprecated/Column.tsx
var Column = __webpack_require__(675941);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ./src/nft/components/iconExports.tsx
var iconExports = __webpack_require__(928921);
;// CONCATENATED MODULE: ./src/nft/types/common/index.ts

var Markets = /* @__PURE__ */ ((Markets2)=>{
    Markets2["LooksRare"] = "looksrare";
    Markets2["X2Y2"] = "x2y2";
    Markets2["NFT20"] = "nft20";
    Markets2["NFTX"] = "nftx";
    Markets2["Opensea"] = "opensea";
    Markets2["Rarible"] = "rarible";
    Markets2["Sudoswap"] = "sudoswap";
    Markets2["Cryptopunks"] = "cryptopunks";
    Markets2["Gem"] = "gem";
    Markets2["Foundation"] = "foundation";
    Markets2["Zora"] = "zora";
    Markets2["Blur"] = "blur";
    Markets2["Ensvision"] = "ensvision";
    return Markets2;
})(Markets || {});

;// CONCATENATED MODULE: ./src/nft/types/collection/index.ts

var UniformAspectRatios = /* @__PURE__ */ ((UniformAspectRatios2)=>{
    UniformAspectRatios2[UniformAspectRatios2["unset"] = 0] = "unset";
    UniformAspectRatios2[UniformAspectRatios2["square"] = 1] = "square";
    return UniformAspectRatios2;
})(UniformAspectRatios || {});

;// CONCATENATED MODULE: ./src/nft/utils/isAudio.ts

const set = /* @__PURE__ */ new Set([
    "mp3",
    "wav"
]);
const isAudio = (file)=>{
    if (!file) {
        return false;
    }
    const fileType = file.substring(file.lastIndexOf(".") + 1);
    return set.has(fileType);
};

;// CONCATENATED MODULE: ../../node_modules/video-extensions/video-extensions.json
const video_extensions_namespaceObject = /*#__PURE__*/JSON.parse('["3g2","3gp","aaf","asf","avchd","avi","drc","flv","m2v","m3u8","m4p","m4v","mkv","mng","mov","mp2","mp4","mpe","mpeg","mpg","mpv","mxf","nsv","ogg","ogv","qt","rm","rmvb","roq","svi","vob","webm","wmv","yuv"]');
;// CONCATENATED MODULE: ./src/nft/utils/isVideo.ts


const isVideo = (path)=>video_extensions_namespaceObject.find((ext)=>{
        var _path;
        return (_path = path) === null || _path === void 0 ? void 0 : _path.endsWith(`.${ext}`);
    }) !== void 0;

// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/nft/components/card/utils.tsx







var AssetMediaType = /* @__PURE__ */ ((AssetMediaType2)=>{
    AssetMediaType2[AssetMediaType2["Image"] = 0] = "Image";
    AssetMediaType2[AssetMediaType2["Video"] = 1] = "Video";
    AssetMediaType2[AssetMediaType2["Audio"] = 2] = "Audio";
    return AssetMediaType2;
})(AssetMediaType || {});
function getAssetImageUrl(asset) {
    return asset.imageUrl || asset.smallImageUrl;
}
function getAssetMediaUrl(asset) {
    return asset.animationUrl;
}
function detailsHref(asset) {
    if ("address" in asset) {
        return `/nfts/asset/${asset.address}/${asset.tokenId}?origin=collection`;
    }
    if ("asset_contract" in asset) {
        return `/nfts/asset/${asset.asset_contract.address}/${asset.tokenId}?origin=profile`;
    }
    return "/nfts/profile";
}
function getAssetMediaType(asset) {
    let assetMediaType = 0 /* Image */ ;
    if (asset.animationUrl) {
        if (isAudio(asset.animationUrl)) {
            assetMediaType = 2 /* Audio */ ;
        } else if (isVideo(asset.animationUrl)) {
            assetMediaType = 1 /* Video */ ;
        }
    }
    return assetMediaType;
}
function getNftDisplayComponent(asset, mediaShouldBePlaying, setCurrentTokenPlayingMedia, uniformAspectRatio, setUniformAspectRatio, renderedHeight, setRenderedHeight) {
    switch(getAssetMediaType(asset)){
        case 0 /* Image */ :
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(NftImage, {
                src: getAssetImageUrl(asset),
                uniformAspectRatio: uniformAspectRatio,
                setUniformAspectRatio: setUniformAspectRatio,
                renderedHeight: renderedHeight,
                setRenderedHeight: setRenderedHeight
            });
        case 1 /* Video */ :
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(NftPlayableMedia, {
                src: getAssetImageUrl(asset),
                mediaSrc: getAssetMediaUrl(asset),
                tokenId: asset.tokenId,
                shouldPlay: mediaShouldBePlaying,
                setCurrentTokenPlayingMedia: setCurrentTokenPlayingMedia,
                uniformAspectRatio: uniformAspectRatio,
                setUniformAspectRatio: setUniformAspectRatio,
                renderedHeight: renderedHeight,
                setRenderedHeight: setRenderedHeight
            });
        case 2 /* Audio */ :
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(NftPlayableMedia, {
                isAudio: true,
                src: getAssetImageUrl(asset),
                mediaSrc: getAssetMediaUrl(asset),
                tokenId: asset.tokenId,
                shouldPlay: mediaShouldBePlaying,
                setCurrentTokenPlayingMedia: setCurrentTokenPlayingMedia,
                uniformAspectRatio: uniformAspectRatio,
                setUniformAspectRatio: setUniformAspectRatio,
                renderedHeight: renderedHeight,
                setRenderedHeight: setRenderedHeight
            });
    }
}
function useSelectAsset({ selectAsset, unselectAsset, isSelected, isDisabled, onClick }) {
    return (0,react.useCallback)((e)=>{
        e.stopPropagation();
        e.preventDefault();
        if (isDisabled) {
            return;
        }
        if (onClick) {
            onClick();
            return;
        }
        if (isSelected) {
            var _unselectAsset;
            (_unselectAsset = unselectAsset) === null || _unselectAsset === void 0 ? void 0 : _unselectAsset();
        } else {
            var _selectAsset;
            (_selectAsset = selectAsset) === null || _selectAsset === void 0 ? void 0 : _selectAsset();
        }
    }, [
        selectAsset,
        isDisabled,
        onClick,
        unselectAsset,
        isSelected
    ]);
}
function getMarketplaceIcon(market) {
    switch(market){
        case Markets.Opensea:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* OpenSeaMarketplaceIcon */.fP, {});
        case Markets.LooksRare:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* LooksRareIcon */.XM, {});
        case Markets.X2Y2:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* X2y2Icon */.Bl, {});
        case Markets.Sudoswap:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* SudoSwapIcon */.OD, {});
        case Markets.NFT20:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* Nft20Icon */.p8, {});
        case Markets.NFTX:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* NftXIcon */.R2, {});
        case Markets.Cryptopunks:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* LarvaLabsMarketplaceIcon */.f7, {});
        default:
            return null;
    }
}
const handleUniformAspectRatio = (uniformAspectRatio, e, setUniformAspectRatio, renderedHeight, setRenderedHeight)=>{
    if (uniformAspectRatio !== UniformAspectRatios.square && setUniformAspectRatio) {
        const height = e.currentTarget.clientHeight;
        const width = e.currentTarget.clientWidth;
        const aspectRatio = width / height;
        if ((!renderedHeight || renderedHeight !== height) && aspectRatio < 1 && uniformAspectRatio !== UniformAspectRatios.square && setRenderedHeight) {
            setRenderedHeight(height);
        }
        const variance = 0.05;
        if (uniformAspectRatio === UniformAspectRatios.unset) {
            setUniformAspectRatio(aspectRatio >= 1 ? UniformAspectRatios.square : aspectRatio);
        } else if (aspectRatio > uniformAspectRatio + variance || aspectRatio < uniformAspectRatio - variance) {
            setUniformAspectRatio(UniformAspectRatios.square);
            setRenderedHeight && setRenderedHeight(void 0);
        }
    }
};
function getHeightFromAspectRatio(uniformAspectRatio, renderedHeight) {
    return uniformAspectRatio === UniformAspectRatios.square || uniformAspectRatio === UniformAspectRatios.unset ? void 0 : renderedHeight;
}
function getMediaAspectRatio(uniformAspectRatio, setUniformAspectRatio) {
    return uniformAspectRatio === UniformAspectRatios.square || !setUniformAspectRatio ? "1" : "auto";
}

// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/pause.js
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Pause=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("rect",{x:"6",y:"4",width:"4",height:"16"}),react.createElement("rect",{x:"14",y:"4",width:"4",height:"16"}))}));Pause.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Pause.displayName="Pause";/* harmony default export */ const pause = (Pause);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/play.js
function play_extends(){return play_extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},play_extends.apply(this,arguments)}function play_objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=play_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function play_objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Play=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=play_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",play_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("polygon",{points:"5 3 19 12 5 21 5 3"}))}));Play.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Play.displayName="Play";/* harmony default export */ const play = (Play);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/colors.ts
var colors = __webpack_require__(978413);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/theme/breakpoints.ts
var breakpoints = __webpack_require__(15935);
;// CONCATENATED MODULE: ./src/nft/components/card/media.tsx












const StyledImageContainer = styled_components/* default */.ZP.div`
  position: relative;
  pointer-events: auto;
  &:hover {
    opacity: ${({ isDisabled, theme })=>isDisabled ? theme.opacity.disabled : theme.opacity.enabled};
  }
  cursor: ${({ isDisabled })=>isDisabled ? "default" : "pointer"};
`;
const MediaContainer = ({ isDisabled, children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledImageContainer, {
        isDisabled: isDisabled,
        children: children
    });
};
const StyledMediaContainer = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    overflow: "hidden",
    borderTopLeftRadius: "$rounded12",
    borderTopRightRadius: "$rounded12"
});
const StyledImage = styled_components/* default */.ZP.img`
  width: 100%;
  aspect-ratio: ${({ $aspectRatio })=>$aspectRatio};
  transition: ${({ theme })=>`${theme.transition.duration.medium} ${theme.transition.timing.ease} transform`};
  will-change: transform;
  object-fit: contain;
  visibility: ${({ $hidden })=>$hidden ? "hidden" : "visible"};
  background: ${({ theme, imageLoading })=>imageLoading && `linear-gradient(270deg, ${theme.surface3} 0%, ${theme.surface1} 100%)`};
`;
const NftImage = ({ src, uniformAspectRatio = UniformAspectRatios.square, setUniformAspectRatio, renderedHeight, setRenderedHeight })=>{
    const [noContent, setNoContent] = (0,react.useState)(!src);
    const [loaded, setLoaded] = (0,react.useState)(false);
    if (noContent) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(NoContentContainer, {
            height: getHeightFromAspectRatio(uniformAspectRatio, renderedHeight)
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledMediaContainer, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledImage, {
            src: src,
            $aspectRatio: getMediaAspectRatio(uniformAspectRatio, setUniformAspectRatio),
            imageLoading: !loaded,
            draggable: false,
            onError: ()=>setNoContent(true),
            onLoad: (e)=>{
                handleUniformAspectRatio(uniformAspectRatio, e, setUniformAspectRatio, renderedHeight, setRenderedHeight);
                setLoaded(true);
            }
        })
    });
};
const PlaybackButton = styled_components/* default */.ZP.div`
  display: ${({ pauseButton })=>pauseButton ? "block" : "none"};
  color: ${({ theme })=>theme.accent1};
  position: absolute;
  height: 40px;
  width: 40px;
  z-index: 1;
  margin-left: calc(100% - 50px);
  transform: translateY(-76px);

  @media screen and (max-width: ${breakpoints/* breakpoints */.AV.md}px) {
    display: block;
  }

  ${StyledImageContainer}:hover & {
    display: block;
  }
`;
const StyledVideo = styled_components/* default */.ZP.video`
  width: 100%;
  aspect-ratio: ${({ $aspectRatio })=>$aspectRatio};
`;
const StyledInnerMediaContainer = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    position: "absolute",
    left: 0,
    top: 0
});
const StyledAudio = styled_components/* default */.ZP.audio`
  width: 100%;
  height: 100%;
`;
const NftPlayableMedia = ({ isAudio, src, mediaSrc, tokenId, uniformAspectRatio = UniformAspectRatios.square, setUniformAspectRatio, renderedHeight, setRenderedHeight, shouldPlay, setCurrentTokenPlayingMedia })=>{
    const mediaRef = (0,react.useRef)(null);
    const [noContent, setNoContent] = (0,react.useState)(!src);
    const [imageLoaded, setImageLoaded] = (0,react.useState)(false);
    (0,react.useEffect)(()=>{
        if (shouldPlay && mediaRef.current) {
            mediaRef.current.play();
        } else if (!shouldPlay && mediaRef.current) {
            mediaRef.current.pause();
        }
    }, [
        shouldPlay
    ]);
    if (noContent) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(NoContentContainer, {
            height: getHeightFromAspectRatio(uniformAspectRatio, renderedHeight)
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledMediaContainer, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledImage, {
                    src: src,
                    $aspectRatio: getMediaAspectRatio(uniformAspectRatio, setUniformAspectRatio),
                    imageLoading: !imageLoaded,
                    draggable: false,
                    onError: ()=>setNoContent(true),
                    onLoad: (e)=>{
                        handleUniformAspectRatio(uniformAspectRatio, e, setUniformAspectRatio, renderedHeight, setRenderedHeight);
                        setImageLoaded(true);
                    },
                    $hidden: shouldPlay && !isAudio
                })
            }),
            shouldPlay ? /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PlaybackButton, {
                        pauseButton: true,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(pause, {
                            size: "24px",
                            onClick: (e)=>{
                                e.preventDefault();
                                e.stopPropagation();
                                setCurrentTokenPlayingMedia(void 0);
                            }
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledInnerMediaContainer, {
                        children: isAudio ? /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledAudio, {
                            ref: mediaRef,
                            onEnded: (e)=>{
                                e.preventDefault();
                                setCurrentTokenPlayingMedia(void 0);
                            },
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)("source", {
                                src: mediaSrc
                            })
                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledVideo, {
                            $aspectRatio: getMediaAspectRatio(uniformAspectRatio, setUniformAspectRatio),
                            ref: mediaRef,
                            onEnded: (e)=>{
                                e.preventDefault();
                                setCurrentTokenPlayingMedia(void 0);
                            },
                            loop: true,
                            playsInline: true,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)("source", {
                                src: mediaSrc
                            })
                        })
                    })
                ]
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(PlaybackButton, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(play, {
                    size: "24px",
                    onClick: (e)=>{
                        e.preventDefault();
                        e.stopPropagation();
                        setCurrentTokenPlayingMedia(tokenId);
                    }
                })
            })
        ]
    });
};
const NoContentContainerBackground = styled_components/* default */.ZP.div`
  position: relative;
  width: 100%;
  height: ${({ $height })=>$height ? `${$height}px` : "auto"};
  padding-top: 100%;
  background: ${({ theme })=>`linear-gradient(90deg, ${theme.surface1} 0%, ${theme.surface3} 95.83%)`};
`;
const NoContentText = (0,styled_components/* default */.ZP)(components_text/* ThemedText */.T.BodyPrimary)`
  position: absolute;
  text-align: center;
  left: 50%;
  top: 50%;
  transform: translate3d(-50%, -50%, 0);
  color: ${colors/* colors */.O9.gray500};
`;
const NoContentContainer = ({ height })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NoContentContainerBackground, {
            $height: height,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NoContentText, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                    i18nKey: "nft.card.notAvailable",
                    components: {
                        br: /*#__PURE__*/ (0,jsx_runtime.jsx)("br", {})
                    }
                })
            })
        })
    });

// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var dist = __webpack_require__(679961);
;// CONCATENATED MODULE: ./src/nft/components/card/containers.tsx









const BORDER_RADIUS = "12";
const StyledDetailsRelativeContainer = styled_components/* default */.ZP.div`
  position: relative;
  height: 84px;
`;
const StyledDetailsContainer = (0,styled_components/* default */.ZP)((0,Column/* default */.ZP))`
  position: absolute;
  width: 100%;
  padding: 16px 8px 0px;
  justify-content: space-between;
  gap: 8px;
  height: 84px;
  background: ${({ theme })=>theme.surface1};
  will-change: transform;
  transition: ${({ theme })=>`${theme.transition.duration.medium} ${theme.transition.timing.ease} transform`};

  @media screen and (max-width: ${breakpoints/* breakpoints */.AV.md}px) {
    height: 112px;
    transform: translateY(-28px);
  }
`;
const StyledActionButton = (0,styled_components/* default */.ZP)(components_text/* ThemedText */.T.BodySmall)`
  position: absolute;
  display: flex;
  padding: 8px 0px;
  bottom: -32px;
  left: 8px;
  right: 8px;
  color: ${({ theme, isDisabled })=>isDisabled ? theme.neutral1 : theme.deprecated_accentTextLightPrimary};
  background: ${({ theme, selected, isDisabled })=>selected ? theme.critical : isDisabled ? theme.surface3 : theme.accent1};
  transition: ${({ theme })=>`${theme.transition.duration.medium} ${theme.transition.timing.ease} bottom, ${theme.transition.duration.medium} ${theme.transition.timing.ease} visibility`};
  will-change: transform;
  border-radius: 8px;
  justify-content: center;
  font-weight: 535 !important;
  line-height: 16px;
  visibility: hidden;
  cursor: ${({ isDisabled })=>isDisabled ? "default" : "pointer"};

  @media screen and (max-width: ${breakpoints/* breakpoints */.AV.md}px) {
    visibility: visible;
    bottom: 8px;
  }

  &:before {
    background-size: 100%;
    border-radius: inherit;

    position: absolute;
    top: 0;
    left: 0;

    width: 100%;
    height: 100%;
    content: '';
  }

  &:hover:before {
    background-color: ${({ theme, isDisabled })=>!isDisabled && theme.deprecated_stateOverlayHover};
  }

  &:active:before {
    background-color: ${({ theme, isDisabled })=>!isDisabled && theme.deprecated_stateOverlayPressed};
  }
`;
const ActionButton = ({ isDisabled, isSelected, clickActionButton, children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledActionButton, {
        selected: isSelected,
        isDisabled: isDisabled,
        onClick: (e)=>isDisabled ? void 0 : clickActionButton(e),
        children: children
    });
};
const StyledCardContainer = styled_components/* default */.ZP.div`
  position: relative;
  border-radius: ${BORDER_RADIUS}px;
  background-color: ${({ theme })=>theme.surface1};
  overflow: hidden;
  box-sizing: border-box;
  -webkit-box-sizing: border-box;
  isolation: isolate;

  :after {
    content: '';
    position: absolute;
    top: 0px;
    right: 0px;
    bottom: 0px;
    left: 0px;
    border: ${({ selected })=>selected ? "3px" : "1px"} solid;
    border-radius: ${BORDER_RADIUS}px;
    border-color: ${({ theme, selected })=>selected ? theme.accent1 : theme.surface3};
    pointer-events: none;
    transition: ${({ theme })=>`${theme.transition.duration.medium} ${theme.transition.timing.ease} border`};
    will-change: border;

    @media screen and (max-width: ${breakpoints/* breakpoints */.AV.md}px) {
      ${({ selected, theme })=>selected && `border-color: ${theme.critical}`};
    }
  }

  :hover::after {
    ${({ selected, theme })=>selected && `border-color: ${theme.critical}`};
  }

  :hover {
    ${StyledActionButton} {
      visibility: visible;
      bottom: 8px;
    }

    ${StyledDetailsContainer} {
      height: 112px;
      transform: translateY(-28px);
    }

    ${StyledImage} {
      transform: scale(1.15);
    }
  }
`;
const CardContainer = ({ isSelected, isDisabled, children, testId, onClick })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledCardContainer, {
        selected: isSelected,
        isDisabled: isDisabled,
        draggable: false,
        "data-testid": testId,
        onClick: onClick,
        children: children
    });
};
const StyledLink = (0,styled_components/* default */.ZP)((0,dist.Link))`
  text-decoration: none;
`;
const Container = ({ isSelected, isDisabled, detailsHref, testId, onClick, children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(CardContainer, {
        isSelected: isSelected,
        isDisabled: isDisabled,
        testId: testId,
        onClick: onClick,
        children: detailsHref ? /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledLink, {
            to: detailsHref,
            children: children
        }) : children
    });
};
const DetailsRelativeContainer = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledDetailsRelativeContainer, {
        children: children
    });
};
const DetailsContainer = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledDetailsContainer, {
        children: children
    });
};
const StyledInfoContainer = (0,styled_components/* default */.ZP)((0,Column/* default */.ZP))`
  gap: 4px;
  overflow: hidden;
  width: 100%;
  padding: 0px 8px;
  height: 48px;
`;
const InfoContainer = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledInfoContainer, {
        children: children
    });
};
const StyledPrimaryRow = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    width: "100%",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "$spacing8"
});
const PrimaryRow = ({ children })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(StyledPrimaryRow, {
        children: children
    });
const StyledPrimaryDetails = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    alignItems: "center",
    overflow: "hidden",
    gap: "$spacing8",
    "$platform-web": {
        whiteSpace: "nowrap"
    }
});
const PrimaryDetails = ({ children })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(StyledPrimaryDetails, {
        children: children
    });
const PrimaryInfoContainer = (0,styled_components/* default */.ZP)(components_text/* ThemedText */.T.BodySmall)`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-weight: 535 !important;
  line-height: 20px;
`;
const PrimaryInfo = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(PrimaryInfoContainer, {
        children: children
    });
};
const StyledSecondaryRow = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    width: "100%",
    alignItems: "center",
    justifyContent: "space-between"
});
const SecondaryRow = ({ children })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(StyledSecondaryRow, {
        children: children
    });
const StyledSecondaryDetails = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    overflow: "hidden",
    "$platform-web": {
        whiteSpace: "nowrap"
    }
});
const SecondaryDetails = ({ children })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(StyledSecondaryDetails, {
        children: children
    });
const SecondaryInfoContainer = (0,styled_components/* default */.ZP)(components_text/* ThemedText */.T.BodyPrimary)`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  line-height: 24px;
`;
const SecondaryInfo = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryInfoContainer, {
        children: children
    });
};


// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/check.js
var check = __webpack_require__(601495);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/tag.js
function tag_extends(){return tag_extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},tag_extends.apply(this,arguments)}function tag_objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=tag_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function tag_objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Tag=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=tag_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",tag_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("path",{d:"M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"}),react.createElement("line",{x1:"7",y1:"7",x2:"7.01",y2:"7"}))}));Tag.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Tag.displayName="Tag";/* harmony default export */ const tag = (Tag);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
;// CONCATENATED MODULE: ./src/nft/components/card/icons.tsx







const StyledMarketplaceContainer = styled_components/* default */.ZP.div`
  position: absolute;
  display: flex;
  top: 12px;
  left: 12px;
  height: 32px;
  width: ${({ isText })=>isText ? "auto" : "32px"};
  padding: ${({ isText })=>isText ? "0px 8px" : "0px"};
  background: rgba(93, 103, 133, 0.24);
  color: ${({ theme })=>theme.deprecated_accentTextLightPrimary};
  justify-content: center;
  align-items: center;
  border-radius: 32px;
  z-index: 2;
`;
const ListPriceRowContainer = styled_components/* default */.ZP.div`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  color: ${({ theme })=>theme.deprecated_accentTextLightPrimary};
  font-size: 14px;
  font-weight: 535;
  line-height: 16px;
  text-shadow: 1px 1px 3px rgba(51, 53, 72, 0.54);
`;
const MarketplaceContainer = ({ isSelected, marketplace, tokenType, listedPrice, hidePrice })=>{
    if (isSelected) {
        if (!marketplace) {
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledMarketplaceContainer, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(check/* default */.Z, {
                    size: 20
                })
            });
        }
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledMarketplaceContainer, {
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* CollectionSelectedAssetIcon */.U1, {
                width: "20px",
                height: "20px",
                viewBox: "0 0 20 20"
            })
        });
    }
    if (listedPrice && !hidePrice) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledMarketplaceContainer, {
            isText: true,
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(ListPriceRowContainer, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(tag, {
                        size: 20
                    }),
                    listedPrice,
                    " ETH"
                ]
            })
        });
    }
    if (!marketplace || tokenType === types_and_hooks.NftStandard.Erc1155) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledMarketplaceContainer, {
        children: getMarketplaceIcon(marketplace)
    });
};

// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
;// CONCATENATED MODULE: ./src/nft/components/card/index.tsx








const NftCard = ({ asset, display, isSelected, selectAsset, unselectAsset, isDisabled, onButtonClick, onCardClick, sendAnalyticsEvent, mediaShouldBePlaying, uniformAspectRatio = UniformAspectRatios.square, setUniformAspectRatio, renderedHeight, setRenderedHeight, setCurrentTokenPlayingMedia, testId, hideDetails = false })=>{
    const clickActionButton = useSelectAsset({
        selectAsset,
        unselectAsset,
        isSelected,
        isDisabled,
        onClick: onButtonClick
    });
    const { formatNumberOrString } = (0,formatNumbers/* useFormatter */.Gb)();
    const collectionNft = "marketplace" in asset;
    const profileNft = "asset_contract" in asset;
    const tokenType = collectionNft ? asset.tokenType : profileNft ? asset.asset_contract.tokenType : void 0;
    const marketplace = collectionNft ? asset.marketplace : void 0;
    const listedPrice = profileNft && !isDisabled && asset.floor_sell_order_price ? formatNumberOrString({
        input: asset.floor_sell_order_price,
        type: formatNumbers/* NumberType */.sw.NFTTokenFloorPrice
    }) : void 0;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Container, {
        isSelected: isSelected,
        isDisabled: isDisabled,
        detailsHref: onCardClick ? void 0 : detailsHref(asset),
        testId: testId,
        onClick: ()=>{
            var _onCardClick, _sendAnalyticsEvent;
            (_onCardClick = onCardClick) === null || _onCardClick === void 0 ? void 0 : _onCardClick();
            (_sendAnalyticsEvent = sendAnalyticsEvent) === null || _sendAnalyticsEvent === void 0 ? void 0 : _sendAnalyticsEvent();
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(MediaContainer, {
                isDisabled: isDisabled,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(MarketplaceContainer, {
                        hidePrice: hideDetails,
                        isSelected: isSelected,
                        marketplace: marketplace,
                        tokenType: tokenType,
                        listedPrice: listedPrice
                    }),
                    getNftDisplayComponent(asset, mediaShouldBePlaying, setCurrentTokenPlayingMedia, uniformAspectRatio, setUniformAspectRatio, renderedHeight, setRenderedHeight)
                ]
            }),
            !hideDetails && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailsRelativeContainer, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailsContainer, {
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(InfoContainer, {
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(PrimaryRow, {
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(PrimaryDetails, {
                                                children: [
                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PrimaryInfo, {
                                                        children: display.primaryInfo
                                                    }),
                                                    display.primaryInfoIcon
                                                ]
                                            }),
                                            display.primaryInfoRight
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryRow, {
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryDetails, {
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryInfo, {
                                                children: display.secondaryInfo
                                            })
                                        })
                                    })
                                ]
                            })
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(ActionButton, {
                        clickActionButton: clickActionButton,
                        isDisabled: isDisabled,
                        isSelected: isSelected,
                        children: isSelected ? display.selectedInfo : isDisabled ? display.disabledInfo : display.notSelectedInfo
                    })
                ]
            })
        ]
    });
};

// EXTERNAL MODULE: ../../node_modules/tsafe/index.js
var tsafe = __webpack_require__(114920);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/ExternalLink.tsx
var ExternalLink = __webpack_require__(470163);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/utilities/src/telemetry/trace/TraceContext.tsx
var TraceContext = __webpack_require__(672429);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/NFTs/NFTItem.tsx


const _cn5 = " _opacity-0";
const _cn4 = " _opacity-1";
const _cn3 = " _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-flex-start _width-10037 _gap-t-space-spa94665589  ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-4px _width-10037 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _overflowX-hidden _overflowY-hidden _width-10037 _flexWrap-nowrap ";













function NFT({ asset, mediaShouldBePlaying, setCurrentTokenPlayingMedia }) {
    var _asset_chain;
    const { t } = (0,es.useTranslation)();
    const { isTestnetModeEnabled, gqlChains } = (0,useEnabledChains.useEnabledChains)();
    const trace = (0,TraceContext.useTrace)();
    const [isHovered, setIsHovered] = (0,react.useState)(false);
    const enabled = asset.chain && isTestnetModeEnabled ? gqlChains.includes(asset.chain) : asset.chain === types_and_hooks.Chain.Ethereum;
    const onPress = ()=>{
        var _asset_asset_contract;
        if (((_asset_asset_contract = asset.asset_contract) === null || _asset_asset_contract === void 0 ? void 0 : _asset_asset_contract.address) && asset.tokenId) {
            var _asset_chain;
            const chainName = ((_asset_chain = asset.chain) === null || _asset_chain === void 0 ? void 0 : _asset_chain.toLowerCase()) ?? "ethereum";
            window.open(`https://opensea.io/assets/${chainName}/${asset.asset_contract.address}/${asset.tokenId}`, "_blank", "noopener,noreferrer");
        }
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        gap: "8px",
        minHeight: "150px",
        alignItems: "center",
        justifyContent: "flex-start",
        width: "100%",
        onMouseEnter: ()=>setIsHovered(true),
        onMouseLeave: ()=>setIsHovered(false),
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseFollowTooltip */.CW, {
                placement: "bottom",
                size: Tooltip/* TooltipSize */.Oz.Max,
                disabled: enabled,
                text: t("nft.chainSupportComingSoon", {
                    chainName: (0,tsafe.capitalize)(((_asset_chain = asset.chain) === null || _asset_chain === void 0 ? void 0 : _asset_chain.toLowerCase()) ?? "L2")
                }),
                hideArrow: true,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NftCard, {
                    asset: asset,
                    hideDetails: true,
                    display: {
                        disabledInfo: true
                    },
                    isSelected: false,
                    isDisabled: !enabled,
                    onCardClick: onPress,
                    sendAnalyticsEvent: ()=>{
                        var _asset_collection, _asset_collection1;
                        return (0,send_web.sendAnalyticsEvent)(events.SharedEventName.ELEMENT_CLICKED, {
                            element: events.InterfaceElementName.MINI_PORTFOLIO_NFT_ITEM,
                            collection_name: (_asset_collection = asset.collection) === null || _asset_collection === void 0 ? void 0 : _asset_collection.name,
                            collection_address: (_asset_collection1 = asset.collection) === null || _asset_collection1 === void 0 ? void 0 : _asset_collection1.address,
                            token_id: asset.tokenId,
                            ...trace
                        });
                    },
                    mediaShouldBePlaying: mediaShouldBePlaying,
                    setCurrentTokenPlayingMedia: setCurrentTokenPlayingMedia,
                    testId: "mini-portfolio-nft"
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(NFTDetails, {
                asset: asset,
                isHovered: isHovered
            })
        ]
    });
}
function NFTDetails({ asset, isHovered }) {
    const { t } = (0,es.useTranslation)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body3",
                        mx: "$spacing2",
                        maxWidth: "calc(100% - 22px)",
                        "$platform-web": {
                            whiteSpace: "pre",
                            textOverflow: "ellipsis",
                            overflow: "hidden"
                        },
                        children: asset.asset_contract.name
                    }),
                    asset.collectionIsVerified && /*#__PURE__*/ (0,jsx_runtime.jsx)(Verified, {})
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: (0,esm/* concatClassName */.Ej)("" + (_cn3 + (isHovered ? _cn4 : _cn5))),
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        color: "$neutral2",
                        variant: "body4",
                        children: t("common.opensea.link")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(ExternalLink/* ExternalLink */.d, {
                        color: "$neutral2",
                        size: "$icon.12"
                    })
                ]
            })
        ]
    });
}
const BADGE_SIZE = "18px";
function Verified() {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        row: true,
        alignItems: "center",
        width: "unset",
        style: {
            flexShrink: 0
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(iconExports/* VerifiedIcon */.SA, {
            height: BADGE_SIZE,
            width: BADGE_SIZE
        })
    });
}

__webpack_require__(838755);

// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/constants.tsx
var constants = __webpack_require__(289134);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/hooks.ts
var hooks = __webpack_require__(501739);
// EXTERNAL MODULE: ../../node_modules/ethers/lib/utils.js
var utils = __webpack_require__(462333);
;// CONCATENATED MODULE: ./src/nft/utils/currency.ts

function wrapScientificNotation(value) {
    return parseFloat(value.toString()).toLocaleString("fullwide", {
        useGrouping: false
    }).replace(",", ".").replace(" ", "");
}

// EXTERNAL MODULE: ../../packages/uniswap/src/constants/misc.ts
var misc = __webpack_require__(272756);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/settings/hooks.ts
var settings_hooks = __webpack_require__(102086);
;// CONCATENATED MODULE: ./src/graphql/data/nft/NftBalance.ts







function useNftBalance({ ownerAddress, collectionFilters, assetsFilter, first, after, last, before, skip = false, chains }) {
    var _data_nftBalances_pageInfo, _data_nftBalances, _data, _data_nftBalances_pageInfo1, _data_nftBalances1, _data1, _data_nftBalances_edges, _data_nftBalances2, _data2, _data_nftBalances3, _data3, _filteredQueryAssets;
    const { data, loading, fetchMore } = (0,types_and_hooks.useNftBalanceQuery)({
        variables: {
            ownerAddress,
            filter: assetsFilter && assetsFilter.length > 0 ? {
                assets: assetsFilter
            } : {
                addresses: collectionFilters
            },
            chains,
            first,
            after,
            last,
            before
        },
        skip
    });
    const hideSpam = (0,settings_hooks.useHideSpamTokensSetting)();
    const hasNext = (_data = data) === null || _data === void 0 ? void 0 : (_data_nftBalances = _data.nftBalances) === null || _data_nftBalances === void 0 ? void 0 : (_data_nftBalances_pageInfo = _data_nftBalances.pageInfo) === null || _data_nftBalances_pageInfo === void 0 ? void 0 : _data_nftBalances_pageInfo.hasNextPage;
    const loadMore = (0,react.useCallback)(()=>{
        var _data_nftBalances_pageInfo, _data_nftBalances, _data;
        return fetchMore({
            variables: {
                after: (_data = data) === null || _data === void 0 ? void 0 : (_data_nftBalances = _data.nftBalances) === null || _data_nftBalances === void 0 ? void 0 : (_data_nftBalances_pageInfo = _data_nftBalances.pageInfo) === null || _data_nftBalances_pageInfo === void 0 ? void 0 : _data_nftBalances_pageInfo.endCursor
            }
        });
    }, [
        (_data1 = data) === null || _data1 === void 0 ? void 0 : (_data_nftBalances1 = _data1.nftBalances) === null || _data_nftBalances1 === void 0 ? void 0 : (_data_nftBalances_pageInfo1 = _data_nftBalances1.pageInfo) === null || _data_nftBalances_pageInfo1 === void 0 ? void 0 : _data_nftBalances_pageInfo1.endCursor,
        fetchMore
    ]);
    const filteredQueryAssets = hideSpam ? (_data2 = data) === null || _data2 === void 0 ? void 0 : (_data_nftBalances2 = _data2.nftBalances) === null || _data_nftBalances2 === void 0 ? void 0 : (_data_nftBalances_edges = _data_nftBalances2.edges) === null || _data_nftBalances_edges === void 0 ? void 0 : _data_nftBalances_edges.filter((queryAsset)=>{
        var _queryAsset;
        return !((_queryAsset = queryAsset) === null || _queryAsset === void 0 ? void 0 : _queryAsset.node.ownedAsset).isSpam;
    }) : (_data3 = data) === null || _data3 === void 0 ? void 0 : (_data_nftBalances3 = _data3.nftBalances) === null || _data_nftBalances3 === void 0 ? void 0 : _data_nftBalances3.edges;
    const walletAssets = (_filteredQueryAssets = filteredQueryAssets) === null || _filteredQueryAssets === void 0 ? void 0 : _filteredQueryAssets.map((queryAsset)=>{
        var _queryAsset, _asset_listings_edges_, _asset_listings, _asset, _asset1, _asset_image, _asset2, _asset_smallImage, _asset3, _asset_listings_edges, _asset_listings1, _asset4, _asset5, _asset6, _asset7, _asset8, _asset_collection_nftContracts_, _asset_collection_nftContracts, _asset_collection, _asset9, _asset_collection_nftContracts_1, _asset_collection_nftContracts1, _asset_collection1, _asset10, _asset_collection2, _asset11, _asset12, _asset_collection_image, _asset_collection3, _asset13, _queryAsset_node_listingFees_, _queryAsset_node_listingFees, _queryAsset_node, _queryAsset1, _asset_collection4, _asset_collection5, _asset_collection_image1, _asset_collection6, _asset_collection7, _asset_collection8, _asset_collection9, _asset14, _queryAsset_node_lastPrice, _asset_collection_markets__floorPrice, _asset_collection_markets_, _asset_collection_markets, _asset_collection10, _asset15, _queryAsset_node_listingFees_1, _queryAsset_node_listingFees1, _queryAsset_node1, _queryAsset2, _asset_listings_edges__node_createdAt, _asset_listings_edges__node, _asset_listings_edges_1, _asset_listings_edges1, _asset_listings2, _asset16, _queryAsset_node_lastPrice_timestamp, _queryAsset_node_lastPrice1, _asset_listings3, _asset17, _asset_listings_edges__node_price, _asset_listings_edges__node1, _asset_listings_edges_2, _asset_listings_edges2, _asset_listings4, _asset18;
        const asset = (_queryAsset = queryAsset) === null || _queryAsset === void 0 ? void 0 : _queryAsset.node.ownedAsset;
        const ethPrice = (0,utils.parseEther)(wrapScientificNotation(((_asset = asset) === null || _asset === void 0 ? void 0 : (_asset_listings = _asset.listings) === null || _asset_listings === void 0 ? void 0 : (_asset_listings_edges_ = _asset_listings.edges[0]) === null || _asset_listings_edges_ === void 0 ? void 0 : _asset_listings_edges_.node.price.value) ?? 0)).toString();
        return {
            id: (_asset1 = asset) === null || _asset1 === void 0 ? void 0 : _asset1.id,
            imageUrl: (_asset2 = asset) === null || _asset2 === void 0 ? void 0 : (_asset_image = _asset2.image) === null || _asset_image === void 0 ? void 0 : _asset_image.url,
            smallImageUrl: (_asset3 = asset) === null || _asset3 === void 0 ? void 0 : (_asset_smallImage = _asset3.smallImage) === null || _asset_smallImage === void 0 ? void 0 : _asset_smallImage.url,
            notForSale: ((_asset4 = asset) === null || _asset4 === void 0 ? void 0 : (_asset_listings1 = _asset4.listings) === null || _asset_listings1 === void 0 ? void 0 : (_asset_listings_edges = _asset_listings1.edges) === null || _asset_listings_edges === void 0 ? void 0 : _asset_listings_edges.length) === 0,
            animationUrl: (_asset5 = asset) === null || _asset5 === void 0 ? void 0 : _asset5.animationUrl,
            susFlag: (_asset6 = asset) === null || _asset6 === void 0 ? void 0 : _asset6.suspiciousFlag,
            priceInfo: {
                ETHPrice: ethPrice,
                baseAsset: "ETH",
                baseDecimals: "18",
                basePrice: ethPrice
            },
            name: (_asset7 = asset) === null || _asset7 === void 0 ? void 0 : _asset7.name,
            tokenId: (_asset8 = asset) === null || _asset8 === void 0 ? void 0 : _asset8.tokenId,
            asset_contract: {
                address: (_asset9 = asset) === null || _asset9 === void 0 ? void 0 : (_asset_collection = _asset9.collection) === null || _asset_collection === void 0 ? void 0 : (_asset_collection_nftContracts = _asset_collection.nftContracts) === null || _asset_collection_nftContracts === void 0 ? void 0 : (_asset_collection_nftContracts_ = _asset_collection_nftContracts[0]) === null || _asset_collection_nftContracts_ === void 0 ? void 0 : _asset_collection_nftContracts_.address,
                tokenType: (_asset10 = asset) === null || _asset10 === void 0 ? void 0 : (_asset_collection1 = _asset10.collection) === null || _asset_collection1 === void 0 ? void 0 : (_asset_collection_nftContracts1 = _asset_collection1.nftContracts) === null || _asset_collection_nftContracts1 === void 0 ? void 0 : (_asset_collection_nftContracts_1 = _asset_collection_nftContracts1[0]) === null || _asset_collection_nftContracts_1 === void 0 ? void 0 : _asset_collection_nftContracts_1.standard,
                name: (_asset11 = asset) === null || _asset11 === void 0 ? void 0 : (_asset_collection2 = _asset11.collection) === null || _asset_collection2 === void 0 ? void 0 : _asset_collection2.name,
                description: (_asset12 = asset) === null || _asset12 === void 0 ? void 0 : _asset12.description,
                image_url: (_asset13 = asset) === null || _asset13 === void 0 ? void 0 : (_asset_collection3 = _asset13.collection) === null || _asset_collection3 === void 0 ? void 0 : (_asset_collection_image = _asset_collection3.image) === null || _asset_collection_image === void 0 ? void 0 : _asset_collection_image.url,
                payout_address: (_queryAsset1 = queryAsset) === null || _queryAsset1 === void 0 ? void 0 : (_queryAsset_node = _queryAsset1.node) === null || _queryAsset_node === void 0 ? void 0 : (_queryAsset_node_listingFees = _queryAsset_node.listingFees) === null || _queryAsset_node_listingFees === void 0 ? void 0 : (_queryAsset_node_listingFees_ = _queryAsset_node_listingFees[0]) === null || _queryAsset_node_listingFees_ === void 0 ? void 0 : _queryAsset_node_listingFees_.payoutAddress
            },
            collection: {
                name: (_asset_collection4 = asset.collection) === null || _asset_collection4 === void 0 ? void 0 : _asset_collection4.name,
                isVerified: (_asset_collection5 = asset.collection) === null || _asset_collection5 === void 0 ? void 0 : _asset_collection5.isVerified,
                imageUrl: (_asset_collection6 = asset.collection) === null || _asset_collection6 === void 0 ? void 0 : (_asset_collection_image1 = _asset_collection6.image) === null || _asset_collection_image1 === void 0 ? void 0 : _asset_collection_image1.url,
                twitterUrl: ((_asset_collection7 = asset.collection) === null || _asset_collection7 === void 0 ? void 0 : _asset_collection7.twitterName) ? `@${(_asset_collection8 = asset.collection) === null || _asset_collection8 === void 0 ? void 0 : _asset_collection8.twitterName}` : void 0
            },
            collectionIsVerified: (_asset14 = asset) === null || _asset14 === void 0 ? void 0 : (_asset_collection9 = _asset14.collection) === null || _asset_collection9 === void 0 ? void 0 : _asset_collection9.isVerified,
            lastPrice: (_queryAsset_node_lastPrice = queryAsset.node.lastPrice) === null || _queryAsset_node_lastPrice === void 0 ? void 0 : _queryAsset_node_lastPrice.value,
            floorPrice: (_asset15 = asset) === null || _asset15 === void 0 ? void 0 : (_asset_collection10 = _asset15.collection) === null || _asset_collection10 === void 0 ? void 0 : (_asset_collection_markets = _asset_collection10.markets) === null || _asset_collection_markets === void 0 ? void 0 : (_asset_collection_markets_ = _asset_collection_markets[0]) === null || _asset_collection_markets_ === void 0 ? void 0 : (_asset_collection_markets__floorPrice = _asset_collection_markets_.floorPrice) === null || _asset_collection_markets__floorPrice === void 0 ? void 0 : _asset_collection_markets__floorPrice.value,
            basisPoints: ((_queryAsset2 = queryAsset) === null || _queryAsset2 === void 0 ? void 0 : (_queryAsset_node1 = _queryAsset2.node) === null || _queryAsset_node1 === void 0 ? void 0 : (_queryAsset_node_listingFees1 = _queryAsset_node1.listingFees) === null || _queryAsset_node_listingFees1 === void 0 ? void 0 : (_queryAsset_node_listingFees_1 = _queryAsset_node_listingFees1[0]) === null || _queryAsset_node_listingFees_1 === void 0 ? void 0 : _queryAsset_node_listingFees_1.basisPoints) ?? 0 / misc.BIPS_BASE,
            listing_date: (_asset16 = asset) === null || _asset16 === void 0 ? void 0 : (_asset_listings2 = _asset16.listings) === null || _asset_listings2 === void 0 ? void 0 : (_asset_listings_edges1 = _asset_listings2.edges) === null || _asset_listings_edges1 === void 0 ? void 0 : (_asset_listings_edges_1 = _asset_listings_edges1[0]) === null || _asset_listings_edges_1 === void 0 ? void 0 : (_asset_listings_edges__node = _asset_listings_edges_1.node) === null || _asset_listings_edges__node === void 0 ? void 0 : (_asset_listings_edges__node_createdAt = _asset_listings_edges__node.createdAt) === null || _asset_listings_edges__node_createdAt === void 0 ? void 0 : _asset_listings_edges__node_createdAt.toString(),
            date_acquired: (_queryAsset_node_lastPrice1 = queryAsset.node.lastPrice) === null || _queryAsset_node_lastPrice1 === void 0 ? void 0 : (_queryAsset_node_lastPrice_timestamp = _queryAsset_node_lastPrice1.timestamp) === null || _queryAsset_node_lastPrice_timestamp === void 0 ? void 0 : _queryAsset_node_lastPrice_timestamp.toString(),
            sellOrders: (_asset17 = asset) === null || _asset17 === void 0 ? void 0 : (_asset_listings3 = _asset17.listings) === null || _asset_listings3 === void 0 ? void 0 : _asset_listings3.edges.map((edge)=>edge.node),
            floor_sell_order_price: (_asset18 = asset) === null || _asset18 === void 0 ? void 0 : (_asset_listings4 = _asset18.listings) === null || _asset_listings4 === void 0 ? void 0 : (_asset_listings_edges2 = _asset_listings4.edges) === null || _asset_listings_edges2 === void 0 ? void 0 : (_asset_listings_edges_2 = _asset_listings_edges2[0]) === null || _asset_listings_edges_2 === void 0 ? void 0 : (_asset_listings_edges__node1 = _asset_listings_edges_2.node) === null || _asset_listings_edges__node1 === void 0 ? void 0 : (_asset_listings_edges__node_price = _asset_listings_edges__node1.price) === null || _asset_listings_edges__node_price === void 0 ? void 0 : _asset_listings_edges__node_price.value,
            chain: asset.chain
        };
    });
    return (0,react.useMemo)(()=>({
            walletAssets,
            hasNext: hasNext ?? false,
            loadMore,
            loading
        }), [
        hasNext,
        loadMore,
        loading,
        walletAssets
    ]);
}

;// CONCATENATED MODULE: ./src/assets/images/sizingImage.png
const sizingImage_namespaceObject = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPoAAAD6CAIAAAAHjs1qAAABhWlDQ1BJQ0MgcHJvZmlsZQAAKJF9kT1Iw1AUhU9bpSoVB4tIcchQnSyIiuimVShChVArtOpg8tI/aNKQpLg4Cq4FB38Wqw4uzro6uAqC4A+Io5OToouUeF9SaBHjhcf7OO+ew3v3Af56malmxxigapaRSsSFTHZVCL6iGxEMwIcZiZn6nCgm4Vlf99RHdRfjWd59f1avkjMZ4BOIZ5luWMQbxFObls55nzjMipJCfE48atAFiR+5Lrv8xrngsJ9nho10ap44TCwU2lhuY1Y0VOJJ4qiiapTvz7iscN7irJarrHlP/sJQTltZ5jqtISSwiCWIECCjihLKsBCjXSPFRIrO4x7+iOMXySWTqwRGjgVUoEJy/OB/8Hu2Zn5i3E0KxYHOF9v+GAaCu0CjZtvfx7bdOAECz8CV1vJX6sD0J+m1lhY9Avq2gYvrlibvAZc7wOCTLhmSIwVo+fN54P2MvikL9N8CPWvu3JrnOH0A0jSr5A1wcAiMFCh73ePdXe1z+7enOb8fjpJysoP8VEAAAAAJcEhZcwAALiMAAC4jAXilP3YAAAAHdElNRQfmCRoWAwwETUefAAAAGXRFWHRDb21tZW50AENyZWF0ZWQgd2l0aCBHSU1QV4EOFwAAAetJREFUeNrt0gENAAAIwzDAv+fjA1oJyzpJwQ8jAXYHu4Pdwe5gd7A72B3sDnYHu4PdsTvYHewOdge7g93B7mB3sDvYHeyO3cHuYHewO9gd7A52B7uD3cHuYHfsDnYHu4Pdwe5gd7A72B3sDnYHu2N3sDvYHewOdge7g93B7mB3sDvYHeyO3cHuYHewO9gd7A52B7uD3cHuYHfsDnYHu4Pdwe5gd7A72B3sDnYHu2N3sDvYHewOdge7g93B7mB3sDvYHbuD3cHuYHewO9gd7A52B7uD3cHu2B3sDnYHu4Pdwe5gd7A72B3sDnYHu2N3sDvYHewOdge7g93B7mB3sDvYHbuD3cHuYHewO9gd7A52B7uD3cHu2B3sDnYHu4Pdwe5gd7A72B3sDnbH7mB3sDvYHewOdge7g93B7mB3sDvYHbuD3cHuYHewO9gd7A52B7uD3cHu2B3sDnYHu4Pdwe5gd7A72B3sDnbH7mB3sDvYHewOdge7g93B7mB3sDt2B7uD3cHuYHewO9gd7A52B7uD3bE72B3sDnYHu4Pdwe5gd7A72B3sDnbH7mB3sDvYHewOdge7g93B7mB3sDt2B7uD3cHuYHewO9gd7A52B7uD3bE72B3sDnYHu4Pdwe5gd7A72B3sjt3B7nDLAlFnBPHmq82kAAAAAElFTkSuQmCC";
// EXTERNAL MODULE: ../../node_modules/@tamagui/image/dist/esm/Image.mjs
var Image = __webpack_require__(711728);
// EXTERNAL MODULE: ../../packages/ui/src/loading/Shine.web.tsx
var Shine_web = __webpack_require__(127906);
;// CONCATENATED MODULE: ./src/nft/components/collection/CollectionAssetLoading.tsx


const CollectionAssetLoading_cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _height-16px _width-80px ";
const CollectionAssetLoading_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _height-12px _width-120px ";
const CollectionAssetLoading_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _mt-t-space-spa1360334080 _pl-t-space-spa1360334080 _pr-t-space-spa1360334080 ";
const CollectionAssetLoading_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _height-10037 _width-10037 ";
const CollectionAssetLoading_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pb-t-space-pad1331704929 _backgroundColor-surface2 ";


const ASSET_PAGE_SIZE = 25;
const CollectionAssetLoading = ({ height })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: CollectionAssetLoading_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                width: "100%",
                height: height ?? 200,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: CollectionAssetLoading_cn2
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Image/* Image */.E, {
                        width: "100%",
                        opacity: 0,
                        src: sizingImage_namespaceObject
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: CollectionAssetLoading_cn3,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Shine_web/* Shine */.Z, {
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: CollectionAssetLoading_cn4
                    })
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: CollectionAssetLoading_cn3,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Shine_web/* Shine */.Z, {
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: CollectionAssetLoading_cn5
                    })
                })
            })
        ]
    });
};
const LoadingAssets = ({ count, height })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {
        children: Array.from(Array(count ?? ASSET_PAGE_SIZE), (_, index)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(CollectionAssetLoading, {
                height: height
            }, index))
    });
__webpack_require__(264119);

// EXTERNAL MODULE: ./src/nft/components/profile/view/EmptyWalletContent.tsx
var EmptyWalletContent = __webpack_require__(953092);
;// CONCATENATED MODULE: ../../node_modules/react-infinite-scroll-component/dist/index.es.js

/*! *****************************************************************************
Copyright (c) Microsoft Corporation. All rights reserved.
Licensed under the Apache License, Version 2.0 (the "License"); you may not use
this file except in compliance with the License. You may obtain a copy of the
License at http://www.apache.org/licenses/LICENSE-2.0

THIS CODE IS PROVIDED ON AN *AS IS* BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
KIND, EITHER EXPRESS OR IMPLIED, INCLUDING WITHOUT LIMITATION ANY IMPLIED
WARRANTIES OR CONDITIONS OF TITLE, FITNESS FOR A PARTICULAR PURPOSE,
MERCHANTABLITY OR NON-INFRINGEMENT.

See the Apache Version 2.0 License for specific language governing permissions
and limitations under the License.
***************************************************************************** */var extendStatics=function(d,b){return extendStatics=Object.setPrototypeOf||{__proto__:[]}instanceof Array&&function(d,b){d.__proto__=b}||function(d,b){for(var p in b)b.hasOwnProperty(p)&&(d[p]=b[p])},extendStatics(d,b)};function __extends(d,b){function __(){this.constructor=d}extendStatics(d,b),d.prototype=null===b?Object.create(b):(__.prototype=b.prototype,new __)}var __assign=function(){return __assign=Object.assign||function(t){for(var s,i=1,n=arguments.length;i<n;i++)for(var p in s=arguments[i])Object.prototype.hasOwnProperty.call(s,p)&&(t[p]=s[p]);return t},__assign.apply(this,arguments)};function throttle(delay,noTrailing,callback,debounceMode){var timeoutID,cancelled=!1,lastExec=0;function clearExistingTimeout(){timeoutID&&clearTimeout(timeoutID)}function wrapper(){var self=this,elapsed=Date.now()-lastExec,args=arguments;function exec(){lastExec=Date.now(),callback.apply(self,args)}cancelled||(debounceMode&&!timeoutID&&exec(),clearExistingTimeout(),void 0===debounceMode&&elapsed>delay?exec():!0!==noTrailing&&(timeoutID=setTimeout(debounceMode?function(){timeoutID=void 0}:exec,void 0===debounceMode?delay-elapsed:delay)))}return"boolean"!=typeof noTrailing&&(debounceMode=callback,callback=noTrailing,noTrailing=void 0),wrapper.cancel=function(){clearExistingTimeout(),cancelled=!0},wrapper}var ThresholdUnits={Pixel:"Pixel",Percent:"Percent"},defaultThreshold={unit:ThresholdUnits.Percent,value:.8};function parseThreshold(scrollThreshold){return"number"==typeof scrollThreshold?{unit:ThresholdUnits.Percent,value:100*scrollThreshold}:"string"==typeof scrollThreshold?scrollThreshold.match(/^(\d*(\.\d+)?)px$/)?{unit:ThresholdUnits.Pixel,value:parseFloat(scrollThreshold)}:scrollThreshold.match(/^(\d*(\.\d+)?)%$/)?{unit:ThresholdUnits.Percent,value:parseFloat(scrollThreshold)}:(console.warn('scrollThreshold format is invalid. Valid formats: "120px", "50%"...'),defaultThreshold):(console.warn("scrollThreshold should be string or number"),defaultThreshold)}var InfiniteScroll=function(_super){function InfiniteScroll(props){var _this=_super.call(this,props)||this;return _this.lastScrollTop=0,_this.actionTriggered=!1,_this.startY=0,_this.currentY=0,_this.dragging=!1,_this.maxPullDownDistance=0,_this.getScrollableTarget=function(){return _this.props.scrollableTarget instanceof HTMLElement?_this.props.scrollableTarget:"string"==typeof _this.props.scrollableTarget?document.getElementById(_this.props.scrollableTarget):(null===_this.props.scrollableTarget&&console.warn("You are trying to pass scrollableTarget but it is null. This might\n        happen because the element may not have been added to DOM yet.\n        See https://github.com/ankeetmaini/react-infinite-scroll-component/issues/59 for more info.\n      "),null)},_this.onStart=function(evt){_this.lastScrollTop||(_this.dragging=!0,evt instanceof MouseEvent?_this.startY=evt.pageY:evt instanceof TouchEvent&&(_this.startY=evt.touches[0].pageY),_this.currentY=_this.startY,_this._infScroll&&(_this._infScroll.style.willChange="transform",_this._infScroll.style.transition="transform 0.2s cubic-bezier(0,0,0.31,1)"))},_this.onMove=function(evt){_this.dragging&&(evt instanceof MouseEvent?_this.currentY=evt.pageY:evt instanceof TouchEvent&&(_this.currentY=evt.touches[0].pageY),_this.currentY<_this.startY||(_this.currentY-_this.startY>=Number(_this.props.pullDownToRefreshThreshold)&&_this.setState({pullToRefreshThresholdBreached:!0}),_this.currentY-_this.startY>1.5*_this.maxPullDownDistance||_this._infScroll&&(_this._infScroll.style.overflow="visible",_this._infScroll.style.transform="translate3d(0px, "+(_this.currentY-_this.startY)+"px, 0px)")))},_this.onEnd=function(){_this.startY=0,_this.currentY=0,_this.dragging=!1,_this.state.pullToRefreshThresholdBreached&&(_this.props.refreshFunction&&_this.props.refreshFunction(),_this.setState({pullToRefreshThresholdBreached:!1})),requestAnimationFrame((function(){_this._infScroll&&(_this._infScroll.style.overflow="auto",_this._infScroll.style.transform="none",_this._infScroll.style.willChange="unset")}))},_this.onScrollListener=function(event){"function"==typeof _this.props.onScroll&&setTimeout((function(){return _this.props.onScroll&&_this.props.onScroll(event)}),0);var target=_this.props.height||_this._scrollableNode?event.target:document.documentElement.scrollTop?document.documentElement:document.body;_this.actionTriggered||((_this.props.inverse?_this.isElementAtTop(target,_this.props.scrollThreshold):_this.isElementAtBottom(target,_this.props.scrollThreshold))&&_this.props.hasMore&&(_this.actionTriggered=!0,_this.setState({showLoader:!0}),_this.props.next&&_this.props.next()),_this.lastScrollTop=target.scrollTop)},_this.state={showLoader:!1,pullToRefreshThresholdBreached:!1,prevDataLength:props.dataLength},_this.throttledOnScrollListener=throttle(150,_this.onScrollListener).bind(_this),_this.onStart=_this.onStart.bind(_this),_this.onMove=_this.onMove.bind(_this),_this.onEnd=_this.onEnd.bind(_this),_this}return __extends(InfiniteScroll,_super),InfiniteScroll.prototype.componentDidMount=function(){if(void 0===this.props.dataLength)throw new Error('mandatory prop "dataLength" is missing. The prop is needed when loading more content. Check README.md for usage');if(this._scrollableNode=this.getScrollableTarget(),this.el=this.props.height?this._infScroll:this._scrollableNode||window,this.el&&this.el.addEventListener("scroll",this.throttledOnScrollListener),"number"==typeof this.props.initialScrollY&&this.el&&this.el instanceof HTMLElement&&this.el.scrollHeight>this.props.initialScrollY&&this.el.scrollTo(0,this.props.initialScrollY),this.props.pullDownToRefresh&&this.el&&(this.el.addEventListener("touchstart",this.onStart),this.el.addEventListener("touchmove",this.onMove),this.el.addEventListener("touchend",this.onEnd),this.el.addEventListener("mousedown",this.onStart),this.el.addEventListener("mousemove",this.onMove),this.el.addEventListener("mouseup",this.onEnd),this.maxPullDownDistance=this._pullDown&&this._pullDown.firstChild&&this._pullDown.firstChild.getBoundingClientRect().height||0,this.forceUpdate(),"function"!=typeof this.props.refreshFunction))throw new Error('Mandatory prop "refreshFunction" missing.\n          Pull Down To Refresh functionality will not work\n          as expected. Check README.md for usage\'')},InfiniteScroll.prototype.componentWillUnmount=function(){this.el&&(this.el.removeEventListener("scroll",this.throttledOnScrollListener),this.props.pullDownToRefresh&&(this.el.removeEventListener("touchstart",this.onStart),this.el.removeEventListener("touchmove",this.onMove),this.el.removeEventListener("touchend",this.onEnd),this.el.removeEventListener("mousedown",this.onStart),this.el.removeEventListener("mousemove",this.onMove),this.el.removeEventListener("mouseup",this.onEnd)))},InfiniteScroll.prototype.componentDidUpdate=function(prevProps){this.props.dataLength!==prevProps.dataLength&&(this.actionTriggered=!1,this.setState({showLoader:!1}))},InfiniteScroll.getDerivedStateFromProps=function(nextProps,prevState){return nextProps.dataLength!==prevState.prevDataLength?__assign(__assign({},prevState),{prevDataLength:nextProps.dataLength}):null},InfiniteScroll.prototype.isElementAtTop=function(target,scrollThreshold){void 0===scrollThreshold&&(scrollThreshold=.8);var clientHeight=target===document.body||target===document.documentElement?window.screen.availHeight:target.clientHeight,threshold=parseThreshold(scrollThreshold);return threshold.unit===ThresholdUnits.Pixel?target.scrollTop<=threshold.value+clientHeight-target.scrollHeight+1:target.scrollTop<=threshold.value/100+clientHeight-target.scrollHeight+1},InfiniteScroll.prototype.isElementAtBottom=function(target,scrollThreshold){void 0===scrollThreshold&&(scrollThreshold=.8);var clientHeight=target===document.body||target===document.documentElement?window.screen.availHeight:target.clientHeight,threshold=parseThreshold(scrollThreshold);return threshold.unit===ThresholdUnits.Pixel?target.scrollTop+clientHeight>=target.scrollHeight-threshold.value:target.scrollTop+clientHeight>=threshold.value/100*target.scrollHeight},InfiniteScroll.prototype.render=function(){var _this=this,style=__assign({height:this.props.height||"auto",overflow:"auto",WebkitOverflowScrolling:"touch"},this.props.style),hasChildren=this.props.hasChildren||!!(this.props.children&&this.props.children instanceof Array&&this.props.children.length),outerDivStyle=this.props.pullDownToRefresh&&this.props.height?{overflow:"auto"}:{};return react.createElement("div",{style:outerDivStyle,className:"infinite-scroll-component__outerdiv"},react.createElement("div",{className:"infinite-scroll-component "+(this.props.className||""),ref:function(infScroll){return _this._infScroll=infScroll},style:style},this.props.pullDownToRefresh&&react.createElement("div",{style:{position:"relative"},ref:function(pullDown){return _this._pullDown=pullDown}},react.createElement("div",{style:{position:"absolute",left:0,right:0,top:-1*this.maxPullDownDistance}},this.state.pullToRefreshThresholdBreached?this.props.releaseToRefreshContent:this.props.pullDownToRefreshContent)),this.props.children,!this.state.showLoader&&!hasChildren&&this.props.hasMore&&this.props.loader,this.state.showLoader&&this.props.hasMore&&this.props.loader,!this.props.hasMore&&this.props.endMessage))},InfiniteScroll}(react.Component);/* harmony default export */ const index_es = (InfiniteScroll);
// EXTERNAL MODULE: ../../node_modules/@tamagui/core/dist/esm/index.mjs + 18 modules
var dist_esm = __webpack_require__(968781);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ./src/components/Logo/ChainLogo.tsx
var ChainLogo = __webpack_require__(653619);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var chains_utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/NFTs/NftChainSelector.tsx


const NftChainSelector_cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _pr-t-space-spa94665593 _pl-t-space-spa94665593 _pt-t-space-spa94665589 _pb-t-space-spa94665589 ";
const NftChainSelector_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665589 ";
const NftChainSelector_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-spa94665593 ";
const NftChainSelector_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const NftChainSelector_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665593 _pr-t-space-spa1360334076 _pl-t-space-spa1360334076 _pt-t-space-spa94665593 _pb-t-space-spa94665593 _borderBottomWidth-1px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderBottomStyle-solid ";








function NftChainSelector({ selectedChains, onChainsChange }) {
    var _chainInfo;
    const { chains: enabledChains, isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const [isOpen, setIsOpen] = (0,react.useState)(false);
    const availableChains = enabledChains.filter((chainId)=>(0,chains_utils.isBackendSupportedChainId)(chainId)).filter((chainId)=>isTestnetModeEnabled || !(0,chains_utils.isTestnetChain)(chainId)).map((chainId)=>(0,chains_utils.toGraphQLChain)(chainId)).filter((chain)=>chain !== null);
    const toggleChain = (0,react.useCallback)((chain)=>{
        const isSelected = selectedChains.includes(chain);
        if (isSelected) {
            if (selectedChains.length > 1) {
                onChainsChange(selectedChains.filter((c)=>c !== chain));
            }
        } else {
            onChainsChange([
                ...selectedChains,
                chain
            ]);
        }
    }, [
        selectedChains,
        onChainsChange
    ]);
    const selectAll = (0,react.useCallback)(()=>{
        onChainsChange(availableChains);
    }, [
        availableChains,
        onChainsChange
    ]);
    const firstSelectedChainId = (0,react.useMemo)(()=>{
        if (selectedChains.length === 0) {
            return null;
        }
        return (0,chains_utils.fromGraphQLChain)(selectedChains[0]);
    }, [
        selectedChains
    ]);
    const chainInfo = firstSelectedChainId ? (0,chains_chainInfo.getChainInfo)(firstSelectedChainId) : null;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: NftChainSelector_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                onPress: ()=>setIsOpen(!isOpen),
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: NftChainSelector_cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: NftChainSelector_cn3,
                            children: [
                                firstSelectedChainId && /*#__PURE__*/ (0,jsx_runtime.jsx)(ChainLogo/* ChainLogo */.E, {
                                    chainId: firstSelectedChainId,
                                    size: 20
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body2",
                                    children: selectedChains.length === 1 ? (_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.label : selectedChains.length === availableChains.length ? "All Chains" : `${selectedChains.length} Chains`
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: isOpen ? "▼" : "▶"
                        })
                    ]
                })
            }),
            isOpen && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: NftChainSelector_cn4,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: NftChainSelector_cn5,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: "Select chains to filter NFTs"
                            }),
                            selectedChains.length < availableChains.length && /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                                onPress: selectAll,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$accent1",
                                    children: "Select All"
                                })
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        flexDirection: "column",
                        gap: "$spacing2",
                        maxHeight: "200px",
                        style: {
                            overflowY: "auto"
                        },
                        children: availableChains.map((chain)=>{
                            var _chainInfo2;
                            const chainId = (0,chains_utils.fromGraphQLChain)(chain);
                            if (!chainId) {
                                return null;
                            }
                            const chainInfo2 = (0,chains_chainInfo.getChainInfo)(chainId);
                            const isSelected = selectedChains.includes(chain);
                            return /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                                onPress: ()=>toggleChain(chain),
                                backgroundColor: isSelected ? "$accent2" : "transparent",
                                px: "$spacing12",
                                py: "$spacing8",
                                borderRadius: "$rounded8",
                                hoverStyle: {
                                    backgroundColor: "$accent2"
                                },
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: NftChainSelector_cn2,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: NftChainSelector_cn3,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(ChainLogo/* ChainLogo */.E, {
                                                    chainId: chainId,
                                                    size: 16
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    children: (_chainInfo2 = chainInfo2) === null || _chainInfo2 === void 0 ? void 0 : _chainInfo2.label
                                                })
                                            ]
                                        }),
                                        isSelected && /*#__PURE__*/ (0,jsx_runtime.jsx)(check/* default */.Z, {
                                            size: 16
                                        })
                                    ]
                                })
                            }, chain);
                        })
                    })
                ]
            })
        ]
    });
}
__webpack_require__(925994);

;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/NFTs/NFTTab.tsx


const NFTTab_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mb-t-space-spa94665593 ";












const AssetsContainer = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(dist_esm/* View */.G7, {
        "$platform-web": {
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)"
        },
        m: "$spacing16",
        gap: "$gap12",
        children: children
    });
};
function NFTs({ account }) {
    var _walletAssets, _walletAssets1, _walletAssets2, _walletAssets3;
    const accountDrawer = (0,hooks/* useAccountDrawer */.Q)();
    const { gqlChains, isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const defaultChains = (0,react.useMemo)(()=>isTestnetModeEnabled ? gqlChains : [
            types_and_hooks.Chain.Ethereum,
            types_and_hooks.Chain.Zora
        ], [
        isTestnetModeEnabled,
        gqlChains
    ]);
    const [selectedChains, setSelectedChains] = (0,react.useState)(defaultChains);
    const [currentTokenPlayingMedia, setCurrentTokenPlayingMedia] = (0,react.useState)();
    const { walletAssets, loading, hasNext, loadMore } = useNftBalance({
        ownerAddress: account,
        first: constants/* DEFAULT_NFT_QUERY_AMOUNT */.Qv,
        skip: !accountDrawer.isOpen,
        chains: selectedChains
    });
    if (loading && !walletAssets) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(AssetsContainer, {
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingAssets, {
                count: 2
            })
        });
    }
    if (!walletAssets || ((_walletAssets = walletAssets) === null || _walletAssets === void 0 ? void 0 : _walletAssets.length) === 0) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(EmptyWalletContent/* EmptyWalletModule */.f, {
            onNavigateClick: accountDrawer.close
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: NFTTab_cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NftChainSelector, {
                    selectedChains: selectedChains,
                    onChainsChange: setSelectedChains
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(index_es, {
                next: loadMore,
                hasMore: hasNext ?? false,
                loader: Boolean(hasNext && ((_walletAssets1 = walletAssets) === null || _walletAssets1 === void 0 ? void 0 : _walletAssets1.length)) && /*#__PURE__*/ (0,jsx_runtime.jsx)(AssetsContainer, {
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingAssets, {
                        count: 2
                    })
                }),
                dataLength: ((_walletAssets2 = walletAssets) === null || _walletAssets2 === void 0 ? void 0 : _walletAssets2.length) ?? 0,
                style: {
                    overflow: "unset"
                },
                scrollableTarget: "wallet-dropdown-scroll-wrapper",
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(AssetsContainer, {
                    children: ((_walletAssets3 = walletAssets) === null || _walletAssets3 === void 0 ? void 0 : _walletAssets3.length) ? walletAssets.map((asset, index)=>{
                        return /*#__PURE__*/ (0,jsx_runtime.jsx)(NFT, {
                            setCurrentTokenPlayingMedia: setCurrentTokenPlayingMedia,
                            mediaShouldBePlaying: currentTokenPlayingMedia === asset.tokenId,
                            asset: asset
                        }, index);
                    }) : null
                })
            })
        ]
    });
}
__webpack_require__(964810);


/***/ }),

/***/ 953092:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   f: () => (/* binding */ EmptyWalletModule)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(706419);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(656894);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);


const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _mt-t-space-spa1360334051 _gap-t-space-spa1360334080 _flexDirection-column _alignItems-stretch ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _height-10037 _width-10037 _pr-t-space-spa1360334080 _pl-t-space-spa1360334080  _pt-_sm_t-space-spa94665593";






const EMPTY_WALLET_CONTENT = {
    nft: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nfts.noneYet"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.buyTransferNFTToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.explore"
        }),
        urlPath: "/nfts",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyNftsIcon */ .js, {})
    },
    token: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "tokens.selector.empty.title"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.buyTransferTokensToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "common.exploreTokens"
        }),
        urlPath: "/tokens",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyTokensIcon */ .sD, {})
    },
    activity: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "common.noActivity"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.willAppearHere"
        }),
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyActivityIcon */ .pW, {})
    },
    pool: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.noPools"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "pool.openToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "pool.newPosition.plus"
        }),
        urlPath: "/pool",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyPoolsIcon */ .LT, {})
    }
};
const EmptyWalletModule = ({ type = "nft", onNavigateClick, tokenEmptyActions })=>{
    const navigate = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_4__/* .useNavigate */ .s0)();
    const content = EMPTY_WALLET_CONTENT[type];
    const actionButtonClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((path)=>{
        var _onNavigateClick;
        (_onNavigateClick = onNavigateClick) === null || _onNavigateClick === void 0 ? void 0 : _onNavigateClick();
        navigate(path);
    }, [
        navigate,
        onNavigateClick
    ]);
    const showTokenActions = type === "token" && tokenEmptyActions != null;
    const primaryClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>actionButtonClick(showTokenActions ? tokenEmptyActions.primary.path : content.urlPath ?? ""), [
        showTokenActions,
        tokenEmptyActions,
        content.urlPath,
        actionButtonClick
    ]);
    const secondaryClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>showTokenActions ? actionButtonClick(tokenEmptyActions.secondary.path) : void 0, [
        showTokenActions,
        tokenEmptyActions,
        actionButtonClick
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            content.icon,
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__.Text, {
                variant: "subheading2",
                textAlign: "center",
                mt: "$spacing12",
                children: content.title
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__.Text, {
                variant: "body3",
                textAlign: "center",
                mt: "$spacing8",
                color: "$neutral2",
                children: content.subtitle
            }),
            (content.actionText || showTokenActions) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn2,
                children: showTokenActions ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                            testID: "empty-wallet-buy-crypto-button",
                            variant: "branded",
                            onPress: primaryClick,
                            children: tokenEmptyActions.primary.label
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                            testID: "empty-wallet-explore-tokens-button",
                            emphasis: "secondary",
                            onPress: secondaryClick,
                            children: tokenEmptyActions.secondary.label
                        })
                    ]
                }) : content.urlPath && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                    testID: "nft-explore-nfts-button",
                    variant: "branded",
                    onPress: primaryClick,
                    children: content.actionText
                })
            })
        ]
    });
};
__webpack_require__(57433);


/***/ }),

/***/ 706419:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LT: () => (/* binding */ EmptyPoolsIcon),
/* harmony export */   js: () => (/* binding */ EmptyNftsIcon),
/* harmony export */   pW: () => (/* binding */ EmptyActivityIcon),
/* harmony export */   sD: () => (/* binding */ EmptyTokensIcon)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(497596);
/* harmony import */ var theme_colors__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(978413);




const useEmptyStateIconColors = ()=>{
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_1__/* .useTheme */ .Fg)();
    const primary = theme.darkMode ? theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray150 : theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray600;
    const secondary = theme.darkMode ? theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray600 : theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray300;
    return {
        primary,
        secondary
    };
};
const EmptyActivityIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "102",
        height: "94",
        viewBox: "0 0 102 94",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M20.4998 9.00098L5.22859 13.3799C1.51236 14.4455 -0.636389 18.322 0.429224 22.0382L13.6352 68.093C14.7008 71.8092 18.5773 73.958 22.2935 72.8924L56.7921 63H31.4998C25.4246 63 20.4998 58.0752 20.4998 52V9.00098Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M31.5 0C27.634 0 24.5 3.13401 24.5 7V52C24.5 55.866 27.634 59 31.5 59H56.7364C60.5936 51.6192 67.8907 46.3207 76.5 45.2321V7C76.5 3.13401 73.366 0 69.5 0H31.5ZM37 19C38.3807 19 39.5 17.8807 39.5 16.5C39.5 15.1193 38.3807 14 37 14C35.6193 14 34.5 15.1193 34.5 16.5C34.5 17.8807 35.6193 19 37 19ZM39.5 29.5C39.5 30.8807 38.3807 32 37 32C35.6193 32 34.5 30.8807 34.5 29.5C34.5 28.1193 35.6193 27 37 27C38.3807 27 39.5 28.1193 39.5 29.5ZM37 45C38.3807 45 39.5 43.8807 39.5 42.5C39.5 41.1193 38.3807 40 37 40C35.6193 40 34.5 41.1193 34.5 42.5C34.5 43.8807 35.6193 45 37 45ZM44.5 16.5C44.5 15.1193 45.6193 14 47 14H64C65.3807 14 66.5 15.1193 66.5 16.5C66.5 17.8807 65.3807 19 64 19H47C45.6193 19 44.5 17.8807 44.5 16.5ZM47 27C45.6193 27 44.5 28.1193 44.5 29.5C44.5 30.8807 45.6193 32 47 32H64C65.3807 32 66.5 30.8807 66.5 29.5C66.5 28.1193 65.3807 27 64 27H47ZM44.5 42.5C44.5 41.1193 45.6193 40 47 40H64C65.3807 40 66.5 41.1193 66.5 42.5C66.5 43.8807 65.3807 45 64 45H47C45.6193 45 44.5 43.8807 44.5 42.5Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M79.7939 93.0254C91.9442 93.0254 101.794 83.1757 101.794 71.0254C101.794 58.8751 91.9442 49.0254 79.7939 49.0254C67.6437 49.0254 57.7939 58.8751 57.7939 71.0254C57.7939 83.1757 67.6437 93.0254 79.7939 93.0254ZM88.0433 71.0251L79.7936 62.7754L71.544 71.0251L79.7936 79.2748L88.0433 71.0251Z",
                fill: primary
            })
        ]
    });
};
const EmptyNftsIcon = (props)=>{
    const { primary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "116",
        height: "116",
        viewBox: "0 0 116 116",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M106.673 12.4027C110.616 13.5333 112.895 17.6462 111.765 21.5891L97.7533 70.4529C96.8931 73.4525 94.307 75.4896 91.3828 75.7948C91.4046 75.5034 91.4157 75.2091 91.4157 74.9121V27.1674C91.4157 20.7217 86.1904 15.4965 79.7447 15.4965H56.1167L58.7303 6.38172C59.8609 2.43883 63.9738 0.159015 67.9167 1.28962L106.673 12.4027Z",
                fill: primary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M32 27.7402C32 23.322 35.5817 19.7402 40 19.7402H79.1717C83.59 19.7402 87.1717 23.322 87.1717 27.7402V74.3389C87.1717 78.7572 83.59 82.3389 79.1717 82.3389H40C35.5817 82.3389 32 78.7572 32 74.3389V27.7402ZM57.1717 42.7402C57.1717 46.6062 53.8138 49.7402 49.6717 49.7402C45.5296 49.7402 42.1717 46.6062 42.1717 42.7402C42.1717 38.8742 45.5296 35.7402 49.6717 35.7402C53.8138 35.7402 57.1717 38.8742 57.1717 42.7402ZM36.1717 60.8153C37.2808 58.3975 40.7688 54.8201 45.7381 54.3677C51.977 53.7997 55.3044 57.8295 56.5522 60.0094C59.8797 55.4423 67.0336 46.8724 72.3575 45.9053C77.6814 44.9381 81.7853 48.4574 83.1717 50.338V72.6975C83.1717 75.4825 80.914 77.7402 78.1289 77.7402H41.2144C38.4294 77.7402 36.1717 75.4825 36.1717 72.6975V60.8153Z",
                fill: primary
            })
        ]
    });
};
const EmptyPoolsIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "81",
        height: "97",
        viewBox: "0 0 81 85",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M40.98 44C53.1302 44 62.98 34.1503 62.98 22C62.98 9.84974 53.1302 0 40.98 0C28.8297 0 18.98 9.84974 18.98 22C18.98 34.1503 28.8297 44 40.98 44ZM49.23 22L40.98 13.75L32.73 22L40.98 30.25L49.23 22Z",
                fill: primary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "M2.5 63.1986C12.9105 63.1986 20.7173 53.0581 20.7173 53.0581C20.7173 53.0581 28.5241 63.1986 38.9346 63.1986C49.3409 63.1986 59.7514 53.0581 59.7514 53.0581C59.7514 53.0581 70.1619 63.1986 77.9687 63.1986M2.5 82.2504C12.9105 82.2504 20.7173 72.1099 20.7173 72.1099C20.7173 72.1099 28.5241 82.2504 38.9346 82.2504C49.3409 82.2504 59.7514 72.1099 59.7514 72.1099C59.7514 72.1099 70.1619 82.2504 77.9687 82.2504",
                stroke: secondary,
                strokeWidth: "5",
                strokeLinecap: "round",
                strokeLinejoin: "round"
            })
        ]
    });
};
const EmptyTokensIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "91",
        height: "80",
        viewBox: "0 0 91 80",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M3 0C1.61929 0 0.5 1.11929 0.5 2.5C0.5 3.88071 1.61929 5 3 5L57 5C58.3807 5.00001 59.5 3.88072 59.5 2.50001C59.5 1.11929 58.3807 5.06009e-06 57 4.93939e-06L3 0ZM7.51953 11.1055H10.5143C13.5091 11.1055 15.0065 12.6029 15.0065 15.5977V18.5924C15.0065 21.5872 13.5091 23.0846 10.5143 23.0846H7.51953C4.52474 23.0846 3.02734 21.5872 3.02734 18.5924V15.5977C3.02734 12.6029 4.52474 11.1055 7.51953 11.1055ZM31.4779 11.1055H28.4831C25.4883 11.1055 23.9909 12.6029 23.9909 15.5977V18.5924C23.9909 21.5872 25.4883 23.0846 28.4831 23.0846H31.4779C34.4726 23.0846 35.97 21.5872 35.97 18.5924V15.5977C35.97 12.6029 34.4726 11.1055 31.4779 11.1055ZM49.4466 11.1055H52.4414C55.4362 11.1055 56.9336 12.6029 56.9336 15.5977V18.5924C56.9336 21.5872 55.4362 23.0846 52.4414 23.0846H49.4466C46.4518 23.0846 44.9544 21.5872 44.9544 18.5924V15.5977C44.9544 12.6029 46.4518 11.1055 49.4466 11.1055ZM10.5143 31.47H7.51953C4.52474 31.47 3.02734 32.9674 3.02734 35.9622V38.957C3.02734 41.9518 4.52474 43.4492 7.51953 43.4492H10.5143C13.5091 43.4492 15.0065 41.9518 15.0065 38.957V35.9622C15.0065 32.9674 13.5091 31.47 10.5143 31.47ZM28.4831 31.47H31.4779C34.4726 31.47 35.97 32.9674 35.97 35.9622V38.957C35.97 41.9518 34.4726 43.4492 31.4779 43.4492H28.4831C25.4883 43.4492 23.9909 41.9518 23.9909 38.957V35.9622C23.9909 32.9674 25.4883 31.47 28.4831 31.47ZM52.4414 31.47H49.4466C46.4518 31.47 44.9544 32.9674 44.9544 35.9622V38.957C44.9544 41.1067 45.726 42.4849 47.2691 43.0915C49.7015 39.5566 52.9858 36.6532 56.8257 34.6779C56.4335 32.5393 54.9721 31.47 52.4414 31.47Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M68.7031 79.8125C80.8534 79.8125 90.7031 69.9628 90.7031 57.8125C90.7031 45.6622 80.8534 35.8125 68.7031 35.8125C56.5529 35.8125 46.7031 45.6622 46.7031 57.8125C46.7031 69.9628 56.5529 79.8125 68.7031 79.8125ZM76.9524 57.8122L68.7027 49.5625L60.4531 57.8122L68.7027 66.0619L76.9524 57.8122Z",
                fill: primary
            })
        ]
    });
};


/***/ })

}]);