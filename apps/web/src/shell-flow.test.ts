import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { menuInstruction, resultsSummary } from './shell-flow';

describe('shell flow', () => {
  it('uses one instruction and a results sentence', () => {
    expect(menuInstruction).toBe('Use your index finger to slice.');
    expect(resultsSummary(0)).toBe('You sliced 0 fruits.');
    expect(resultsSummary(1)).toBe('You sliced 1 fruit.');
    expect(resultsSummary(4)).toBe('You sliced 4 fruits.');
    expect(resultsSummary(Number.NaN)).toBe('You sliced 0 fruits.');
  });

  it('starts from the menu without a debug control', () => {
    const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
    expect(html).toContain('id="start-play"');
    expect(html).toContain('id="play-again"');
    expect(html).toContain('id="finish-round"');
    expect(html).toContain(menuInstruction);
    expect(html).not.toContain('id="debug-toggle"');
    expect(html).not.toContain('id="camera-preview-toggle"');
  });
});
