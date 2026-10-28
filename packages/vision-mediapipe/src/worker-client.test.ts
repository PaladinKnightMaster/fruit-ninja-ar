import { afterEach, describe, expect, it, vi } from 'vitest';
import { VisionAdapterError } from './errors';
import { createIndexTipWorkerClient } from './worker-client';

class FakeWorker {
  static instances: FakeWorker[] = [];

  posted: { data: unknown; transfer: readonly unknown[] }[] = [];

  private readonly listeners: ((event: { data: unknown }) => void)[] = [];

  constructor(
    url: string | URL,
    options?: { type?: string },
  ) {
    void url;
    void options;
    FakeWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') {
      this.listeners.push(listener);
    }
  }

  postMessage(data: unknown, transfer?: readonly unknown[]): void {
    this.posted.push({ data, transfer: transfer ?? [] });
  }

  terminate(): void {}

  emit(data: unknown): void {
    for (const listener of [...this.listeners]) {
      listener({ data });
    }
  }
}

function fakeVideo(): HTMLVideoElement {
  return {} as HTMLVideoElement;
}

function flush(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

describe('index tip worker client', () => {
  const pendingBitmaps: ((bitmap: { close(): void }) => void)[] = [];
  let createdBitmaps = 0;

  afterEach(() => {
    vi.unstubAllGlobals();
    FakeWorker.instances = [];
    pendingBitmaps.length = 0;
    createdBitmaps = 0;
  });

  function installFakes(): void {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal(
      'createImageBitmap',
      (): Promise<{ close(): void }> => {
        createdBitmaps += 1;
        return new Promise((resolve) => {
          pendingBitmaps.push(resolve);
        });
      },
    );
  }

  function releaseBitmap(closed?: { count: number }): void {
    const resolve = pendingBitmaps.shift();
    if (!resolve) {
      throw new Error('no bitmap was waiting');
    }
    resolve({
      close() {
        if (closed) {
          closed.count += 1;
        }
      },
    });
  }

  async function startedClient(): Promise<{
    vision: ReturnType<typeof createIndexTipWorkerClient>;
    worker: FakeWorker;
  }> {
    installFakes();
    const vision = createIndexTipWorkerClient();
    const starting = vision.start();
    const worker = FakeWorker.instances[0];
    if (!worker) {
      throw new Error('worker was not created');
    }
    worker.emit({ type: 'ready' });
    await starting;
    return { vision, worker };
  }

  it('keeps one bitmap in flight and preserves the frame timestamp', async () => {
    const { vision, worker } = await startedClient();
    const first = vision.analyze(fakeVideo(), 40);
    const second = await vision.analyze(fakeVideo(), 41);

    expect(second).toBeNull();
    expect(createdBitmaps).toBe(1);
    expect(worker.posted.filter((message) => frameType(message.data) === 'frame')).toHaveLength(0);

    releaseBitmap();
    await flush();

    const frames = worker.posted.filter((message) => frameType(message.data) === 'frame');
    expect(frames).toHaveLength(1);
    expect(frames[0]?.data).toMatchObject({ type: 'frame', sourceTimestampMs: 40 });
    expect(frames[0]?.transfer).toHaveLength(1);

    worker.emit({
      type: 'observation',
      inferenceMs: 12.5,
      observation: {
        sourceTimestampMs: 40,
        handPresent: false,
        confidence: 0,
      },
    });

    await expect(first).resolves.toEqual({
      sourceTimestampMs: 40,
      handPresent: false,
      confidence: 0,
    });
    expect(vision.lastInferenceMs()).toBe(12.5);

    const third = vision.analyze(fakeVideo(), 90);
    expect(createdBitmaps).toBe(2);
    releaseBitmap();
    await flush();
    worker.emit({
      type: 'observation',
      inferenceMs: 9,
      observation: {
        sourceTimestampMs: 90,
        handPresent: true,
        confidence: 0.8,
        indexTip: { x: 0.2, y: 0.3 },
      },
    });
    await expect(third).resolves.toMatchObject({ sourceTimestampMs: 90 });
    expect(vision.lastInferenceMs()).toBe(9);
  });

  it('closes a bitmap that is still being created when the worker stops', async () => {
    const { vision } = await startedClient();
    const closed = { count: 0 };
    const pending = vision.analyze(fakeVideo(), 10);
    expect(createdBitmaps).toBe(1);

    await vision.stop();
    releaseBitmap(closed);
    await expect(pending).resolves.toBeNull();
    expect(closed.count).toBe(1);
    expect(pendingBitmaps).toHaveLength(0);
  });

  it('rejects start when the worker reports a detector init failure', async () => {
    installFakes();
    const vision = createIndexTipWorkerClient();
    const starting = vision.start();
    const worker = FakeWorker.instances[0];
    if (!worker) {
      throw new Error('worker was not created');
    }
    worker.emit({
      type: 'error',
      code: 'model-load-failed',
      message: 'Hand Landmarker could not be loaded.',
    });

    await expect(starting).rejects.toBeInstanceOf(VisionAdapterError);
    await expect(starting).rejects.toMatchObject({
      code: 'model-load-failed',
      message: 'Hand Landmarker could not be loaded.',
    });
  });

  it('keeps tip visibility, hand scale, and landmarks across the worker boundary', async () => {
    const { vision, worker } = await startedClient();
    const pending = vision.analyze(fakeVideo(), 55);
    releaseBitmap();
    await flush();

    const landmarks = Array.from({ length: 21 }, (_, index) => ({
      x: index / 20,
      y: 1 - index / 20,
    }));

    worker.emit({
      type: 'observation',
      inferenceMs: 6,
      observation: {
        sourceTimestampMs: 55,
        handPresent: true,
        confidence: 0.7,
        indexTip: { x: 0.4, y: 0.6 },
        tipVisibility: 0.66,
        handScaleM: 0.08,
        landmarks,
      },
    });

    const observation = await pending;
    expect(observation?.tipVisibility).toBe(0.66);
    expect(observation?.handScaleM).toBeCloseTo(0.08, 5);
    expect(observation?.landmarks).toEqual(landmarks);
  });

  it('omits malformed, short, long, or non-finite landmarks across the worker boundary', async () => {
    const { vision, worker } = await startedClient();
    const valid = Array.from({ length: 21 }, (_, index) => ({
      x: index / 20,
      y: 0.5,
    }));
    const cases: unknown[] = [
      valid.slice(0, 20),
      [...valid, { x: 0.5, y: 0.5 }],
      valid.map((point, index) => (index === 8 ? { x: Number.NaN, y: point.y } : point)),
      valid.map((point, index) => (index === 8 ? { x: point.x, y: Number.POSITIVE_INFINITY } : point)),
      valid.map((point, index) => (index === 8 ? null : point)),
      'not-an-array',
    ];

    for (const [index, badLandmarks] of cases.entries()) {
      const pending = vision.analyze(fakeVideo(), 100 + index);
      releaseBitmap();
      await flush();

      worker.emit({
        type: 'observation',
        inferenceMs: 5,
        observation: {
          sourceTimestampMs: 100 + index,
          handPresent: true,
          confidence: 0.8,
          indexTip: { x: 0.4, y: 0.6 },
          landmarks: badLandmarks,
        },
      });

      const observation = await pending;
      expect(observation).not.toBeNull();
      expect(observation).not.toHaveProperty('landmarks');
      expect(observation?.landmarks).toBeUndefined();
    }
  });

  it('rejects an in-flight frame when the worker reports an error', async () => {
    const { vision, worker } = await startedClient();
    const pending = vision.analyze(fakeVideo(), 40);
    releaseBitmap();
    await flush();
    expect(worker.posted.filter((message) => frameType(message.data) === 'frame')).toHaveLength(1);

    worker.emit({
      type: 'error',
      code: 'malformed-result',
      message: 'Hand Landmarker returned an unusable frame.',
    });

    await expect(pending).rejects.toBeInstanceOf(VisionAdapterError);
    await expect(pending).rejects.toMatchObject({ code: 'malformed-result' });

    const next = vision.analyze(fakeVideo(), 80);
    releaseBitmap();
    await flush();
    worker.emit({
      type: 'observation',
      inferenceMs: 4,
      observation: {
        sourceTimestampMs: 80,
        handPresent: false,
        confidence: 0,
      },
    });
    await expect(next).resolves.toMatchObject({ sourceTimestampMs: 80 });
  });
});

function frameType(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('type' in data) || typeof data.type !== 'string') {
    return null;
  }
  return data.type;
}
