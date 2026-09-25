# MVP User Flows

## Flow A — First launch

1. Load landing/game shell.
2. Show two choices. A round starts only after one of them.
3. **Start camera and move your index finger to slice.** Requests camera permission.
4. **Drag the cursor to slice.** Starts mouse play without opening the camera.
5. On grant, initialize camera and hand tracker.
6. Show tracking status.
7. When a hand is acquired, show pointer.
8. Begin target/fruit spawning.
9. User slices fruit.
10. Show score/hit feedback.

## Flow B — Permission denied

1. User selects **Start camera and move your index finger to slice.**
2. Browser denies permission.
3. App explains that camera access is required for hand control.
4. Offer:
   - retry camera
   - **Drag the cursor to slice.**
5. Do not repeatedly prompt without another explicit user action.

## Flow C — No hand found

1. Camera active.
2. Tracker returns no valid hand.
3. State = `searching` or `lost`.
4. Pointer cannot slice.
5. UI shows lightweight guidance such as "Show one hand to the camera."
6. On acquisition, begin a new path with no connection from stale coordinates.

## Flow D — Temporary tracking loss

1. State = `tracked`.
2. Valid samples stop briefly.
3. State becomes `temporarily-lost`.
4. Slash generation stops immediately.
5. If hand returns within the grace period:
   - reset previous point
   - state becomes `tracked`
   - next movement starts a new path
6. If not, transition to `lost`.

## Flow E — Camera ends unexpectedly

1. Media stream ends or fails.
2. Provider transitions to `lost`.
3. Game prevents camera-generated slices.
4. Present retry/fallback controls.
5. Game loop itself does not crash.

## Flow F — Debug replay

1. Developer chooses a recorded pointer fixture.
2. Live camera/tracker are bypassed.
3. Replay samples feed `PointerProvider`.
4. Game executes with deterministic simulation settings.
5. Collision/event results are compared with expected output.
