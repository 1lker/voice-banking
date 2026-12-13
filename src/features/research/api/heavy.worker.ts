import { parentPort, workerData } from 'node:worker_threads';
import { applyHeavyInput, computeHeavy, type HeavyInput } from './data';

// Computes the Architecture/Methodology heavy facts (eval suite, shadow replay,
// benchmarks) on its own thread, so the server keeps answering pages meanwhile.
applyHeavyInput(workerData as HeavyInput);
computeHeavy().then(
  (value) => parentPort!.postMessage({ value }),
  (e: unknown) => parentPort!.postMessage({ error: e instanceof Error ? e.message : String(e) })
);
