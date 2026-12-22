import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => (port > 0 ? resolve(port) : reject(new Error("Could not allocate a port"))));
    });
  });
}

export interface LocalPostgres {
  databaseUrl: string;
  close(): Promise<void>;
}

/**
 * In-memory Postgres (PGlite) behind the wire protocol, for tests and the Sepolia E2E only.
 * PGlite is a single session: connect with a pool of size 1 so transactions never interleave.
 */
export async function startLocalPostgres(dataDir?: string): Promise<LocalPostgres> {
  const db = await PGlite.create(dataDir);
  const port = await freePort();
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1" });
  await server.start();
  return {
    databaseUrl: `postgres://postgres@127.0.0.1:${port}/postgres?sslmode=disable`,
    async close() {
      await server.stop();
      await db.close();
    },
  };
}
