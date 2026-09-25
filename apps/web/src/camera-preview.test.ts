import { describe, expect, it } from 'vitest';
import { cameraPreviewDefaultEnabled, cameraPreviewToggleId, mountCameraPreview } from './camera-preview';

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
