import { parentPort, workerData } from 'node:worker_threads';
import { writeWalletConnectionArtifact } from './wallet-connection-artifact.mjs';

try {
  parentPort.postMessage({ written: writeWalletConnectionArtifact(workerData) });
} catch (error) {
  parentPort.postMessage({ error: { message: error.message, code: error.code } });
}
