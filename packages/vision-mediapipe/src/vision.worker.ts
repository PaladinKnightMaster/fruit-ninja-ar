import { createHandDetector } from './landmarker';
import { attachIndexTipWorker } from './worker-host';
import type { IndexTipWorkerHost } from './worker-host';
import type { VisionWorkerResponse } from './worker-messages';

/**
 * Dedicated vision worker entry (ADR-006).
 * The shell spike calls `createIndexTipVision` on the main thread. This file
 * is the worker boundary: it loads the landmarker here and posts observations.
 */
const scope = globalThis as unknown as IndexTipWorkerHost;

attachIndexTipWorker(
  {
    postMessage(message: VisionWorkerResponse): void {
      scope.postMessage(message);
    },
    addEventListener(type, listener): void {
      scope.addEventListener(type, listener);
    },
  },
  {
    createDetector(init) {
      return createHandDetector({
        modelAssetPath: init.modelAssetPath,
        wasmBaseUrl: init.wasmBaseUrl,
        minConfidence: init.minConfidence,
      });
    },
  },
);
