/** Package identity for the input-replay boundary. */
export const packageId = '@camera-slice/input-replay' as const;

export { loadReplayFixture, parseReplaySamples } from './fixture';
export type { ReplayFixture, ReplayPointerSample } from './fixture';
export { createReplayPointerProvider } from './replay-provider';
export type { ReplayPointerProvider, ReplayPointerProviderOptions } from './replay-provider';
