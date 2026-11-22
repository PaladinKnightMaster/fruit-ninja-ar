import { describe, expect, it } from 'vitest';
import { createHandDetector, createIndexTipVision } from './landmarker';
import type { VisionTasksRuntime } from './landmarker';

describe('index tip vision', () => {
  it('has no inference time until a frame is detected', async () => {
    const vision = createIndexTipVision();
    expect(vision.lastInferenceMs()).toBeNull();
    await expect(vision.analyze({} as HTMLVideoElement, 1)).rejects.toMatchObject({
      code: 'worker-init-failed',
    });
    expect(vision.lastInferenceMs()).toBeNull();
  });

  it('prefers the GPU delegate and falls back to CPU when GPU initialization fails', async () => {
    const attemptedDelegates: string[] = [];
    const runtime: VisionTasksRuntime = {
      FilesetResolver: {
        forVisionTasks: () => Promise.resolve({}),
      },
      HandLandmarker: {
        createFromOptions: (_fileset, options) => {
          const baseOptions = options['baseOptions'] as { delegate?: string } | undefined;
          const delegate = baseOptions?.delegate ?? 'unknown';
          attemptedDelegates.push(delegate);
          if (delegate === 'GPU') {
            return Promise.reject(new Error('OffscreenCanvas WebGL2 unavailable'));
          }
          return Promise.resolve({
            detectForVideo: () => ({ landmarks: [], handedness: [], worldLandmarks: [] }),
            close: () => undefined,
          });
        },
      },
    };

    const detector = await createHandDetector({}, () => Promise.resolve(runtime));
    expect(attemptedDelegates).toEqual(['GPU', 'CPU']);
    expect(detector.delegate).toBe('CPU');
    detector.close();
  });
});
