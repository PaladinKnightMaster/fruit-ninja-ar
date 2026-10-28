/**
 * Type-checks test files, which every package tsconfig excludes.
 *
 * `tsc -b` compiles `src` minus `*.test.ts`, and game-core's `test/` directory
 * sits outside its `include` entirely. A test that stops type-checking therefore
 * passes CI silently. Task A2 hit exactly that: seven `PointerState` fixtures
 * were missing a newly required field and `pnpm typecheck` stayed green.
 *
 * The full test surface is compiled by tsconfig.typecheck-tests.json. The first
 * run surfaced pre-existing errors in test doubles that do not satisfy the DOM
 * interfaces they cast to, in files unrelated to any current task. Those are
 * tracked in KNOWN_FAILING_BELOW and reported, not silenced: an error in any
 * other file fails the run, and a file that drops off the list or gains errors
 * is called out so the baseline cannot rot unnoticed.
 *
 * Run: node scripts/typecheck-tests.mjs
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * Files with pre-existing test type errors, with the count each had when this
 * baseline was taken. Every entry must shrink to zero and be deleted here.
 */
const KNOWN_FAILING_BELOW = {
  'packages/input-camera/src/camera-capture.test.ts': 11,
  'packages/vision-mediapipe/src/worker-host.test.ts': 7,
  'packages/input-camera/src/camera-provider.test.ts': 4,
  'packages/input-replay/src/replay-provider.test.ts': 3,
  'packages/input-mouse/src/mouse-provider.test.ts': 3,
  'apps/web/src/camera-session.test.ts': 2,
  'packages/game-core/src/launch-arc.test.ts': 1,
  'packages/vision-mediapipe/src/observation.test.ts': 1,
};

const tsc = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['tsc', '-p', 'tsconfig.typecheck-tests.json', '--pretty', 'false'],
  { cwd: repoRoot, encoding: 'utf8', shell: process.platform === 'win32' },
);

const output = `${tsc.stdout ?? ''}${tsc.stderr ?? ''}`;
const errorLines = output
  .split(/\r?\n/)
  .filter((line) => /error TS\d+/.test(line))
  .map((line) => line.trim());

/** Group errors by the file that produced them, normalizing path separators. */
const byFile = new Map();
for (const line of errorLines) {
  const file = line.split('(')[0].replaceAll('\\', '/');
  byFile.set(file, (byFile.get(file) ?? 0) + 1);
}

const unexpected = [];
const stale = [];
const drifted = [];
for (const [file, count] of byFile) {
  if (!(file in KNOWN_FAILING_BELOW)) {
    unexpected.push(file);
  } else if (KNOWN_FAILING_BELOW[file] > count) {
    stale.push(file);
  } else if (KNOWN_FAILING_BELOW[file] < count) {
    drifted.push(file);
  }
}
const vanished = Object.keys(KNOWN_FAILING_BELOW).filter((file) => !byFile.has(file));

if (unexpected.length > 0) {
  process.stderr.write(`Test typecheck found errors outside the known baseline:\n`);
  for (const file of unexpected) {
    process.stderr.write(`  ${file} (${byFile.get(file)})\n`);
  }
  process.stderr.write(`\n${output}\n`);
  process.exit(1);
}

if (stale.length > 0 || vanished.length > 0) {
  // These got better, which is good news, but the baseline must not claim
  // coverage it no longer has.
  process.stderr.write(
    `Test typecheck baseline is stale. Remove these from KNOWN_FAILING_BELOW in\n` +
      `scripts/typecheck-tests.mjs: ${[...stale, ...vanished].join(', ')}\n`,
  );
  process.exit(1);
}

if (drifted.length > 0) {
  process.stderr.write(
    `Test typecheck errors grew in known-failing files. Update the baseline counts in\n` +
      `scripts/typecheck-tests.mjs: ${drifted.join(', ')}\n`,
  );
  process.exit(1);
}

const totalKnown = Object.values(KNOWN_FAILING_BELOW).reduce((sum, n) => sum + n, 0);
if (totalKnown > 0) {
  process.stdout.write(
    `Test typecheck: clean outside a documented baseline of ${totalKnown} pre-existing ` +
      `errors in ${Object.keys(KNOWN_FAILING_BELOW).length} files. ` +
      `See scripts/typecheck-tests.mjs.\n`,
  );
} else {
  process.stdout.write('Test typecheck: clean.\n');
}
