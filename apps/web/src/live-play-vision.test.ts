import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const mainSource = readFileSync(fileURLToPath(new URL('./main.ts', import.meta.url)), 'utf8');

describe('live play vision', () => {
  it('uses the vision worker instead of the main-thread landmarker', () => {
    expect(mainSource).toContain('createIndexTipWorkerClient');
    expect(mainSource).not.toContain('createIndexTipVision');
  });

  it('keeps the render callback free of an inference await', () => {
    const start = mainSource.indexOf('activeScene.start(');
    const end = mainSource.indexOf('cameraControls.button.addEventListener');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const callback = mainSource.slice(start, end);
    expect(callback).not.toContain('await');
    expect(callback).not.toContain('analyze(');
  });
});
