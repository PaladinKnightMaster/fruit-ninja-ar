/**
 * Browser time for the Phase 4 vision path.
 * Prints measurements. Does not assert a wall-clock budget.
 *
 *   pnpm measure:phase4
 *   node packages/vision-mediapipe/scripts/measure-phase4.mjs --sample-ms=20000 --soak-ms=600000
 *   node packages/vision-mediapipe/scripts/measure-phase4.mjs --only=fruit --sample-ms=20000
 */
/* global process, URL, console, fetch, setTimeout, window */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const port = 5194;
const viewport = { width: 1280, height: 720 };
const sampleMs = readArg('sample-ms', 20_000);
const soakMs = readArg('soak-ms', 600_000);
const only = readStringArg('only');

function readStringArg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
}

function readArg(name, fallback) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  if (!found) {
    return fallback;
  }
  const value = Number(found.slice(prefix.length));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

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

function median(values) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

async function readCounters(client) {
  const payload = await client.send('Performance.getMetrics');
  const metrics = Array.isArray(payload?.metrics) ? payload.metrics : [];
  const read = (name) => {
    const found = metrics.find((metric) => metric?.name === name);
    return typeof found?.value === 'number' && Number.isFinite(found.value) ? found.value : null;
  };
  return {
    jsHeapUsedBytes: read('JSHeapUsedSize'),
    nodes: read('Nodes'),
    jsEventListeners: read('JSEventListeners'),
  };
}

async function waitForServer(child, pageUrl) {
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

function scenarioText(runtime) {
  const landmarker =
    runtime === 'worker'
      ? 'the dedicated vision worker (detectForVideo on the worker, CPU delegate, one hand, one transferred bitmap)'
      : 'the main-thread Hand Landmarker (detectForVideo on the main thread, CPU delegate, one hand)';
  return `Hidden camera element, fake Chromium camera, no physical camera. Each new video frame is scheduled with requestVideoFrameCallback and dropped while one analyze is in flight. No frame queue. Capture asks for the adapter's ideal size, reported in this report as resolution.captureIdeal. Debug preview stays off. The video is not a game texture. A 32×32 WebGL2 canvas clears on requestAnimationFrame while vision runs. The animation interval is the time between callback entries, not the vsync timestamp. That callback does not await inference. ${landmarker}. Wall-clock numbers are not a CI assertion.`;
}

function fruitScenarioText() {
  return 'Hidden camera element, fake Chromium camera, no physical camera. Debug preview stays off. The video is not a game texture. The vision worker runs detectForVideo off the page thread with one analyze in flight and no frame queue. Capture asks for the ideal size the adapter reports, recorded in this report as resolution.captureIdeal. The PlayCanvas playable scene fills the viewport: the session auto-spawns fruit, and a measurement slash crosses the left of the playfield so some fruit stay active while others show hit-feedback splits. Each animation frame calls session.update inside the PlayCanvas update callback and does not await inference. Render-plus-simulation time is that callback through frameend, after the WebGL2 draw. Percentiles use frames that draw active fruit or hit feedback while a vision frame is in flight, after the first 1 second. The run must also put active fruit and a split pair on screen together. Wall-clock numbers are not a CI assertion.';
}

async function measureOnce(pageUrl, { runtime, durationMs, steadySkipMs, scene = 'clear' }) {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {}),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  });
  const samples = [];
  let stopSampling = false;
  let sampler = Promise.resolve();
  try {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    await context.grantPermissions(['camera']);
    const page = await context.newPage();
    const client = await context.newCDPSession(page);
    await client.send('Performance.enable');
    const pageErrors = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    sampler = (async () => {
      while (!stopSampling) {
        try {
          const progress = await page.evaluate(() => window.__phase4Progress?.() ?? null);
          const counters = await readCounters(client);
          if (progress?.measuring) {
            samples.push({
              elapsedMs: progress.elapsedMs,
              queueDepth: progress.queueDepth,
              ...counters,
            });
          }
        } catch {
          // The page is navigating or closing. The next loop either samples or stops.
        }
        await new Promise((resolve) => {
          setTimeout(resolve, 5_000);
        });
      }
    })();

    const query = `runtime=${runtime}&durationMs=${durationMs}&steadySkipMs=${steadySkipMs}&scene=${scene}`;
    await page.goto(`${pageUrl}?${query}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    page.setDefaultTimeout(durationMs + 180_000);
    await page.waitForFunction(() => window.__phase4Measure, undefined, {
      timeout: durationMs + 180_000,
    });
    const browserVersion = browser.version();
    const result = await page.evaluate(() => window.__phase4Measure);
    if (!result?.ok) {
      throw new Error(result?.reason ?? `measure page failed: ${pageErrors.join('; ')}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(pageErrors.join('; '));
    }
    if (result.maxOverlap > 1 || result.maxQueueDepth > 1) {
      throw new Error(`unbounded frame queue overlap=${result.maxOverlap} depth=${result.maxQueueDepth}`);
    }
    return { browserVersion, result, heapSamples: samples };
  } finally {
    stopSampling = true;
    await sampler;
    await browser.close();
  }
}

function windowMedian(samples, startMs, endMs, field) {
  const values = samples
    .filter((sample) => sample.elapsedMs >= startMs && sample.elapsedMs < endMs)
    .map((sample) => sample[field])
    .filter((value) => typeof value === 'number');
  return {
    samples: values.length,
    median: median(values),
  };
}

function memoryReport(samples, durationMs) {
  const heaps = samples
    .map((sample) => sample.jsHeapUsedBytes)
    .filter((value) => typeof value === 'number');
  const earlyStart = 60_000;
  const earlyEnd = 120_000;
  const lateStart = Math.max(0, durationMs - 60_000);
  return {
    sampleCount: samples.length,
    intervalMs: 5_000,
    jsHeapUsedBytes: {
      first: heaps[0] ?? null,
      last: heaps[heaps.length - 1] ?? null,
      min: heaps.length > 0 ? Math.min(...heaps) : null,
      max: heaps.length > 0 ? Math.max(...heaps) : null,
      earlyMinuteMedian: windowMedian(samples, earlyStart, earlyEnd, 'jsHeapUsedBytes'),
      lastMinuteMedian: windowMedian(samples, lateStart, durationMs + 1, 'jsHeapUsedBytes'),
    },
    nodes: {
      first: samples[0]?.nodes ?? null,
      last: samples[samples.length - 1]?.nodes ?? null,
      earlyMinuteMedian: windowMedian(samples, earlyStart, earlyEnd, 'nodes'),
      lastMinuteMedian: windowMedian(samples, lateStart, durationMs + 1, 'nodes'),
    },
    jsEventListeners: {
      first: samples[0]?.jsEventListeners ?? null,
      last: samples[samples.length - 1]?.jsEventListeners ?? null,
    },
    maxQueueDepthSeenBySampler: samples.reduce((max, sample) => {
      const depth = typeof sample.queueDepth === 'number' ? sample.queueDepth : 0;
      return Math.max(max, depth);
    }, 0),
  };
}

async function main() {
  let stderr = '';
  const pageUrl = `http://127.0.0.1:${port}/measure-phase4.html`;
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
    await waitForServer(server, pageUrl);
    if (only === 'fruit') {
      const fruit = await measureOnce(pageUrl, {
        runtime: 'worker',
        durationMs: sampleMs,
        steadySkipMs: 1_000,
        scene: 'fruit',
      });
      const report = {
        device: deviceLabel(),
        os: osLabel(),
        browser: `Chromium ${fruit.browserVersion}`,
        userAgent: fruit.result.userAgent,
        resolution: {
          viewport: fruit.result.resolution,
          canvas: fruit.result.canvas,
          frame: { width: fruit.result.frameWidth, height: fruit.result.frameHeight },
          captureIdeal: {
            width: fruit.result.captureIdealWidth,
            height: fruit.result.captureIdealHeight,
          },
        },
        graphicsBackend: fruit.result.graphics.backend,
        graphicsVersion: fruit.result.graphics.version,
        graphicsRenderer: fruit.result.graphics.renderer,
        graphicsVendor: fruit.result.graphics.vendor,
        delegate: 'CPU',
        scheduler: 'requestVideoFrameCallback',
        assertsWallClockBudget: false,
        scenario: fruitScenarioText(),
        fruitScene: {
          label: 'playable scene while the vision worker is in flight',
          durationMs: sampleMs,
          steadySkipMs: 1_000,
          ...publicResult(fruit.result),
        },
      };
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    const before = await measureOnce(pageUrl, { runtime: 'main', durationMs: sampleMs, steadySkipMs: 0 });
    const after = await measureOnce(pageUrl, { runtime: 'worker', durationMs: sampleMs, steadySkipMs: 0 });
    const soak = await measureOnce(pageUrl, { runtime: 'worker', durationMs: soakMs, steadySkipMs: 5_000 });
    const report = {
      device: deviceLabel(),
      os: osLabel(),
      browser: `Chromium ${after.browserVersion}`,
      userAgent: after.result.userAgent,
      resolution: {
        viewport: after.result.resolution,
        beforeFrame: { width: before.result.frameWidth, height: before.result.frameHeight },
        afterFrame: { width: after.result.frameWidth, height: after.result.frameHeight },
        soakFrame: { width: soak.result.frameWidth, height: soak.result.frameHeight },
        captureIdeal: {
          width: after.result.captureIdealWidth,
          height: after.result.captureIdealHeight,
        },
      },
      graphicsBackend: after.result.graphics.backend,
      graphicsVersion: after.result.graphics.version,
      graphicsRenderer: after.result.graphics.renderer,
      graphicsVendor: after.result.graphics.vendor,
      delegate: 'CPU',
      scheduler: 'requestVideoFrameCallback',
      resolutionOrRateTuned: false,
      assertsWallClockBudget: false,
      scenario: scenarioText('worker'),
      beforeScenario: scenarioText('main'),
      before: {
        label: 'main-thread Hand Landmarker, same capture size and one-in-flight policy',
        durationMs: sampleMs,
        ...publicResult(before.result),
      },
      after: {
        label: 'dedicated vision worker, same capture size and one-in-flight policy',
        durationMs: sampleMs,
        ...publicResult(after.result),
      },
      soak: {
        label: 'dedicated vision worker for the full window',
        durationMs: soakMs,
        steadySkipMs: 5_000,
        ...publicResult(soak.result),
        memory: memoryReport(soak.heapSamples, soakMs),
      },
    };
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    if (stderr.trim()) {
      console.error(stderr.trim());
    }
    throw error;
  } finally {
    stopServer();
  }
}

function publicResult(result) {
  return {
    runtime: result.runtime,
    frameWidth: result.frameWidth,
    frameHeight: result.frameHeight,
    previewHidden: result.previewHidden,
    gameTexture: result.gameTexture,
    renderCallbackAwaitsInference: result.renderCallbackAwaitsInference,
    maxOverlap: result.maxOverlap,
    maxQueueDepth: result.maxQueueDepth,
    inFlightAtEnd: result.inFlightAtEnd,
    queueDepthSampleCount: result.queueDepthSamples.length,
    queueDepthMax: result.queueDepthSamples.reduce((max, value) => Math.max(max, value), 0),
    framesSubmitted: result.framesSubmitted,
    framesSkipped: result.framesSkipped,
    inputAge: result.inputAge,
    inputAgeAfterWarmup: result.inputAgeAfterWarmup,
    inputAgeSteady: result.inputAgeSteady,
    inference: result.inference,
    inferenceAfterWarmup: result.inferenceAfterWarmup,
    inferenceSteady: result.inferenceSteady,
    rafInterval: result.rafInterval,
    longRafGapsOver50Ms: result.longRafGapsOver50Ms,
    rafFrames: result.rafFrames,
    webglDraws: result.webglDraws,
    graphics: result.graphics,
    visualScene: result.visualScene,
    renderSimulation: result.renderSimulation,
    sceneFrames: result.sceneFrames,
    framesWithActiveFruit: result.framesWithActiveFruit,
    framesWithHitFeedback: result.framesWithHitFeedback,
    framesWithFruitAndFeedback: result.framesWithFruitAndFeedback,
    framesWithVisionInFlight: result.framesWithVisionInFlight,
    maxFruitShown: result.maxFruitShown,
    maxSplitPairsShown: result.maxSplitPairsShown,
    canvas: result.canvas,
  };
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
