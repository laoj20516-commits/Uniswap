import { getLogger } from './logger.js'

// 封装统一的优雅关机逻辑
export function setupGracefulShutdown(cleanup: () => Promise<void>) {
  let isShuttingDown = false;

  const handle = async (sig: NodeJS.Signals | 'uncaught' | 'unhandled') => {
    if (isShuttingDown) {return;}
    isShuttingDown = true;
    getLogger().info(`[server] ${sig} received, shutting down…`)
    try {
      await cleanup();
    } finally {
      process.exit(sig === 'uncaught' ? 1 : 0);
    }
  };

  (['SIGINT', 'SIGTERM', 'SIGQUIT'] as NodeJS.Signals[]).forEach((s) =>
    process.on(s, () => handle(s))
  );

  process.on('uncaughtException', (err) => {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'EPIPE') {
      return
    }
    getLogger().error('[server] uncaughtException', {
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    })
    handle('uncaught');
  });
  // Log only: exiting on every unhandledRejection tears down :4000 mid-suite when a
  // late Promise.race timer rejects (subgraph / RPC). Align with Node — do not exit.
  process.on('unhandledRejection', (reason) => {
    getLogger().error('[server] unhandledRejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
    })
  });
}
