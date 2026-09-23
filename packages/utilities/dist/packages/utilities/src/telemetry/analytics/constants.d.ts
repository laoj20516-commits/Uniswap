/** Stable device id when analytics is disabled or anonymous (matches @uniswap/analytics). */
export declare const ANONYMOUS_DEVICE_ID = "anonymous_uniswap_user";
export declare enum OriginApplication {
    EXTENSION = "extension",
    INTERFACE = "interface",
    MOBILE = "mobile-analytics-uniswap"
}
export declare const DUMMY_KEY = "00000000000000000000000000000000";
export declare const ALLOW_ANALYTICS_ATOM_KEY = "allow_analytics";
export declare const AMPLITUDE_SHARED_TRACKING_OPTIONS: {
    country: boolean;
    city: boolean;
    dma: boolean;
    ipAddress: boolean;
    region: boolean;
};
export declare const AMPLITUDE_NATIVE_TRACKING_OPTIONS: {
    adid: boolean;
    carrier: boolean;
};
/** Event names that are logged even when analytics is disabled (e.g. Swap Transaction Completed) */
export declare const ANONYMOUS_EVENT_NAMES: string[];
//# sourceMappingURL=constants.d.ts.map