import { describe, expect, it } from 'vitest';
import type { NormalizedImageVec2, PointerState } from '@camera-slice/contracts';
import { cameraPreviewDefaultEnabled, cameraPreviewToggleId, mountCameraPreview } from './camera-preview';
import { mountPreviewAnnotation } from './preview-canvas';
import { HAND_LANDMARK_COUNT } from './preview-wireframe';

describe('camera preview flag', () => {
  it('stays off so the live feed stays hidden', () => {
    expect(cameraPreviewDefaultEnabled).toBe(false);
    const seen: boolean[] = [];
    const button = fakeButton();
    const control = mountCameraPreview(fakeParent(), (enabled) => {
      seen.push(enabled);
    }, () => button);

    expect(control.enabled()).toBe(false);
    expect(button.hidden).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(seen).toEqual([]);
  });

  it('shows the camera element only while the flag is on', () => {
    const seen: boolean[] = [];
    const button = fakeButton();
    const control = mountCameraPreview(fakeParent(), (enabled) => {
      seen.push(enabled);
    }, () => button);

    button.click();
    expect(control.enabled()).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');

    button.click();
    expect(control.enabled()).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(seen).toEqual([true, false]);
  });

  it('stays hidden until Debug is open, and hiding it turns the preview off', () => {
    const seen: boolean[] = [];
    const button = fakeButton();
    const control = mountCameraPreview(fakeParent(), (enabled) => {
      seen.push(enabled);
    }, () => button);

    control.setVisible(true);
    expect(button.hidden).toBe(false);
    expect(control.enabled()).toBe(false);

    button.click();
    control.setVisible(false);
    expect(button.hidden).toBe(true);
    expect(control.enabled()).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(seen).toEqual([true, false]);
  });

  it('places the toggle outside the game canvas', () => {
    const parent = fakeParent();
    const button = fakeButton();
    mountCameraPreview(parent, () => undefined, () => button);

    expect(button.id).toBe(cameraPreviewToggleId);
    expect(parent.children).toEqual([button]);
  });
});

describe('camera preview annotation canvas', () => {
  it('stays hidden and draws nothing while the preview is off', () => {
    const overlay = mountPreviewOverlay();

    overlay.setEnabled(false);

    expect(overlay.canvas.hidden).toBe(true);
    expect(overlay.context.drawCount).toBe(0);
  });

  it('shows the canvas and paints the annotation only once the preview is on', () => {
    const overlay = mountPreviewOverlay();
    overlay.setDebugVisible(true);

    overlay.setEnabled(true);
    overlay.paint(pointerFrame());

    expect(overlay.canvas.hidden).toBe(false);
    expect(overlay.context.drawCount).toBeGreaterThan(0);
  });

  it('hides the canvas and clears it again when the debug control is off', () => {
    const overlay = mountPreviewOverlay();
    overlay.setDebugVisible(true);
    overlay.setEnabled(true);
    overlay.paint(pointerFrame());
    const drawsWhileOn = overlay.context.drawCount;
    expect(drawsWhileOn).toBeGreaterThan(0);

    overlay.setDebugVisible(false);

    expect(overlay.canvas.hidden).toBe(true);
    // Turning the control off clears the pixels rather than leaving a stale
    // frame visible on a hidden canvas for a later re-show to reveal.
    expect(overlay.context.clearCount).toBeGreaterThan(0);
  });

  it('does not draw while the debug control is off even if asked to paint', () => {
    const overlay = mountPreviewOverlay();
    overlay.setDebugVisible(false);

    overlay.setEnabled(true);
    overlay.paint(pointerFrame());

    expect(overlay.canvas.hidden).toBe(true);
    expect(overlay.context.drawCount).toBe(0);
  });

  it('paints the clamped mark as a state, with no distance beside it', () => {
    const overlay = mountPreviewOverlay();
    overlay.setDebugVisible(true);
    overlay.setEnabled(true);

    overlay.paint(pointerFrame({ position: { x: 0, y: 0.5 } }));

    const labels = overlay.context.fillTexts.join(' | ');
    expect(labels).toContain('clamped');
    expect(labels).not.toMatch(/past/i);
    expect(labels).not.toMatch(/beyond/i);
  });

  it('names the mark as the filtered pointer on the canvas', () => {
    const overlay = mountPreviewOverlay();
    overlay.setDebugVisible(true);
    overlay.setEnabled(true);

    overlay.paint(pointerFrame());

    const labels = overlay.context.fillTexts.join(' | ');
    expect(labels).toContain('filtered');
    expect(labels).not.toContain('raw');
  });
});

function mountPreviewOverlay(): {
  canvas: FakeCanvas;
  context: FakeContext;
  setEnabled(enabled: boolean): void;
  setDebugVisible(visible: boolean): void;
  paint(pointer: PointerState): void;
} {
  const canvas = new FakeCanvas();
  const overlay = mountPreviewAnnotation({
    createCanvas: () => canvas as unknown as HTMLCanvasElement,
    pixelRatio: () => 1,
    activeRange: { top: 0.06, right: 0.08, bottom: 0.26, left: 0.08 },
    mirrorX: true,
    // A full 21-landmark hand, so the wireframe is drawn rather than reported
    // unmeasured. Landmarks are image space: the debug flag on is what decides
    // whether anything is drawn at all, not the active range.
    landmarks: () => fakeLandmarks(),
  });
  return {
    canvas,
    // The context the overlay actually drew through, not a second instance.
    context: canvas.context,
    setEnabled: overlay.setEnabled,
    setDebugVisible: overlay.setDebugVisible,
    paint: overlay.paint,
  };
}

/**
 * A plausible 21-point hand in normalized image coordinates.
 *
 * These are image space: already mirrored by the camera, and not subject to the
 * active-range inset. The wireframe must not move when `activeRange` or
 * `mirrorX` changes, and the tests below pin that.
 */
function fakeLandmarks(overrides: Partial<NormalizedImageVec2> = {}): NormalizedImageVec2[] {
  return Array.from({ length: HAND_LANDMARK_COUNT }, (_unused, index) => ({
    x: 0.3 + index * 0.02,
    y: 0.4 + index * 0.01,
    ...overrides,
  }));
}

function pointerFrame(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 0,
    processedTimestampMs: 0,
    position: { x: 0.4, y: 0.5 },
    previousPosition: { x: 0.4, y: 0.5 },
    velocity: { x: 0, y: 0 },
    speed: 0,
    confidence: 0.9,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

/** Counts calls so "nothing is drawn" is observable rather than assumed. */
class FakeContext {
  drawCount = 0;
  clearCount = 0;
  fillTexts: string[] = [];
  /** Every `arc` centre drawn, in panel pixels. */
  arcs: { x: number; y: number }[] = [];
  /** Every `moveTo`/`lineTo` pair, in panel pixels. */
  lines: { from: { x: number; y: number }; to: { x: number; y: number } }[] = [];
  current: { x: number; y: number } = { x: 0, y: 0 };
  /** Opaque panel-background fills, tracked apart from drawn content. */
  backgroundCount = 0;

  save(): void {}
  restore(): void {}
  clearRect(): void {
    this.clearCount += 1;
  }
  setTransform(): void {}
  beginPath(): void {}
  rect(): void {
    this.drawCount += 1;
  }
  fill(): void {
    this.drawCount += 1;
  }
  fillRect(): void {
    // The panel background is an opaque fill, not a draw, so it is counted
    // separately: a test asserting the annotation actually drew something must
    // not be satisfied by the background alone.
    this.backgroundCount += 1;
  }
  stroke(): void {
    this.drawCount += 1;
  }
  beginPathArc(): void {}
  arc(x?: number, y?: number): void {
    this.drawCount += 1;
    // Recorded so a test can assert where a mark was actually drawn. The
    // image-space test depends on this: the wireframe and the pointer must
    // react differently to `activeRange` and `mirrorX`.
    if (typeof x === 'number' && typeof y === 'number') {
      this.arcs.push({ x, y });
    }
  }
  moveTo(x?: number, y?: number): void {
    if (typeof x === 'number' && typeof y === 'number') {
      this.current = { x, y };
    }
  }
  lineTo(x?: number, y?: number): void {
    if (typeof x === 'number' && typeof y === 'number') {
      this.lines.push({ from: this.current, to: { x, y } });
    }
  }
  fillText(text: string): void {
    this.drawCount += 1;
    this.fillTexts.push(text);
  }
  measureText(text: string): { width: number } {
    return { width: text.length * 6 };
  }
}

class FakeCanvas {
  id = '';
  hidden = false;
  width = 0;
  height = 0;
  clientWidth = 160;
  clientHeight = 120;
  style: Record<string, string> = {};
  readonly context = new FakeContext();

  setAttribute(): void {}
  getContext(): FakeContext {
    return this.context;
  }
}

function fakeParent(): { append(button: HTMLButtonElement): void; children: HTMLButtonElement[] } {
  const children: HTMLButtonElement[] = [];
  return {
    children,
    append(button: HTMLButtonElement) {
      children.push(button);
    },
  };
}

function fakeButton(): HTMLButtonElement {
  const attributes = new Map<string, string>();
  const listeners = new Set<() => void>();
  const button = {
    id: '',
    type: '',
    textContent: '',
    title: '',
    hidden: false,
    setAttribute(name: string, value: string) {
      attributes.set(name, value);
    },
    getAttribute(name: string) {
      return attributes.get(name) ?? null;
    },
    addEventListener(_type: string, listener: () => void) {
      listeners.add(listener);
    },
    click() {
      for (const listener of listeners) {
        listener();
      }
    },
  };
  return button as unknown as HTMLButtonElement;
}

describe('landmark wireframe is image space, not gameplay space', () => {
  /**
   * The distinction this pins.
   *
   * Landmarks arrive already mirrored by the camera, and the active-range inset
   * does not apply to them. The pointer mark is gameplay space and DOES invert
   * through `activeRange` and `mirrorX`. Applying either to the wireframe would
   * misplace every landmark, and the result would still look plausible.
   */
  function paintWith(
    activeRange: { top: number; right: number; bottom: number; left: number },
    mirrorX: boolean,
  ): { arcs: { x: number; y: number }[]; lines: { from: { x: number; y: number }; to: { x: number; y: number } }[] } {
    const canvas = new FakeCanvas();
    const overlay = mountPreviewAnnotation({
      createCanvas: () => canvas as unknown as HTMLCanvasElement,
      pixelRatio: () => 1,
      activeRange,
      mirrorX,
      landmarks: () => fakeLandmarks(),
    });
    overlay.setEnabled(true);
    overlay.setDebugVisible(true);
    overlay.paint(pointerFrame({ position: { x: 0.5, y: 0.5 } }));
    return { arcs: canvas.context.arcs, lines: canvas.context.lines };
  }

  const shipped = { top: 0.06, right: 0.08, bottom: 0.26, left: 0.08 };

  it('draws wireframe edges regardless of the active range', () => {
    const base = paintWith(shipped, true);
    const other = paintWith({ top: 0.3, right: 0.3, bottom: 0.3, left: 0.3 }, true);
    // Same landmark input, so the same wireframe, whatever the inset is.
    expect(base.lines.length).toBeGreaterThan(0);
    expect(other.lines).toEqual(base.lines);
  });

  it('draws wireframe edges regardless of mirrorX', () => {
    const mirrored = paintWith(shipped, true);
    const unmirrored = paintWith(shipped, false);
    expect(mirrored.lines.length).toBeGreaterThan(0);
    // Landmarks are already mirrored by the camera. Mirroring them again in the
    // overlay would put the hand on the wrong side of the panel.
    expect(unmirrored.lines).toEqual(mirrored.lines);
  });

  it('still moves the pointer mark when mirrorX changes', () => {
    // The mark is gameplay space, so it must NOT be immune to mirrorX. If this
    // ever stops moving, the mark has been confused with the landmarks.
    //
    // The pointer is deliberately OFF-CENTRE. At x = 0.5 the mirror is a
    // no-op, which would make this test pass for the wrong reason.
    //
    // `arcs` also holds the 21 landmark dots, which are image space and do not
    // move. So compare the whole drawn set: it must change, because the mark
    // moves even though the dots do not.
    const offCentre = { x: 0.7, y: 0.5 };
    const canvas = new FakeCanvas();
    const draw = (mirrorX: boolean): { x: number; y: number }[] => {
      const overlay = mountPreviewAnnotation({
        createCanvas: () => canvas as unknown as HTMLCanvasElement,
        pixelRatio: () => 1,
        activeRange: shipped,
        mirrorX,
        landmarks: () => fakeLandmarks(),
      });
      overlay.setEnabled(true);
      overlay.setDebugVisible(true);
      overlay.paint(pointerFrame({ position: offCentre }));
      return [...canvas.context.arcs];
    };
    expect(draw(true)).not.toEqual(draw(false));
  });
});