import { readFileSync } from 'node:fs';

const blocked = [
  {
    pattern: /(^|[\s"'@/])react(-dom)?([\s"'@/]|$)/i,
    adr: 'ADR-012',
    reason: 'ADR-012 keeps reactive UI frameworks out of the real-time loop.',
  },
  {
    pattern: /(^|[\s"'@/])(matter-js|cannon-es|cannon|rapier|ammo\.?js|ammo)([\s"'@/]|$)/i,
    adr: 'ADR-009',
    reason: 'ADR-009 forbids a general physics engine in the MVP.',
  },
  {
    pattern: /(^|[\s"'@/])three([\s"'@/]|$)/i,
    adr: 'ADR-002',
    reason: 'ADR-002 selects PlayCanvas standalone, not Three.js.',
  },
  {
    pattern: /(^|[\s"'@/])(turbo|turborepo|nx)([\s"'@/]|$)/i,
    adr: 'repository-layout',
    reason: 'docs/02-architecture/04-repository-layout.md keeps the workspace on pnpm without Turborepo or Nx.',
  },
  {
    pattern: /(^|[\s"'@/])(yolo|ultralytics)([\s"'@/]|$)/i,
    adr: 'ADR-015',
    reason: 'ADR-015 forbids YOLO or general object detection in the MVP.',
  },
];

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
}

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  emit({ permission: 'allow' });
  process.exit(0);
}

const command = String(input.command ?? '');
const isInstall = /\b(pnpm|npm|yarn|bun)\b[\s\S]*\b(add|install|i)\b/i.test(command);

if (!isInstall) {
  emit({ permission: 'allow' });
  process.exit(0);
}

const hit = blocked.find((entry) => entry.pattern.test(command));
if (!hit) {
  emit({ permission: 'allow' });
  process.exit(0);
}

emit({
  permission: 'ask',
  user_message: `${hit.adr} blocks this install. Approve only if a superseding ADR is part of the change.`,
  agent_message: hit.reason,
});
process.exit(0);
