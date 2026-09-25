import { createHandDetector } from './landmarker';
import { attachIndexTipWorker } from './worker-host';
import type { IndexTipWorkerHost } from './worker-host';
import type { VisionWorkerResponse } from './worker-messages';

/**
 * Dedicated vision worker entry (ADR-006).
 * Live play posts one frame at a time. The landmarker runs here, so the shell
 * render callback can draw while `detectForVideo` is still running.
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
