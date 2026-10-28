import { describe, expect, it } from 'vitest';
import { attachIndexTipWorker } from './worker-host';
import type { IndexTipWorkerHost } from './worker-host';
import type { VisionWorkerResponse } from './worker-messages';

describe('vision worker host', () => {
  it('skips a frame that arrives during detection and does not queue it', async () => {
    const posted: VisionWorkerResponse[] = [];
    let listener: ((event: MessageEvent) => void) | null = null;
    const host: IndexTipWorkerHost = {
      postMessage(message) {
        posted.push(message);
      },
      addEventListener(_type, next) {
        listener = next;
      },
    };
    let detections = 0;
    let closed = 0;
    attachIndexTipWorker(host, {
      createDetector() {
        return Promise.resolve({
          detect(bitmap: { close(): void }, frameTimestampMs: number) {
            void bitmap;
            void frameTimestampMs;
            detections += 1;
            listener?.({
              data: {
                type: 'frame',
                sourceTimestampMs: 2,
                bitmap: {
                  close() {
                    closed += 1;
                  },
                },
              },
            } as MessageEvent);
            return {
              sourceTimestampMs: 999,
              handPresent: true,
              confidence: 0.9,
              indexTip: { x: 0.25, y: 0.5 },
            };
          },
          close() {},
        });
      },
    });

    listener?.({
      data: { type: 'init', modelAssetPath: 'model', wasmBaseUrl: 'wasm', minConfidence: 0.5 },
    } as MessageEvent);
    await Promise.resolve();

    listener?.({
      data: {
        type: 'frame',
        sourceTimestampMs: 50,
        bitmap: {
          close() {
            closed += 1;
          },
        },
      },
    } as MessageEvent);

    expect(detections).toBe(1);
    expect(posted).toContainEqual({ type: 'ready' });
    expect(posted).toContainEqual({ type: 'skipped' });
    const observation = posted.find((message) => message.type === 'observation');
    expect(observation).toMatchObject({
      type: 'observation',
      observation: {
        sourceTimestampMs: 50,
        handPresent: true,
        confidence: 0.9,
        indexTip: { x: 0.25, y: 0.5 },
      },
    });
    expect(observation?.type === 'observation' && Number.isFinite(observation.inferenceMs)).toBe(true);
    expect(closed).toBe(2);
  });

  it('keeps tip visibility, hand scale, and landmarks when stamping the posted observation', async () => {
    const posted: VisionWorkerResponse[] = [];
    let listener: ((event: MessageEvent) => void) | null = null;
    const host: IndexTipWorkerHost = {
      postMessage(message) {
        posted.push(message);
      },
      addEventListener(_type, next) {
        listener = next;
      },
    };
    const landmarks = Array.from({ length: 21 }, (_, index) => ({
      x: index / 20,
      y: 1 - index / 20,
    }));
    attachIndexTipWorker(host, {
      createDetector() {
        return Promise.resolve({
          detect() {
            return {
              sourceTimestampMs: 999,
              handPresent: true,
              confidence: 0.7,
              indexTip: { x: 0.25, y: 0.5 },
              tipVisibility: 0.66,
              handScaleM: 0.08,
              landmarks,
            };
          },
          close() {},
        });
      },
    });

    listener?.({
      data: { type: 'init', modelAssetPath: 'model', wasmBaseUrl: 'wasm', minConfidence: 0.5 },
    } as MessageEvent);
    await Promise.resolve();

    listener?.({
      data: {
        type: 'frame',
        sourceTimestampMs: 50,
        bitmap: { close() {} },
      },
    } as MessageEvent);

    const observation = posted.find((message) => message.type === 'observation');
    expect(observation).toMatchObject({
      type: 'observation',
      observation: {
        sourceTimestampMs: 50,
        handPresent: true,
        confidence: 0.7,
        indexTip: { x: 0.25, y: 0.5 },
        tipVisibility: 0.66,
        handScaleM: 0.08,
        landmarks,
      },
    });
  });

  it('posts an error when the detector cannot be created', async () => {
    const posted: VisionWorkerResponse[] = [];
    let listener: ((event: MessageEvent) => void) | null = null;
    const host: IndexTipWorkerHost = {
      postMessage(message) {
        posted.push(message);
      },
      addEventListener(_type, next) {
        listener = next;
      },
    };
    attachIndexTipWorker(host, {
      createDetector() {
        return Promise.reject(new Error('wasm missing'));
      },
    });

    listener?.({
      data: { type: 'init', modelAssetPath: 'model', wasmBaseUrl: 'wasm', minConfidence: 0.5 },
    } as MessageEvent);
    await Promise.resolve();
    await Promise.resolve();

    expect(posted).toEqual([
      {
        type: 'error',
        code: 'model-load-failed',
        message: 'Hand Landmarker could not be loaded. wasm missing',
      },
    ]);
  });

  it('posts an error when detection throws', async () => {
    const posted: VisionWorkerResponse[] = [];
    let listener: ((event: MessageEvent) => void) | null = null;
    const host: IndexTipWorkerHost = {
      postMessage(message) {
        posted.push(message);
      },
      addEventListener(_type, next) {
        listener = next;
      },
    };
    attachIndexTipWorker(host, {
      createDetector() {
        return Promise.resolve({
          detect() {
            throw new Error('bad frame');
          },
          close() {},
        });
      },
    });

    listener?.({
      data: { type: 'init', modelAssetPath: 'model', wasmBaseUrl: 'wasm', minConfidence: 0.5 },
    } as MessageEvent);
    await Promise.resolve();

    listener?.({
      data: {
        type: 'frame',
        sourceTimestampMs: 50,
        bitmap: { close() {} },
      },
    } as MessageEvent);
    await Promise.resolve();

    expect(posted).toContainEqual({ type: 'ready' });
    expect(posted).toContainEqual({
      type: 'error',
      code: 'malformed-result',
      message: 'Hand Landmarker returned an unusable frame.',
    });
    expect(posted.some((message) => message.type === 'observation')).toBe(false);
  });
});
