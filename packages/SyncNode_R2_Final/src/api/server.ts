import { config } from "../config.js";
import { retiredSettingWarnings } from "../retiredSettings.js";
import { createRuntime } from "../runtime.js";
import { createApiServer } from "./app.js";

for (const warning of retiredSettingWarnings(process.env)) console.warn(warning);
const runtime = createRuntime(config, config.relayerPrivateKey);
const { app, recovery } = createApiServer(config, runtime);
const server = app.listen(config.port, () => {
  console.log(`SyncNode R2 API listening on :${config.port} (relayer ${runtime.relayer.operatorAddress})`);
});
recovery?.start(config.sponsor.recoveryIntervalSeconds * 1000);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    recovery?.stop();
    server.close(() => process.exit(0));
  });
}
