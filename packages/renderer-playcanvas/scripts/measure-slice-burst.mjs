/**
 * Browser frame time for the current scene's slice burst.
 * Several pooled fruit, then a split pair for each. Prints measurements.
 * Does not assert a wall-clock budget.
 *
 *   pnpm measure:visual
 */
/* global process, Buffer, URL, console, fetch, setTimeout, window, document, requestAnimationFrame, HTMLCanvasElement */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const port = 5191;
const pageUrl = `http://127.0.0.1:${port}/measure-visual.html`;
const viewport = { width: 1280, height: 720 };

function osLabel() {
  let pretty = `${platform()} ${release()}`;
  try {
    const text = readFileSync('/etc/os-release', 'utf8');
    const match = text.match(/^PRETTY_NAME="(.*)"$/m);
    if (match?.[1]) {
      pretty = match[1];
    }
  } catch {
    // The kernel line below still identifies the host.
  }
  return `${pretty}, ${platform()} ${release()} ${arch()}`;
}

function deviceLabel() {
  const cpu = cpus()[0];
  const ramGiB = Math.round(totalmem() / 1024 ** 3);
  return `${cpu?.model ?? 'unknown'} x${cpus().length}, ${ramGiB} GiB RAM`;
}

function percentile(sorted, p) {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return {
    samples: sorted.length,
    medianMs,
    p95Ms: percentile(sorted, 0.95),
    minMs: sorted[0] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

function splitAlternate(samples) {
  const whole = [];
  const sliced = [];
  samples.forEach((value, index) => {
    if (index % 2 === 0) {
      whole.push(value);
    } else {
      sliced.push(value);
    }
  });
  return { whole: summarize(whole), sliced: summarize(sliced) };
}

function finiteSamples(samples) {
  return Array.isArray(samples) && samples.length > 0 && samples.every((value) => Number.isFinite(value));
}

function paeth(left, up, upLeft) {
  const estimate = left + up - upLeft;
  const distanceLeft = Math.abs(estimate - left);
  const distanceUp = Math.abs(estimate - up);
  const distanceUpLeft = Math.abs(estimate - upLeft);
  if (distanceLeft <= distanceUp && distanceLeft <= distanceUpLeft) {
    return left;
  }
  if (distanceUp <= distanceUpLeft) {
    return up;
  }
  return upLeft;
}

function decodePng(buffer) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[i] !== signature[i]) {
      throw new Error('screenshot is not a png');
    }
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      interlace = data[12] ?? 0;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`unsupported png bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  let input = 0;
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[input] ?? 0;
    input += 1;
    const row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i += 1) {
      const value = raw[input + i] ?? 0;
      const left = i >= channels ? (row[i - channels] ?? 0) : 0;
      const up = previous[i] ?? 0;
      const upLeft = i >= channels ? (previous[i - channels] ?? 0) : 0;
      let decoded = value;
      if (filter === 1) {
        decoded = (value + left) & 255;
      } else if (filter === 2) {
        decoded = (value + up) & 255;
      } else if (filter === 3) {
        decoded = (value + Math.floor((left + up) / 2)) & 255;
      } else if (filter === 4) {
        decoded = (value + paeth(left, up, upLeft)) & 255;
      } else if (filter !== 0) {
        throw new Error(`unsupported png filter ${filter}`);
      }
      row[i] = decoded;
    }
    input += stride;
    row.copy(pixels, y * stride);
    previous = row;
  }
  return { width, height, channels, pixels };
}

function classifyFruit(png) {
  let red = 0;
  let gold = 0;
  const { pixels, channels } = png;
  for (let i = 0; i < pixels.length; i += channels) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    const isAppleOrMelonFlesh = r > 110 && r > g * 1.35 && b < 140;
    const isCitrusSkin = r > 130 && g > 65 && g < 175 && b < 90;
    const isMelonSkin = g > 85 && g > r * 1.25 && g > b * 1.15;
    const isWarmFleshOrFlash = r > 160 && g > 130 && b < 210 && r >= g && g >= b * 0.85;
    if (isAppleOrMelonFlesh || isCitrusSkin || isMelonSkin) {
      red += 1;
    }
    if (isWarmFleshOrFlash || isAppleOrMelonFlesh || isCitrusSkin || isMelonSkin) {
      gold += 1;
    }
  }
  const mid = (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2)) * channels;
  return {
    red,
    gold,
    center: [pixels[mid] ?? 0, pixels[mid + 1] ?? 0, pixels[mid + 2] ?? 0],
  };
}

async function waitForServer(child) {
  const started = Date.now();
  let lastError = 'server did not start';
  while (Date.now() - started < 30_000) {
    if (child.exitCode !== null) {
      throw new Error(`vite exited ${child.exitCode}`);
    }
    try {
      const response = await fetch(pageUrl);
      if (response.ok) {
        return;
      }
      lastError = `vite returned ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'fetch failed';
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
  }
  throw new Error(lastError);
}

async function settleFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve(undefined));
        });
      }),
  );
}

async function main() {
  let stderr = '';
  const server = spawn(
    'pnpm',
    ['exec', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: root,
      detached: process.platform !== 'win32',
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  server.stderr?.on('data', (chunk) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-4000);
  });

  const stopServer = () => {
    if (!server.pid) {
      return;
    }
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      return;
    }
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      server.kill('SIGTERM');
    }
  };

  try {
    await waitForServer(server);
    const browser = await chromium.launch({
      headless: true,
      ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
        : {}),
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    });
    try {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
      await context.grantPermissions(['camera']);
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => {
        pageErrors.push(error.message);
      });
      await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForFunction(
        () => (window.__sliceBurstSeen ?? 0) > 45 || window.__sliceBurstMeasure?.ok === false,
        { timeout: 30_000 },
      );
      const earlyFailure = await page.evaluate(() =>
        window.__sliceBurstMeasure?.ok === false ? window.__sliceBurstMeasure.reason : '',
      );
      if (earlyFailure) {
        throw new Error(earlyFailure);
      }

      await page.evaluate(() => {
        window.__holdSliceBurst?.('whole');
        const visual = document.getElementById('debug-visual');
        if (visual) {
          visual.hidden = true;
        }
      });
      await page.waitForFunction(() => window.__sliceBurstPhase === 'whole');
      await settleFrames(page);
      const wholePng = await page.locator('#game').screenshot({ type: 'png' });
      writeFileSync(join(tmpdir(), 'slice-burst-whole.png'), wholePng);
      const wholeShot = decodePng(wholePng);
      const wholeColors = classifyFruit(wholeShot);

      await page.evaluate(() => {
        window.__holdSliceBurst?.('sliced');
      });
      await page.waitForFunction(() => window.__sliceBurstPhase === 'sliced');
      await settleFrames(page);
      const slicedPng = await page.locator('#game').screenshot({ type: 'png' });
      writeFileSync(join(tmpdir(), 'slice-burst-sliced.png'), slicedPng);
      const slicedShot = decodePng(slicedPng);
      const slicedColors = classifyFruit(slicedShot);

      await page.evaluate(() => {
        const visual = document.getElementById('debug-visual');
        if (visual) {
          visual.hidden = false;
        }
      });
      await settleFrames(page);
      writeFileSync(join(tmpdir(), 'slice-burst-page.png'), await page.screenshot({ type: 'png' }));
      const debugInk = await page.evaluate(() => window.__debugCanvasInk?.() ?? 0);
      const debugHidden = await page.evaluate(() => {
        const visual = document.getElementById('debug-visual');
        return visual instanceof HTMLCanvasElement ? visual.hidden : true;
      });

      await page.evaluate(() => {
        window.__holdSliceBurst?.(null);
        window.__armSliceBurst?.();
      });
      await page.waitForFunction(() => window.__sliceBurstMeasure, { timeout: 60_000 });
      const result = await page.evaluate(() => window.__sliceBurstMeasure);
      if (!result?.ok) {
        throw new Error(result?.reason ?? `measure page failed: ${pageErrors.join('; ')}`);
      }
      if (pageErrors.length > 0) {
        throw new Error(pageErrors.join('; '));
      }
      if (result.burstFruit < 2 || result.burstSplits !== result.burstFruit) {
        throw new Error(`expected several fruit and matching splits, got fruit=${result.burstFruit} splits=${result.burstSplits}`);
      }
      if (result.wholeFruitFrames !== result.measuredFrames / 2 || result.splitPairFrames !== result.measuredFrames / 2) {
        throw new Error(
          `presentation counts whole=${result.wholeFruitFrames} splits=${result.splitPairFrames} frames=${result.measuredFrames}`,
        );
      }
      // One radius-0.08 fruit is about 18k red pixels at 1280×720. Several
      // non-overlapping fruit clear 70k. One split pair is about twice that
      // fruit in gold. These checks confirm the draw, not a time budget.
      if (wholeColors.red < 70_000) {
        throw new Error(`several fruit were not visible (red=${wholeColors.red}, center=${wholeColors.center.join(',')})`);
      }
      if (slicedColors.gold < 140_000) {
        throw new Error(
          `several split pairs were not visible (gold=${slicedColors.gold}, center=${slicedColors.center.join(',')})`,
        );
      }
      if (debugHidden || debugInk < 20) {
        throw new Error(`debug canvas was not drawing (hidden=${debugHidden}, ink=${debugInk})`);
      }
      if (!finiteSamples(result.updateMs) || !finiteSamples(result.frameMs) || !finiteSamples(result.canvasMs)) {
        throw new Error('timing samples were empty or non-finite');
      }
      if (!result.previewDefaultHidden || result.previewIsGameCanvas) {
        throw new Error(
          `preview element was not a hidden non-texture (defaultHidden=${result.previewDefaultHidden}, gameCanvas=${result.previewIsGameCanvas})`,
        );
      }
      if (
        !finiteSamples(result.previewHiddenFrameMs) ||
        !finiteSamples(result.previewShownFrameMs) ||
        result.previewHiddenFrames !== result.previewHiddenFrameMs.length ||
        result.previewShownFrames !== result.previewShownFrameMs.length
      ) {
        throw new Error('preview frame times were empty or non-finite');
      }
      if (result.graphics.backend !== 'WebGL2') {
        throw new Error(`graphics backend ${result.graphics.backend}`);
      }

      const report = {
        device: deviceLabel(),
        os: osLabel(),
        browser: `Chromium ${browser.version()}`,
        userAgent: result.userAgent,
        resolution: result.resolution,
        graphicsBackend: result.graphics.backend,
        graphicsVersion: result.graphics.version,
        graphicsRenderer: result.graphics.renderer,
        graphicsVendor: result.graphics.vendor,
        scenario:
          'Current scene pool. Eight active fruit, then eight prepared fruit-sliced events and their split pairs. The page alternates those two presentations. Debug canvas on. The camera element is checked with setDebugPreview(false) for the first half of the measured frames and setDebugPreview(true) for the second half, and stays hidden (display:none per ADR-018) across both halves. The video is a DOM element, not a game texture. The renderer does not decide the slices.',
        debugStartedOff: result.debugStartedOff,
        previewDefaultHidden: result.previewDefaultHidden,
        previewHiddenFrames: result.previewHiddenFrames,
        previewShownFrames: result.previewShownFrames,
        previewIsGameCanvas: result.previewIsGameCanvas,
        measuredFrames: result.measuredFrames,
        burstFruit: result.burstFruit,
        burstSplits: result.burstSplits,
        wholeFruitFrames: result.wholeFruitFrames,
        splitPairFrames: result.splitPairFrames,
        pointerFrames: result.pointerFrames,
        debugCanvasInk: result.debugCanvasInk,
        screenshot: {
          wholeRedPixels: wholeColors.red,
          slicedGoldPixels: slicedColors.gold,
          debugInk,
        },
        playCanvasUpdate: summarize(result.updateMs),
        playCanvasFrame: summarize(result.frameMs),
        playCanvasFramePreviewHidden: summarize(result.previewHiddenFrameMs),
        playCanvasFramePreviewShown: summarize(result.previewShownFrameMs),
        debugCanvas: summarize(result.canvasMs),
        playCanvasUpdateByPresentation: splitAlternate(result.updateMs),
        playCanvasFrameByPresentation: splitAlternate(result.frameMs),
        debugCanvasByPresentation: splitAlternate(result.canvasMs),
        assertsWallClockBudget: false,
      };
      console.log(JSON.stringify(report, null, 2));
    } finally {
      await browser.close();
    }
  } catch (error) {
    if (stderr.trim()) {
      console.error(stderr.trim());
    }
    throw error;
  } finally {
    stopServer();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
