import { describe, expect, it } from 'vitest';
import { packageId } from './index';

describe('@camera-slice/contracts', () => {
  it('is the shared contract package', () => {
    expect(packageId).toBe('@camera-slice/contracts');
  });
});
