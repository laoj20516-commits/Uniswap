import { SharedEventName } from '@uniswap/analytics-events';
/** Stable device id when analytics is disabled or anonymous (matches @uniswap/analytics). */
export const ANONYMOUS_DEVICE_ID = 'anonymous_uniswap_user';
export var OriginApplication;
(function (OriginApplication) {
    OriginApplication["EXTENSION"] = "extension";
    OriginApplication["INTERFACE"] = "interface";
    OriginApplication["MOBILE"] = "mobile-analytics-uniswap";
})(OriginApplication || (OriginApplication = {}));
export const DUMMY_KEY = '00000000000000000000000000000000';
export const ALLOW_ANALYTICS_ATOM_KEY = 'allow_analytics';
export const AMPLITUDE_SHARED_TRACKING_OPTIONS = {
    country: false,
    city: false,
    dma: false, // designated market area
    ipAddress: false,
    region: false,
};
export const AMPLITUDE_NATIVE_TRACKING_OPTIONS = {
    adid: false,
    carrier: false,
};
/** Event names that are logged even when analytics is disabled (e.g. Swap Transaction Completed) */
export const ANONYMOUS_EVENT_NAMES = [
    SharedEventName.ANALYTICS_SWITCH_TOGGLED.valueOf(),
    SharedEventName.HEARTBEAT.valueOf(),
    'Swap Transaction Completed', // SwapEventName.SWAP_TRANSACTION_COMPLETED - not in @uniswap/analytics-events v2.43+
];
//# sourceMappingURL=constants.js.map