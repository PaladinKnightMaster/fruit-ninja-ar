/**
 * Player-facing graphics label for a local debug report.
 * WebGL2 is the baseline. The unmasked renderer string is the browser's
 * own device name, such as SwiftShader, and is empty when the browser hides it.
 */
export function graphicsBackendLabel(deviceType: string, unmaskedRenderer: string | null): string {
  const kind = deviceType === 'webgl2' ? 'WebGL2' : deviceType === 'webgpu' ? 'WebGPU' : deviceType;
  if (unmaskedRenderer === null || unmaskedRenderer.trim() === '') {
    return kind;
  }
  return `${kind}; ${unmaskedRenderer}`;
}
