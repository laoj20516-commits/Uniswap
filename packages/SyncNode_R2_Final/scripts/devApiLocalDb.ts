import "dotenv/config";
import { startLocalPostgres } from "./pglite.js";

/**
 * Local development only: runs the API on a persistent PGlite database (`LOCAL_PGLITE_DIR`,
 * default `.pglite-dev`) when no Postgres is available. Deployments set DATABASE_URL and use `dev`.
 */
if (process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is set: run `npm run dev` against that database instead");
}
const postgres = await startLocalPostgres(process.env.LOCAL_PGLITE_DIR ?? ".pglite-dev");
process.env.DATABASE_URL = postgres.databaseUrl;
process.env.DATABASE_POOL_MAX = "1";

const { config } = await import("../src/config.js");
const { retiredSettingWarnings } = await import("../src/retiredSettings.js");
const { createRuntime } = await import("../src/runtime.js");
const { applySchema } = await import("../src/db/migrate.js");
const { createApiServer } = await import("../src/api/app.js");

for (const warning of retiredSettingWarnings(process.env)) console.warn(warning);
const runtime = createRuntime(config, config.relayerPrivateKey);
await applySchema(runtime.store.pool, { reset: false });
const { app, recovery } = createApiServer(config, runtime);
const server = app.listen(config.port, () => {
  console.log(
    `SyncNode R2 API (local PGlite) listening on :${config.port} (relayer ${runtime.relayer.operatorAddress})`,
  );
});
recovery?.start(config.sponsor.recoveryIntervalSeconds * 1000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    recovery?.stop();
    server.close(() => {
      void postgres.close().finally(() => process.exit(0));
    });
  });
}
