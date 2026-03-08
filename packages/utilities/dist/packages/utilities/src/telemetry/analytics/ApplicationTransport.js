import { BaseTransport } from '@amplitude/analytics-core';
/**
 * Custom Application Transport used to pass in custom `origin` header,
 * and override `serverUrl` (such as in case of using reverse proxy).
 *
 * Borrowed and modified from: https://github.com/Uniswap/analytics/blob/main/src/analytics/ApplicationTransport.ts
 */
export class ApplicationTransport extends BaseTransport {
    constructor(config) {
        super();
        this.shouldReportOriginCountry = true;
        this.serverUrl = config.serverUrl;
        this.appOrigin = config.appOrigin;
        this.originOverride = config.originOverride;
        this.appBuild = config.appBuild;
        this.reportOriginCountry = config.reportOriginCountry;
        /* istanbul ignore if */
        if (typeof fetch === 'undefined') {
            throw new Error('FetchTransport is not supported');
        }
    }
    async send(_serverUrl, payload) {
        const headers = {
            'x-origin-application': this.appOrigin,
            'Content-Type': 'application/json',
            Accept: '*/*',
        };
        if (this.originOverride) {
            headers.Origin = this.originOverride;
        }
        if (this.appBuild) {
            headers['x-application-build'] = this.appBuild;
        }
        const request = {
            headers,
            keepalive: true, // allow the request to outlive the page
            body: JSON.stringify(payload),
            method: 'POST',
        };
        try {
            const response = await fetch(this.serverUrl, request);
            // Handle non-OK responses gracefully
            if (!response.ok) {
                // Silently fail for analytics errors (CORS, 502, etc.)
                return null;
            }
            const responseJSON = await response.json();
            // Report origin country back
            if (response.headers.has('Origin-Country') && this.shouldReportOriginCountry) {
                this.reportOriginCountry?.(response.headers.get('Origin-Country'));
                this.shouldReportOriginCountry = false;
            }
            return this.buildResponse(responseJSON);
        }
        catch (error) {
            // Silently fail for network errors (CORS, fetch failures, etc.)
            // Analytics errors should not break the application
            return null;
        }
    }
}
//# sourceMappingURL=ApplicationTransport.js.map