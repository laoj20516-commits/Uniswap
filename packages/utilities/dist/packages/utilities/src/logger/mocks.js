"use strict";
// mock this since it errors about multiple SDK instances in test mode
jest.mock('@datadog/browser-logs', () => ({
    datadogLogs: {
        // leave it empty as we should avoid it in test mode
        logger: {},
    },
}));
// mock browser-rum so Datadog.web.ts does not run real RUM init in Node/Jest (avoids warn/init errors)
jest.mock('@datadog/browser-rum', () => ({
    datadogRum: {
        init: jest.fn(),
        getInternalContext: jest.fn(() => undefined),
    },
}));
//# sourceMappingURL=mocks.js.map