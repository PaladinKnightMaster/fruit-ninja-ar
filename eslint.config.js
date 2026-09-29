import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

const boundary = (files, groups, message) => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [{ group: groups, message }],
      },
    ],
  },
});

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'playwright-report/**',
      'coverage/**',
      'test-results/**',
    ],
  },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['.cursor/hooks/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        URL: 'readonly',
      },
    },
  },
  {
    files: ['packages/contracts/**/*.ts'],
    rules: {
      '@typescript-eslint/no-empty-object-type': 'off',
    },
  },
  boundary(
    ['packages/game-core/**/*.ts'],
    [
      '@mediapipe/*',
      'playcanvas',
      '@camera-slice/vision-*',
      '@camera-slice/input-*',
      '@camera-slice/renderer-*',
    ],
    'game-core depends only on pointer contracts. See docs/02-architecture/03-domain-model-and-interfaces.md.',
  ),
  boundary(
    ['packages/input-core/**/*.ts'],
    [
      '@mediapipe/*',
      'playcanvas',
      '@camera-slice/game-core',
      '@camera-slice/renderer-*',
      '@camera-slice/vision-*',
    ],
    'input-core must not import MediaPipe, PlayCanvas, game-core, vision, or the renderer.',
  ),
  boundary(
    ['packages/vision-mediapipe/**/*.ts', 'packages/input-camera/**/*.ts'],
    ['@camera-slice/game-core', '@camera-slice/renderer-*'],
    'Vision and camera adapters must not know fruit state or render the game.',
  ),
  boundary(
    ['packages/input-mouse/**/*.ts', 'packages/input-replay/**/*.ts'],
    [
      '@mediapipe/*',
      'playcanvas',
      '@camera-slice/game-core',
      '@camera-slice/renderer-*',
      '@camera-slice/vision-*',
    ],
    'Mouse and replay providers normalize to PointerState. They do not import game-core, MediaPipe, vision, or the renderer.',
  ),
  boundary(
    ['packages/renderer-playcanvas/**/*.ts'],
    ['@mediapipe/*', '@camera-slice/vision-*', '@camera-slice/input-camera'],
    'Renderer consumes game state and events. It does not own vision, camera capture, or collision.',
  ),
);
