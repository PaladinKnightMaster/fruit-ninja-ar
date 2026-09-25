/**
 * Canonical 2D gameplay position and displacement.
 *
 * Coordinate space: normalized game coordinates (`normalized-game` in ADR-014).
 * Origin is the top-left of the gameplay area, +x points right, and +y points
 * down. The default range is [0, 1] × [0, 1]. These values are independent of
 * camera resolution and CSS pixels.
 *
 * ADR-008 runs swept slicing in this space. Raw vision landmarks and screen
 * pixels must be converted before they cross this type.
 *
 * The domain-model sketch names this `Vec2`. The coordinate space is in the
 * type name so a bare `{ x, y }` is not the cross-package contract.
 */
export interface NormalizedGameplayVec2 {
  x: number;
  y: number;
}
