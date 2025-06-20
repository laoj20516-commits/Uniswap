// 封装统一的优雅关机逻辑
export function setupGracefulShutdown(cleanup) {
    let isShuttingDown = false;
    const handle = async (sig) => {
        if (isShuttingDown)
            return;
        isShuttingDown = true;
        console.log(`[server] ${sig} received, shutting down…`);
        try {
            await cleanup();
        }
        finally {
            process.exit(sig === 'uncaught' ? 1 : 0);
        }
    };
    ['SIGINT', 'SIGTERM', 'SIGQUIT'].forEach((s) => process.on(s, () => handle(s)));
    process.on('uncaughtException', (err) => {
        console.error('[server] uncaughtException:', err);
        handle('uncaught');
    });
    process.on('unhandledRejection', (reason) => {
        console.error('[server] unhandledRejection:', reason);
        handle('unhandled');
    });
}
//# sourceMappingURL=graceful.js.map