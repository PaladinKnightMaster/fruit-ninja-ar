import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
}

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  emit({});
  process.exit(0);
}

const filePath = String(
  input.file_path ?? input.filePath ?? input.path ?? '',
);
const normalized = filePath.replaceAll('\\', '/');
const inScope = /(?:^|\/)(packages|apps)\/.+\.tsx?$/.test(normalized);

if (!inScope) {
  emit({});
  process.exit(0);
}

const result = spawnSync(
  'pnpm',
  ['exec', 'eslint', '--max-warnings', '0', filePath],
  { encoding: 'utf8', shell: true },
);

if (result.error || result.status === null || result.status === 0) {
  emit({});
  process.exit(0);
}

const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().slice(0, 2000);
emit({
  additional_context: `Package boundary check failed for ${normalized}.\n${detail}`,
});
process.exit(0);
