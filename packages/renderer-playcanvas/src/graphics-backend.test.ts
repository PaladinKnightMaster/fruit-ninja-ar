import { describe, expect, it } from 'vitest';
import { graphicsBackendLabel } from './graphics-backend';

describe('graphics backend label', () => {
  it('names WebGL2 and the unmasked renderer when the browser provides one', () => {
    expect(graphicsBackendLabel('webgl2', 'ANGLE (SwiftShader)')).toBe('WebGL2; ANGLE (SwiftShader)');
    expect(graphicsBackendLabel('webgpu', null)).toBe('WebGPU');
    expect(graphicsBackendLabel('webgl2', '   ')).toBe('WebGL2');
  });
});
