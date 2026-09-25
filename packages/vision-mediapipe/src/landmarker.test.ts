import { describe, expect, it } from 'vitest';
import { createIndexTipVision } from './landmarker';

describe('index tip vision', () => {
  it('has no inference time until a frame is detected', async () => {
    const vision = createIndexTipVision();
    expect(vision.lastInferenceMs()).toBeNull();
    await expect(vision.analyze({} as HTMLVideoElement, 1)).rejects.toMatchObject({
      code: 'worker-init-failed',
    });
    expect(vision.lastInferenceMs()).toBeNull();
  });
});
