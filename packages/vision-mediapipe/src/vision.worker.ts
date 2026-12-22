import { createHandDetector } from './landmarker';
import { attachIndexTipWorker } from './worker-host';
import type { IndexTipWorkerHost } from './worker-host';
import type { VisionWorkerResponse } from './worker-messages';

/**
 * MediaPipe's wasm loader assigns `self.ModuleFactory` from a classic script.
 * A module worker rejects `importScripts`, and the loader's dynamic-import
 * fallback keeps that factory inside the module. Run the script in this
 * worker's global scope instead.
 */
function installWasmScriptLoader(): void {
  const scope = globalThis as typeof globalThis & {
    importScripts?: (...urls: string[]) => void;
  };
  const native = scope.importScripts;
  scope.importScripts = (...urls: string[]): void => {
    if (typeof native === 'function') {
      try {
        native.apply(scope, urls);
        return;
      } catch {
        // Module workers expose importScripts, then reject the call.
      }
    }
    for (const url of urls) {
      const request = new XMLHttpRequest();
      request.open('GET', url, false);
      request.send();
      if (request.status !== 0 && (request.status < 200 || request.status >= 300)) {
        throw new Error(`Vision wasm loader failed to fetch (${request.status}).`);
      }
      const source = request.responseText;
      if (!source) {
        throw new Error('Vision wasm loader response was empty.');
      }
      // Classic script. A module import would hide ModuleFactory from self.
      globalThis.eval(source);
    }
  };
}

installWasmScriptLoader();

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
        ...(init.numHands === 2 ? { numHands: 2 } : {}),
      });
    },
  },
);
