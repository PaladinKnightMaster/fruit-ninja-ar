import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  cameraChoiceLabel,
  mouseChoiceLabel,
  resultsSummary,
  roundAccuracyPercent,
} from './shell-flow';

describe('shell flow', () => {
  it('offers camera and mouse before a round, then a results sentence', () => {
    expect(cameraChoiceLabel).toBe('Start camera and move your index finger to slice.');
    expect(mouseChoiceLabel).toBe('Drag the cursor to slice.');
    expect(resultsSummary(0)).toBe('You sliced 0 fruits.');
    expect(resultsSummary(1)).toBe('You sliced 1 fruit.');
    expect(resultsSummary(4)).toBe('You sliced 4 fruits.');
    expect(resultsSummary(6, 3)).toBe('You sliced 6 fruits. Best combo: ×3!');
    expect(
      resultsSummary(9, {
        bestCombo: 3,
        endReason: 'strikes',
        bestScore: 9,
        isNewBest: true,
      }),
    ).toBe('Three misses! You sliced 9 fruits. Best combo: ×3! New best!');
    expect(
      resultsSummary(10, {
        bestCombo: 4,
        comboBonusScore: 5,
        missedFruits: 2,
        endReason: 'time-up',
        bestScore: 15,
        isNewBest: true,
      }),
    ).toBe(
      'Time up! You sliced 10 fruits. Best combo: ×4! Combo bonus: +5 (15 pts). Accuracy: 83%. New best!',
    );
    expect(roundAccuracyPercent(10, 2)).toBe(83);
    expect(roundAccuracyPercent(0, 0)).toBeNull();
    expect(
      resultsSummary(5, {
        bestCombo: 1,
        endReason: 'time-up',
        bestScore: 12,
        isNewBest: false,
      }),
    ).toBe('Time up! You sliced 5 fruits. Best: 12.');
    expect(resultsSummary(Number.NaN)).toBe('You sliced 0 fruits.');
  });

  it('starts from the two choices without a debug control in the page', () => {
    const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
    expect(html).toContain('id="start-camera"');
    expect(html).toContain('id="start-mouse"');
    expect(html).toContain('id="play-again"');
    expect(html).toContain('id="finish-round"');
    expect(html).toContain(cameraChoiceLabel);
    expect(html).toContain(mouseChoiceLabel);
    expect(html).not.toContain('Use your index finger to slice.');
    expect(html).not.toContain('id="start-play"');
    expect(html).not.toContain('id="debug-toggle"');
    expect(html).not.toContain('id="camera-preview-toggle"');
    expect(html).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(html).toContain('rel="icon" type="image/svg+xml" href="./icon.svg"');

    const manifestRaw = readFileSync(
      fileURLToPath(new URL('../public/manifest.webmanifest', import.meta.url)),
      'utf8',
    );
    const manifest = JSON.parse(manifestRaw) as {
      short_name?: string;
      display?: string;
      start_url?: string;
    };
    expect(manifest.short_name).toBe('Camera Slice');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
  });
});
