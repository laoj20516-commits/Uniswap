"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[5171],{

/***/ 575171:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  tE: () => (/* binding */ MAX_FEE_TIER_DECIMALS),
  Ku: () => (/* binding */ useAllFeeTierPoolData),
  qz: () => (/* binding */ useGetPoolTokenPercentage),
  To: () => (/* binding */ useGetRangeDisplay),
  i4: () => (/* binding */ useModalLiquidityInitialState),
  K_: () => (/* binding */ usePositionCurrentPrice),
  rZ: () => (/* binding */ usePositionDerivedInfo)
});

// EXTERNAL MODULE: ../../node_modules/@ethersproject/bignumber/lib.esm/bignumber.js
var bignumber = __webpack_require__(492169);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ../../packages/v3-sdk/src/index.ts + 45 modules
var v3_sdk_src = __webpack_require__(165535);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ./src/state/mint/v3/actions.ts
var actions = __webpack_require__(90726);
;// CONCATENATED MODULE: ./src/hooks/useIsTickAtLimit.ts




function useIsTickAtLimit(tickSpacing, tickLower, tickUpper) {
    return (0,react.useMemo)(()=>({
            [actions/* Bound */.Mb.LOWER]: tickSpacing != null && tickLower != null && !Number.isNaN(tickLower) ? tickLower === (0,v3_sdk_src.nearestUsableTick)(v3_sdk_src.TickMath.MIN_TICK, tickSpacing) : void 0,
            [actions/* Bound */.Mb.UPPER]: tickSpacing != null && tickUpper != null && !Number.isNaN(tickUpper) ? tickUpper === (0,v3_sdk_src.nearestUsableTick)(v3_sdk_src.TickMath.MAX_TICK, tickSpacing) : void 0
        }), [
        tickSpacing,
        tickLower,
        tickUpper
    ]);
}

// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var create_utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/state/hooks.ts
var hooks = __webpack_require__(889397);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/misc.ts
var constants_misc = __webpack_require__(272756);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/tokens.ts
var tokens = __webpack_require__(167759);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/getPools.ts + 1 modules
var getPools = __webpack_require__(571543);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/hooks/useUSDCPrice.ts
var useUSDCPrice = __webpack_require__(826003);
;// CONCATENATED MODULE: ./src/utils/nftLiquidityRangePrice.ts


const TokenRatioSortOrder = {
    NUMERATOR_MOST: 300,
    NUMERATOR_MORE: 200,
    NUMERATOR: 100,
    DENOMINATOR_MOST: -300,
    DENOMINATOR_MORE: -200,
    DENOMINATOR: -100
};
const MAINNET_USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const MAINNET_USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";
const MAINNET_DAI = "0x6b175474e89094c44da98b954eedeac495271d0f";
const MAINNET_TBTC = "0x8daebade922df735c38c80c7ebd708af50815faa";
const MAINNET_WBTC = "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599";
function poolTokenAddressLower(currency) {
    return currency.wrapped.address.toLowerCase();
}
function tokenRatioPriority(tokenAddressLower, chainId, weth9AddressLower) {
    const t = tokenAddressLower.toLowerCase();
    const weth = weth9AddressLower.toLowerCase();
    if (t === weth) {
        return TokenRatioSortOrder.DENOMINATOR;
    }
    if (chainId === 1) {
        if (t === MAINNET_USDC) {
            return TokenRatioSortOrder.NUMERATOR_MOST;
        }
        if (t === MAINNET_USDT) {
            return TokenRatioSortOrder.NUMERATOR_MORE;
        }
        if (t === MAINNET_DAI) {
            return TokenRatioSortOrder.NUMERATOR;
        }
        if (t === MAINNET_TBTC) {
            return TokenRatioSortOrder.DENOMINATOR_MORE;
        }
        if (t === MAINNET_WBTC) {
            return TokenRatioSortOrder.DENOMINATOR_MOST;
        }
    }
    return 0;
}
function computeDescriptorFlipRatio(poolToken0, poolToken1, chainId, weth9AddressLower) {
    const p0 = tokenRatioPriority(poolTokenAddressLower(poolToken0), chainId, weth9AddressLower);
    const p1 = tokenRatioPriority(poolTokenAddressLower(poolToken1), chainId, weth9AddressLower);
    return p0 > p1;
}
function computeEffectiveNftTickFlipRatio(chainId, poolToken0, poolToken1, weth9AddressLower, pricesInverted) {
    if (chainId == null || poolToken0 == null || poolToken1 == null || weth9AddressLower == null || weth9AddressLower === "") {
        return pricesInverted;
    }
    const contractFlip = computeDescriptorFlipRatio(poolToken0, poolToken1, chainId, weth9AddressLower);
    return contractFlip !== pricesInverted;
}
function parsePositionTick(tick) {
    if (tick === void 0 || tick === "") {
        return void 0;
    }
    const n = Number(tick);
    if (!Number.isFinite(n)) {
        return void 0;
    }
    return Math.trunc(n);
}
function formatLiquidityRangeBoundPriceNft(options) {
    const { tick, tickSpacing, base, quote, effectiveTickFlipRatio } = options;
    return (0,v3_sdk_src.tickToDecimalStringLikeNftDescriptor)(tick, tickSpacing, base.decimals, quote.decimals, effectiveTickFlipRatio);
}

// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
;// CONCATENATED MODULE: ./src/components/Liquidity/hooks.ts



















function getPriceOrderingFromPositionForUI(position) {
    if (!position) {
        return {};
    }
    const token0 = position.amount0.currency;
    const token1 = position.amount1.currency;
    return {
        priceLower: position.token0PriceLower,
        priceUpper: position.token0PriceUpper,
        quote: token1,
        base: token0
    };
}
const MAX_FEE_TIER_DECIMALS = 4;
function useAllFeeTierPoolData({ chainId, protocolVersion, currencies, withDynamicFeeTier = false, hook }) {
    var _sortedCurrencies, _sortedCurrencies1;
    const { t } = (0,es.useTranslation)();
    const { formatPercent } = (0,formatNumbers/* useFormatter */.Gb)();
    const sortedCurrencies = (0,create_utils/* getSortedCurrenciesTupleWithWrap */.he)(currencies[0], currencies[1], protocolVersion);
    const { data: poolData } = (0,getPools/* useGetPoolsByTokens */.k)({
        chainId,
        protocolVersions: [
            protocolVersion
        ],
        token0: (0,create_utils/* getCurrencyAddressForTradingApi */.d2)(sortedCurrencies[0]),
        token1: (0,create_utils/* getCurrencyAddressForTradingApi */.d2)(sortedCurrencies[1]),
        hooks: hook ?? misc/* ZERO_ADDRESS */.r_
    }, Boolean(chainId && ((_sortedCurrencies = sortedCurrencies) === null || _sortedCurrencies === void 0 ? void 0 : _sortedCurrencies[0]) && ((_sortedCurrencies1 = sortedCurrencies) === null || _sortedCurrencies1 === void 0 ? void 0 : _sortedCurrencies1[1])));
    return (0,react.useMemo)(()=>{
        var _poolData, _sortedCurrencies, _sortedCurrencies1;
        const liquiditySum = (_poolData = poolData) === null || _poolData === void 0 ? void 0 : _poolData.pools.reduce((sum, pool)=>{
            var _pool_totalLiquidityUsd_split;
            return bignumber/* BigNumber */.O$.from(((_pool_totalLiquidityUsd_split = pool.totalLiquidityUsd.split(".")) === null || _pool_totalLiquidityUsd_split === void 0 ? void 0 : _pool_totalLiquidityUsd_split[0]) ?? "0").add(sum);
        }, bignumber/* BigNumber */.O$.from(0));
        const feeTierData = {};
        if (poolData && liquiditySum && ((_sortedCurrencies = sortedCurrencies) === null || _sortedCurrencies === void 0 ? void 0 : _sortedCurrencies[0]) && ((_sortedCurrencies1 = sortedCurrencies) === null || _sortedCurrencies1 === void 0 ? void 0 : _sortedCurrencies1[1])) {
            for (const pool of poolData.pools){
                var _pool_totalLiquidityUsd_split;
                const feeTier = pool.fee;
                const totalLiquidityUsdTruncated = Number(((_pool_totalLiquidityUsd_split = pool.totalLiquidityUsd.split(".")) === null || _pool_totalLiquidityUsd_split === void 0 ? void 0 : _pool_totalLiquidityUsd_split[0]) ?? "0");
                const percentage = liquiditySum.isZero() ? new src.Percent(0, 100) : new src.Percent(totalLiquidityUsdTruncated, liquiditySum.toString());
                if (feeTierData[feeTier]) {
                    feeTierData[feeTier].totalLiquidityUsd += totalLiquidityUsdTruncated;
                    feeTierData[feeTier].percentage = feeTierData[feeTier].percentage.add(percentage);
                } else {
                    feeTierData[feeTier] = {
                        id: pool.poolId,
                        fee: {
                            feeAmount: pool.fee,
                            tickSpacing: (0,utils/* resolveTickSpacingFromFeeAmount */.lz)(pool.fee, pool.tickSpacing)
                        },
                        formattedFee: formatPercent(new src.Percent(pool.fee, 1e6), MAX_FEE_TIER_DECIMALS),
                        totalLiquidityUsd: totalLiquidityUsdTruncated,
                        percentage,
                        tvl: pool.totalLiquidityUsd,
                        created: true,
                        boostedApr: pool.boostedApr
                    };
                }
            }
        }
        return {
            feeTierData: (0,utils/* mergeFeeTiers */.vL)(feeTierData, Object.values((0,utils/* getDefaultFeeTiersForChainWithDynamicFeeTier */.uZ)({
                chainId,
                dynamicFeeTierEnabled: withDynamicFeeTier,
                protocolVersion
            })), formatPercent, t("fee.dynamic")),
            hasExistingFeeTiers: Object.values(feeTierData).length > 0
        };
    }, [
        poolData,
        sortedCurrencies,
        chainId,
        withDynamicFeeTier,
        formatPercent,
        protocolVersion,
        t
    ]);
}
function usePositionDerivedInfo(positionInfo) {
    var _currency0Amount, _currency1Amount;
    const { token0UncollectedFees, token1UncollectedFees, currency0Amount, currency1Amount, liquidity, tickLower, tickUpper, apr } = positionInfo ?? {};
    const { price: price0 } = (0,useUSDCPrice.useUSDCPrice)((_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency, constants_misc.PollingInterval.Normal);
    const { price: price1 } = (0,useUSDCPrice.useUSDCPrice)((_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency, constants_misc.PollingInterval.Normal);
    const { feeValue0, feeValue1 } = (0,react.useMemo)(()=>{
        if (!currency0Amount || !currency1Amount) {
            return {};
        }
        return {
            feeValue0: token0UncollectedFees ? src.CurrencyAmount.fromRawAmount(currency0Amount.currency, token0UncollectedFees) : void 0,
            feeValue1: token1UncollectedFees ? src.CurrencyAmount.fromRawAmount(currency1Amount.currency, token1UncollectedFees) : void 0
        };
    }, [
        currency0Amount,
        currency1Amount,
        token0UncollectedFees,
        token1UncollectedFees
    ]);
    const { fiatFeeValue0, fiatFeeValue1 } = (0,react.useMemo)(()=>{
        var _price0, _price1;
        const amount0 = feeValue0 ? (_price0 = price0) === null || _price0 === void 0 ? void 0 : _price0.quote(feeValue0) : void 0;
        const amount1 = feeValue1 ? (_price1 = price1) === null || _price1 === void 0 ? void 0 : _price1.quote(feeValue1) : void 0;
        return {
            fiatFeeValue0: amount0,
            fiatFeeValue1: amount1
        };
    }, [
        price0,
        price1,
        feeValue0,
        feeValue1
    ]);
    const { fiatValue0, fiatValue1 } = (0,react.useMemo)(()=>{
        if (!price0 || !price1 || !currency0Amount || !currency1Amount) {
            return {};
        }
        const amount0 = price0.quote(currency0Amount);
        const amount1 = price1.quote(currency1Amount);
        return {
            fiatValue0: amount0,
            fiatValue1: amount1
        };
    }, [
        price0,
        price1,
        currency0Amount,
        currency1Amount
    ]);
    const priceOrdering = (0,react.useMemo)(()=>{
        var _positionInfo, _positionInfo1;
        if (((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version) !== types_pb/* ProtocolVersion */.Qe.V3 && ((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.version) !== types_pb/* ProtocolVersion */.Qe.V4 || !positionInfo.position || !liquidity || !tickLower || !tickUpper) {
            return {};
        }
        return getPriceOrderingFromPositionForUI(positionInfo.position);
    }, [
        liquidity,
        tickLower,
        tickUpper,
        positionInfo
    ]);
    return (0,react.useMemo)(()=>{
        var _positionInfo_pool, _positionInfo_pool1;
        const baseInfo = {
            fiatFeeValue0,
            fiatFeeValue1,
            fiatValue0,
            fiatValue1,
            priceOrdering,
            feeValue0,
            feeValue1,
            apr,
            token0CurrentPrice: void 0,
            token1CurrentPrice: void 0
        };
        if (!positionInfo) {
            return baseInfo;
        }
        if (positionInfo.version === types_pb/* ProtocolVersion */.Qe.V2) {
            return {
                ...baseInfo,
                version: types_pb/* ProtocolVersion */.Qe.V2,
                token0CurrentPrice: void 0,
                token1CurrentPrice: void 0
            };
        }
        return {
            ...baseInfo,
            version: positionInfo.version,
            token0CurrentPrice: (_positionInfo_pool = positionInfo.pool) === null || _positionInfo_pool === void 0 ? void 0 : _positionInfo_pool.token0Price,
            token1CurrentPrice: (_positionInfo_pool1 = positionInfo.pool) === null || _positionInfo_pool1 === void 0 ? void 0 : _positionInfo_pool1.token1Price
        };
    }, [
        fiatFeeValue0,
        fiatFeeValue1,
        fiatValue0,
        fiatValue1,
        priceOrdering,
        feeValue0,
        feeValue1,
        positionInfo,
        apr
    ]);
}
function useGetRangeDisplay({ priceOrdering, pricesInverted, tickSpacing, tickLower, tickUpper, chainId }) {
    const { formatTickPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    const { priceLower, priceUpper, base, quote } = (0,utils/* calculateInvertedValues */.VT)({
        ...priceOrdering,
        invert: pricesInverted
    });
    const tickLowerNum = parsePositionTick(tickLower);
    const tickUpperNum = parsePositionTick(tickUpper);
    const isTickAtLimit = useIsTickAtLimit(tickSpacing, tickLowerNum, tickUpperNum);
    const useNftRangeStrings = tickSpacing != null && tickSpacing > 0 && tickLowerNum !== void 0 && tickUpperNum !== void 0 && base != null && quote != null;
    return (0,react.useMemo)(()=>{
        var _quote, _base;
        const weth9Lower = chainId != null ? (0,tokens.nativeOnChain)(chainId).wrapped.address.toLowerCase() : void 0;
        const effectiveTickFlipRatio = computeEffectiveNftTickFlipRatio(chainId, priceOrdering.base, priceOrdering.quote, weth9Lower, pricesInverted);
        const minPrice = isTickAtLimit[actions/* Bound */.Mb.LOWER] ? "MIN" : useNftRangeStrings ? formatLiquidityRangeBoundPriceNft({
            tick: tickLowerNum,
            tickSpacing,
            base,
            quote,
            effectiveTickFlipRatio
        }) : formatTickPrice({
            price: priceLower,
            atLimit: isTickAtLimit,
            direction: actions/* Bound */.Mb.LOWER,
            numberType: formatNumbers/* NumberType */.sw.TokenTx
        });
        const maxPrice = isTickAtLimit[actions/* Bound */.Mb.UPPER] ? "MAX" : useNftRangeStrings ? formatLiquidityRangeBoundPriceNft({
            tick: tickUpperNum,
            tickSpacing,
            base,
            quote,
            effectiveTickFlipRatio
        }) : formatTickPrice({
            price: priceUpper,
            atLimit: isTickAtLimit,
            direction: actions/* Bound */.Mb.UPPER,
            numberType: formatNumbers/* NumberType */.sw.TokenTx
        });
        return {
            minPrice,
            maxPrice,
            tokenASymbol: (_quote = quote) === null || _quote === void 0 ? void 0 : _quote.symbol,
            tokenBSymbol: (_base = base) === null || _base === void 0 ? void 0 : _base.symbol,
            isFullRange: isTickAtLimit[actions/* Bound */.Mb.LOWER] && isTickAtLimit[actions/* Bound */.Mb.UPPER]
        };
    }, [
        base,
        chainId,
        formatTickPrice,
        isTickAtLimit,
        priceLower,
        priceOrdering.base,
        priceOrdering.quote,
        priceUpper,
        pricesInverted,
        quote,
        tickLowerNum,
        tickSpacing,
        tickUpperNum,
        useNftRangeStrings
    ]);
}
function usePositionCurrentPrice(positionInfo) {
    return (0,react.useMemo)(()=>{
        var _positionInfo, _positionInfo_pool, _positionInfo1;
        if (((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version) === types_pb/* ProtocolVersion */.Qe.V2) {
            var _positionInfo_pair;
            return (_positionInfo_pair = positionInfo.pair) === null || _positionInfo_pair === void 0 ? void 0 : _positionInfo_pair.token1Price;
        }
        return (_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : (_positionInfo_pool = _positionInfo1.pool) === null || _positionInfo_pool === void 0 ? void 0 : _positionInfo_pool.token1Price;
    }, [
        positionInfo
    ]);
}
function useModalLiquidityInitialState() {
    var _modalState;
    const modalState = (0,hooks/* useAppSelector */.C)((state)=>state.application.openModal);
    return (_modalState = modalState) === null || _modalState === void 0 ? void 0 : _modalState.initialState;
}
function useGetPoolTokenPercentage(positionInfo) {
    const { totalSupply, liquidityAmount } = positionInfo ?? {};
    const poolTokenPercentage = (0,react.useMemo)(()=>{
        return !!liquidityAmount && !!totalSupply && jsbi_umd_default().greaterThanOrEqual(totalSupply.quotient, liquidityAmount.quotient) ? new src.Percent(liquidityAmount.quotient, totalSupply.quotient) : void 0;
    }, [
        liquidityAmount,
        totalSupply
    ]);
    return poolTokenPercentage;
}


/***/ }),

/***/ 571543:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  k: () => (/* binding */ useGetPoolsByTokens)
});

// EXTERNAL MODULE: ../../node_modules/@connectrpc/connect-query/dist/esm/use-query.js
var use_query = __webpack_require__(40622);
// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useQuery.js
var useQuery = __webpack_require__(493014);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery.js
var api_PoolsService_connectquery = __webpack_require__(785394);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/base.ts
var base = __webpack_require__(331571);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire.ts
var connectRestPoolsFixtureWire = __webpack_require__(987169);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture.ts
var fetchConnectRestPoolsFixture = __webpack_require__(491909);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/restFixtureBranch.ts + 1 modules
var restFixtureBranch = __webpack_require__(602114);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/restE2eTrace.ts
var restE2eTrace = __webpack_require__(549138);
// EXTERNAL MODULE: ../../packages/utilities/src/e2e/restForensics.ts
var restForensics = __webpack_require__(767326);
// EXTERNAL MODULE: ../../packages/utilities/src/environment/env.web.ts
var env_web = __webpack_require__(194490);
;// CONCATENATED MODULE: ../../packages/uniswap/src/data/rest/useListPoolsE2eTrace.ts





function requestKey(input) {
    var _input, _input1, _input2, _input3, _input4;
    return [
        ((_input = input) === null || _input === void 0 ? void 0 : _input.chainId) ?? "",
        ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.token0) ?? "",
        ((_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.token1) ?? "",
        ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.fee) ?? "",
        Array.isArray((_input4 = input) === null || _input4 === void 0 ? void 0 : _input4.protocolVersions) ? input.protocolVersions.join(",") : ""
    ].join("|");
}
function requestContext(input, branch) {
    var _input, _input1, _input2, _input3, _input4;
    return (0,restForensics/* buildRestListPoolsRequestE2eContext */.Vy)({
        chainId: typeof ((_input = input) === null || _input === void 0 ? void 0 : _input.chainId) === "number" ? input.chainId : void 0,
        token0: typeof ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.token0) === "string" ? input.token0 : void 0,
        token1: typeof ((_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.token1) === "string" ? input.token1 : void 0,
        fee: typeof ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.fee) === "number" ? input.fee : void 0,
        protocolVersions: Array.isArray((_input4 = input) === null || _input4 === void 0 ? void 0 : _input4.protocolVersions) ? input.protocolVersions : void 0,
        branch
    });
}
function firstPoolFields(data) {
    var _data, _first, _first1, _first2, _first3, _first4;
    const pools = ((_data = data) === null || _data === void 0 ? void 0 : _data.pools) ?? [];
    const first = pools[0];
    return {
        poolCount: pools.length,
        ...((_first = first) === null || _first === void 0 ? void 0 : _first.poolId) ? {
            poolId: first.poolId
        } : {},
        hasSqrtPriceX96: Boolean((_first1 = first) === null || _first1 === void 0 ? void 0 : _first1.sqrtPriceX96),
        hasLiquidity: Boolean((_first2 = first) === null || _first2 === void 0 ? void 0 : _first2.liquidity),
        hasTick: ((_first3 = first) === null || _first3 === void 0 ? void 0 : _first3.tick) !== void 0 && ((_first4 = first) === null || _first4 === void 0 ? void 0 : _first4.tick) !== null && String(first.tick) !== ""
    };
}
function emitListPoolsStarted(baseContext) {
    (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.listPools.started", baseContext);
    (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
        severity: "warn",
        code: restForensics/* RestE2eIssueCode */.QM.ListPoolsStarted,
        message: "ListPools request started",
        context: baseContext
    });
}
function emitListPoolsFailed(input, branch, latencyMs, error) {
    var _input, _input1, _input2, _input3;
    const context = (0,restForensics/* buildRestListPoolsResultE2eContext */.AS)({
        chainId: typeof ((_input = input) === null || _input === void 0 ? void 0 : _input.chainId) === "number" ? input.chainId : void 0,
        token0: typeof ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.token0) === "string" ? input.token0 : void 0,
        token1: typeof ((_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.token1) === "string" ? input.token1 : void 0,
        fee: typeof ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.fee) === "number" ? input.fee : void 0,
        branch,
        poolCount: 0,
        latencyMs,
        errorMessage: error instanceof Error ? error.message : String(error)
    });
    (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.listPools.failed", context);
    (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
        severity: "error",
        code: restForensics/* RestE2eIssueCode */.QM.ListPoolsFailed,
        message: "ListPools request failed",
        context
    });
    (0,restE2eTrace/* recordRestE2eTraceSpan */.wo)({
        name: "ListPools failed",
        op: "rest.list_pools",
        durationMs: latencyMs ?? 0,
        data: context
    });
}
function emitListPoolsSuccess(input, branch, latencyMs, data) {
    var _input, _input1, _input2, _input3;
    const fields = firstPoolFields(data);
    const context = (0,restForensics/* buildRestListPoolsResultE2eContext */.AS)({
        chainId: typeof ((_input = input) === null || _input === void 0 ? void 0 : _input.chainId) === "number" ? input.chainId : void 0,
        token0: typeof ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.token0) === "string" ? input.token0 : void 0,
        token1: typeof ((_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.token1) === "string" ? input.token1 : void 0,
        fee: typeof ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.fee) === "number" ? input.fee : void 0,
        branch,
        poolCount: fields.poolCount,
        poolId: fields.poolId,
        hasSqrtPriceX96: fields.hasSqrtPriceX96,
        hasLiquidity: fields.hasLiquidity,
        hasTick: fields.hasTick,
        latencyMs
    });
    if (fields.poolCount === 0) {
        (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.listPools.empty", context);
        (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
            severity: "warn",
            code: restForensics/* RestE2eIssueCode */.QM.ListPoolsEmpty,
            message: "ListPools returned zero pools",
            context
        });
    } else {
        (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.listPools.completed", context);
        (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
            severity: "warn",
            code: restForensics/* RestE2eIssueCode */.QM.ListPoolsCompleted,
            message: `ListPools returned ${fields.poolCount} pool(s)`,
            context
        });
    }
    (0,restE2eTrace/* recordRestE2eTraceSpan */.wo)({
        name: "ListPools",
        op: "rest.list_pools",
        durationMs: latencyMs ?? 0,
        data: context
    });
}
function useListPoolsE2eTrace(params) {
    const { input, branch, enabled, query } = params;
    const startedAtRef = (0,react.useRef)(null);
    const lastPhaseKeyRef = (0,react.useRef)("");
    (0,react.useEffect)(()=>{
        if (!(0,env_web.isPlaywrightEnv)() || !enabled) {
            return;
        }
        const key = requestKey(input);
        const baseContext = requestContext(input, branch);
        if (query.isFetching) {
            const phaseKey2 = `${key}|started`;
            if (lastPhaseKeyRef.current !== phaseKey2) {
                lastPhaseKeyRef.current = phaseKey2;
                startedAtRef.current = Date.now();
                emitListPoolsStarted(baseContext);
            }
            return;
        }
        const latencyMs = startedAtRef.current !== null ? Date.now() - startedAtRef.current : void 0;
        if (query.isError) {
            const phaseKey2 = `${key}|failed|${query.errorUpdatedAt}`;
            if (lastPhaseKeyRef.current === phaseKey2) {
                return;
            }
            lastPhaseKeyRef.current = phaseKey2;
            emitListPoolsFailed(input, branch, latencyMs, query.error);
            return;
        }
        if (!query.isSuccess || !query.data) {
            return;
        }
        const phaseKey = `${key}|success|${query.dataUpdatedAt}`;
        if (lastPhaseKeyRef.current === phaseKey) {
            return;
        }
        lastPhaseKeyRef.current = phaseKey;
        emitListPoolsSuccess(input, branch, latencyMs, query.data);
    }, [
        branch,
        enabled,
        input,
        query.data,
        query.dataUpdatedAt,
        query.error,
        query.errorUpdatedAt,
        query.isError,
        query.isFetching,
        query.isSuccess
    ]);
}

// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
;// CONCATENATED MODULE: ../../packages/uniswap/src/data/rest/getPools.ts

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









function useGetPoolsByTokens(input, enabled = true) {
    const liveEnabled = (0,base.restQueryEnabled)(input, enabled);
    const basename = (0,connectRestPoolsFixtureWire/* poolsFixtureBasenameListPools */.eB)(input);
    const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } = (0,restFixtureBranch.usePoolsRestFixtureBranch)(basename, liveEnabled);
    const fixtureQuery = (0,useQuery/* useQuery */.a)({
        queryKey: [
            "connectRestFixture",
            "pools",
            "ListPools",
            basename
        ],
        queryFn: ()=>(0,fetchConnectRestPoolsFixture/* fetchListPoolsFixtureByBasename */.mK)((0,restFixtureBranch.requirePoolsFixtureBasename)(basename)),
        enabled: useFixtureBranch,
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: time.REACT_QUERY_GC_TIME_FOREVER_MS,
        retry: false
    });
    const liveQuery = (0,use_query/* useQuery */.a)(api_PoolsService_connectquery/* listPools */.T_, input, {
        transport: base.uniswapGetTransport,
        enabled: useLiveBranch,
        callOptions: {
            timeoutMs: time.CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS
        }
    });
    const missingFixtureQuery = (0,useQuery/* useQuery */.a)({
        queryKey: [
            "connectRestFixture",
            "pools",
            "ListPools",
            "missing",
            basename
        ],
        queryFn: /*#__PURE__*/ _async_to_generator(function*() {
            throw new Error(missingFixtureMessage ?? "Missing pools fixture file");
        }),
        enabled: missingFixture,
        retry: false
    });
    const result = useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery;
    useListPoolsE2eTrace({
        input,
        enabled: liveEnabled,
        branch: useFixtureBranch ? "fixture" : missingFixture ? "missing_fixture" : "live",
        query: result
    });
    return result;
}


/***/ })

}]);