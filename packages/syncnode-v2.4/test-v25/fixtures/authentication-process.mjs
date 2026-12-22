import {DatabaseSync} from 'node:sqlite';

const {AUTH_PROCESS_TEST_MODE: mode, AUTH_PROCESS_TEST_DATABASE: database,
  AUTH_PROCESS_TEST_ORIGIN: origin, AUTH_PROCESS_TEST_TOKEN: enrollmentToken} = process.env;

if (mode === 'lock') {
  const connection = new DatabaseSync(database);
  connection.exec('BEGIN IMMEDIATE; CREATE TABLE uncommitted_fixture (value INTEGER)');
  process.send({pid: process.pid});
  process.on('disconnect', () => connection.close());
} else {
  let app;
  if (mode === 'gateway') {
    const {createPublicPasskeyGateway} = await import('../../server/public-passkey-gateway.mjs');
    app = createPublicPasskeyGateway({origin, rateDatabase: database, proxyToken: enrollmentToken,
      backend: async () => ({status: 200, body: '{}'})});
  } else {
    const {default: express} = await import('express');
    const {createUnifiedAuthentication} = await import('../../server/unified-authentication.mjs');
    app = express();
    createUnifiedAuthentication({origin, database, enrollmentToken, hmacKey: Buffer.alloc(32, 1)}).mount(app);
  }
  const server = app.listen(0, '127.0.0.1', () => process.send({pid: process.pid, port: server.address().port}));
}
