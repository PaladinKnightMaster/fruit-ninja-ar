import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, defineConfig, devices } from '@playwright/test';

function resolveChromiumExecutablePath(): string | undefined {
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && existsSync(defaultPath)) {
      return undefined;
    }
  } catch {
    // Fall through to local ms-playwright discovery.
  }

  const localAppData = process.env['LOCALAPPDATA'];
  if (!localAppData) {
    return undefined;
  }
  const msPlaywrightDir = join(localAppData, 'ms-playwright');
  if (!existsSync(msPlaywrightDir)) {
    return undefined;
  }

  try {
    const dirs = readdirSync(msPlaywrightDir)
      .filter((name) => name.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      for (const sub of ['chrome-win64', 'chrome-win']) {
        const candidate = join(msPlaywrightDir, dir, sub, 'chrome.exe');
        if (existsSync(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const fallbackExecutablePath = resolveChromiumExecutablePath();
const e2ePort = Number(process.env['PLAYWRIGHT_PORT'] ?? 5188);
const e2eBaseUrl = `http://127.0.0.1:${e2ePort}`;

export default defineConfig({
  testDir: 'tests/integration',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: e2eBaseUrl,
    trace: 'on-first-retry',
    ...(fallbackExecutablePath
      ? { launchOptions: { executablePath: fallbackExecutablePath } }
      : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `pnpm --filter @camera-slice/web exec vite --host 127.0.0.1 --port ${e2ePort}`,
    url: e2eBaseUrl,
    reuseExistingServer: true,
  },
});
