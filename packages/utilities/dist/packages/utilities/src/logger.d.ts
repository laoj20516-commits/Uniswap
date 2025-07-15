type Level = 'debug' | 'info' | 'warn' | 'error';
type LoggerFn = (...args: unknown[]) => void;
export declare const logger: Record<Level, LoggerFn>;
export {};
//# sourceMappingURL=logger.d.ts.map