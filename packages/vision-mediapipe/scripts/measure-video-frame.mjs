/**
 * Browser time for requestVideoFrameCallback → analyze → Hand Landmarker.
 * Prints measurements. Does not assert a wall-clock budget.
 *
 *   pnpm measure:video-frame
 */
/* global process, URL, console, fetch, setTimeout, window */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const port = 5192;
const pageUrl = `http://127.0.0.1:${port}/measure-video-frame.html`;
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

function finiteSamples(samples) {
  return Array.isArray(samples) && samples.length > 0 && samples.every((value) => Number.isFinite(value));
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

async function main() {
  let stderr = '';
  const server = spawn(
    'pnpm',
    ['exec', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  server.stderr?.on('data', (chunk) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-4000);
  });

  const stopServer = () => {
    if (!server.pid) {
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
      await page.waitForFunction(() => window.__videoFrameMeasure, { timeout: 90_000 });
      const result = await page.evaluate(() => window.__videoFrameMeasure);
      if (!result?.ok) {
        throw new Error(result?.reason ?? `measure page failed: ${pageErrors.join('; ')}`);
      }
      if (pageErrors.length > 0) {
        throw new Error(pageErrors.join('; '));
      }
      if (result.scheduler !== 'requestVideoFrameCallback') {
        throw new Error(`scheduler ${result.scheduler}`);
      }
      if (!result.previewHidden || result.gameTexture !== false) {
        throw new Error('the measured video was visible or used as a game texture');
      }
      if (!result.sourceTimestampFinite) {
        throw new Error('source timestamps were not finite');
      }
      if (!finiteSamples(result.pathMs) || !finiteSamples(result.inferenceMs)) {
        throw new Error('timing samples were empty or non-finite');
      }
      if (result.pathMs.length !== result.measuredSamples || result.inferenceMs.length !== result.measuredSamples) {
        throw new Error('sample count did not match the measured path');
      }

      const steadyPath = result.pathMs.slice(1);
      const steadyInference = result.inferenceMs.slice(1);
      const report = {
        device: deviceLabel(),
        os: osLabel(),
        browser: `Chromium ${browser.version()}`,
        userAgent: result.userAgent,
        runtime: `Chromium ${browser.version()}`,
        resolution: {
          viewport: result.resolution,
          frameWidth: result.frameWidth,
          frameHeight: result.frameHeight,
        },
        graphicsBackend: result.graphics.backend,
        graphicsVersion: result.graphics.version,
        graphicsRenderer: result.graphics.renderer,
        graphicsVendor: result.graphics.vendor,
        delegate: result.delegate,
        scheduler: result.scheduler,
        previewHidden: result.previewHidden,
        gameTexture: result.gameTexture,
        scenario:
          'Hidden camera element, fake Chromium camera, no physical camera. Each new video frame is scheduled with requestVideoFrameCallback, delivered by the camera capture, and analyzed by the main-thread Hand Landmarker (detectForVideo, CPU delegate, one hand). Debug preview stays off. The video is not a game texture. Phase 0 Node hot-path numbers do not include this path. The first sample is warmup; steady excludes it. Wall-clock numbers are not a CI assertion.',
        before:
          'No prior sample. Phase 0 pnpm measure:hot-path is Node simulation only and does not call requestVideoFrameCallback or Hand Landmarker.',
        measuredSamples: result.measuredSamples,
        sourceTimestamps: {
          firstMs: result.firstSourceTimestampMs,
          lastMs: result.lastSourceTimestampMs,
        },
        warmup: {
          pathMs: result.pathMs[0] ?? null,
          inferenceMs: result.inferenceMs[0] ?? null,
        },
        videoFramePath: summarize(result.pathMs),
        handLandmarker: summarize(result.inferenceMs),
        videoFramePathSteady: summarize(steadyPath),
        handLandmarkerSteady: summarize(steadyInference),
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
