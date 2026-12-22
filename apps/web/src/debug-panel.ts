import type { FruitState, PointerState } from '@camera-slice/contracts';
import type { GameDebugCounters } from '@camera-slice/game-core';
import type { InputQualitySnapshot } from '@camera-slice/input-core';
import {
  countActiveFruit,
  debugVisualDefaultEnabled,
  debugVisualModel,
  formatDebugOverlay,
} from './debug-overlay';
import type { DebugVisionStats, DebugVisualModel } from './debug-overlay';

export interface DebugFrame {
  counters: GameDebugCounters;
  pointer: PointerState | null;
  fruits: readonly FruitState[];
  vision: DebugVisionStats | null;
  quality: InputQualitySnapshot | null;
}

export interface DebugCanvasRecord {
  /** Milliseconds spent drawing the collider and swept-segment canvas. */
  canvasMs: number;
}

export interface DebugPanelOptions {
  /**
   * Measurement hook. The game shell does not pass this.
   * It runs only after a paint while the debug control is on.
   */
  recordCanvas?: (record: DebugCanvasRecord) => void;
  /** Fired after the control changes. The overlay stays a live view. */
  onVisibleChange?: (visible: boolean) => void;
}

export interface DebugPanel {
  visible(): boolean;
  /** True only when the developer explicitly enables endless soak mode (disables 60s/3-strike auto-end). */
  soakMode(): boolean;
  paint(frame: DebugFrame): void;
}

/**
 * Development overlay. The control starts off, and neither the text nor the
 * collider/segment canvas is shown until it is turned on.
 */
export function mountDevelopmentDebug(parent: ParentNode, options?: DebugPanelOptions): DebugPanel {
  const toggle = document.createElement('button');
  toggle.id = 'debug-toggle';
  toggle.type = 'button';
  toggle.textContent = 'Debug';
  toggle.title = 'Show debug counters and the collision visual';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.setAttribute('aria-controls', 'debug-overlay');

  const overlay = document.createElement('pre');
  overlay.id = 'debug-overlay';
  overlay.hidden = true;

  const visual = document.createElement('canvas');
  visual.id = 'debug-visual';
  visual.hidden = true;
  visual.setAttribute('aria-hidden', 'true');

  const soakToggle = document.createElement('button');
  soakToggle.id = 'debug-soak-toggle';
  soakToggle.type = 'button';
  soakToggle.hidden = true;
  soakToggle.textContent = 'Soak: Off';
  soakToggle.title = 'Disable 60s timer and 3-strike round auto-end for long soak sessions';
  soakToggle.setAttribute('aria-pressed', 'false');

  parent.append(visual, overlay, toggle, soakToggle);

  let enabled = debugVisualDefaultEnabled;
  let soakEnabled = false;
  const recordCanvas = options?.recordCanvas;
  const onVisibleChange = options?.onVisibleChange;

  function syncSoakButton(): void {
    soakToggle.hidden = !enabled;
    soakToggle.setAttribute('aria-pressed', soakEnabled ? 'true' : 'false');
    soakToggle.textContent = soakEnabled ? 'Soak: Endless' : 'Soak: Off';
  }

  soakToggle.addEventListener('click', () => {
    soakEnabled = !soakEnabled;
    syncSoakButton();
  });

  function setEnabled(next: boolean): void {
    enabled = next;
    toggle.setAttribute('aria-pressed', next ? 'true' : 'false');
    overlay.hidden = !next;
    visual.hidden = !next;
    if (!next) {
      soakEnabled = false;
      overlay.textContent = '';
      clearCanvas(visual);
    }
    syncSoakButton();
    onVisibleChange?.(next);
  }

  toggle.addEventListener('click', () => {
    setEnabled(!enabled);
  });

  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (event.key !== 'd' && event.key !== 'D') {
      return;
    }
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      return;
    }
    setEnabled(!enabled);
  });

  return {
    visible(): boolean {
      return enabled;
    },
    soakMode(): boolean {
      return enabled && soakEnabled;
    },
    paint(frame: DebugFrame): void {
      if (!enabled) {
        return;
      }
      overlay.textContent = formatDebugOverlay({
        visible: true,
        counters: frame.counters,
        pointer: frame.pointer,
        activeFruitCount: countActiveFruit(frame.fruits),
        vision: frame.vision,
        quality: frame.quality,
      });
      const draw = (): void => {
        paintVisual(visual, debugVisualModel(true, frame.pointer, frame.fruits));
      };
      if (!recordCanvas) {
        draw();
        return;
      }
      const startedAt = performance.now();
      draw();
      recordCanvas({ canvasMs: performance.now() - startedAt });
    },
  };
}

function clearCanvas(visual: HTMLCanvasElement): void {
  const context = visual.getContext('2d');
  if (!context) {
    return;
  }
  context.clearRect(0, 0, visual.width, visual.height);
}

function paintVisual(visual: HTMLCanvasElement, model: DebugVisualModel): void {
  const width = visual.clientWidth;
  const height = visual.clientHeight;
  const context = visual.getContext('2d');
  if (!context || !(width > 0) || !(height > 0)) {
    return;
  }
  const pixelRatio = window.devicePixelRatio || 1;
  const bufferWidth = Math.max(1, Math.round(width * pixelRatio));
  const bufferHeight = Math.max(1, Math.round(height * pixelRatio));
  if (visual.width !== bufferWidth || visual.height !== bufferHeight) {
    visual.width = bufferWidth;
    visual.height = bufferHeight;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.lineWidth = 2;
  if (model.stroke) {
    context.strokeStyle = 'rgba(245, 245, 245, 0.9)';
    context.beginPath();
    context.moveTo(model.stroke.x1 * width, model.stroke.y1 * height);
    context.lineTo(model.stroke.x2 * width, model.stroke.y2 * height);
    context.stroke();
  }
  context.strokeStyle = 'rgba(255, 196, 87, 0.95)';
  for (const collider of model.colliders) {
    context.beginPath();
    context.ellipse(
      collider.x * width,
      collider.y * height,
      collider.radius * width,
      collider.radius * height,
      0,
      0,
      Math.PI * 2,
    );
    context.stroke();
  }
}
