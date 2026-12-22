import { expect, test } from '@playwright/test';

test.describe('Camera Slice app shell', () => {
  test('starts a mouse round, shows arcade HUD, finishes round, and returns to menu', async ({
    page,
  }) => {
    await page.goto('/');

    const menu = page.locator('#menu');
    const startCamera = page.locator('#start-camera');
    const startMouse = page.locator('#start-mouse');
    const score = page.locator('#score');
    const roundHud = page.locator('#round-hud');
    const finishRound = page.locator('#finish-round');
    const results = page.locator('#results');
    const resultsSummary = page.locator('#results-summary');
    const playAgain = page.locator('#play-again');

    await expect(menu).toBeVisible();
    await expect(startCamera).toBeEnabled();
    await expect(startMouse).toBeEnabled();
    await expect(startCamera).toHaveText('Start camera and move your index finger to slice.');
    await expect(startMouse).toHaveText('Drag the cursor to slice.');

    const audioMuteToggle = page.locator('#audio-mute-toggle');
    await expect(audioMuteToggle).toHaveText('Sound: ON [M]');
    await audioMuteToggle.click();
    await expect(audioMuteToggle).toHaveText('Muted [M]');
    await expect(audioMuteToggle).toHaveAttribute('aria-pressed', 'true');

    const steelPill = page.locator('.blade-pill[data-blade="steel"]');
    const bambooPill = page.locator('.blade-pill[data-blade="bamboo"]');
    const sakuraPill = page.locator('.blade-pill[data-blade="sakura"]');
    const bladeDescription = page.locator('#blade-description');
    await expect(steelPill).toHaveAttribute('aria-pressed', 'true');
    await expect(sakuraPill).toHaveAttribute('data-locked', 'true');
    await bambooPill.click();
    await expect(bambooPill).toHaveAttribute('aria-pressed', 'true');
    await expect(bladeDescription).toContainText('Jade Bamboo');

    const dualBladeToggle = page.locator('#dual-blade-toggle');
    await expect(dualBladeToggle).toHaveAttribute('aria-pressed', 'false');
    await dualBladeToggle.click();
    await expect(dualBladeToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(dualBladeToggle).toContainText('BETA: ON');

    await startMouse.click();

    await expect(menu).toBeHidden();
    await expect(score).toBeVisible();
    await expect(roundHud).toBeVisible();
    await expect(finishRound).toBeVisible();

    // Perform a fast horizontal swipe across the canvas.
    const box = await page.locator('#game').boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.45);
      await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.45, { steps: 4 });
    }

    await finishRound.click();

    await expect(results).toBeVisible();
    await expect(resultsSummary).toContainText('You sliced');

    await playAgain.click();
    await expect(menu).toBeVisible();
  });

  test('recovers cleanly when camera permission is denied and allows mouse fallback', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () =>
            Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
        },
      });
    });

    await page.goto('/');

    const startCamera = page.locator('#start-camera');
    const startMouse = page.locator('#start-mouse');
    const cameraStatus = page.locator('#camera-status');

    await expect(startCamera).toBeEnabled();
    await startCamera.click();

    await expect(cameraStatus).toBeVisible();
    await expect(cameraStatus).toContainText('Camera permission was denied.');
    await expect(startCamera).toBeEnabled();
    await expect(startMouse).toBeEnabled();
  });
});
