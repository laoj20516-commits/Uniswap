import { type TestnetModeConfig } from 'utilities/src/telemetry/analytics/analytics';
type Maybe<T> = T | null | undefined;
export declare function getProcessedEvent({ eventName, eventProperties, testnetModeConfig, isTestnetMode, }: {
    eventName: string;
    eventProperties: Record<string, unknown>;
    testnetModeConfig: Maybe<TestnetModeConfig>;
    isTestnetMode: Maybe<boolean>;
}): {
    eventName: string;
    eventProperties: Record<string, unknown>;
} | undefined;
export {};
//# sourceMappingURL=utils.d.ts.map