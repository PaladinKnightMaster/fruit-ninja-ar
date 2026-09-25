/** Package identity for the test-fixtures boundary. */
export const packageId = '@camera-slice/test-fixtures' as const;

export {
  sprintReplayFixtures,
  sprintReplaySession,
  toReplayProviderFixture,
} from './sprint-fixtures';
export {
  phase2ReplayFixtures,
  toPhase2ReplayProviderFixture,
} from './phase-2-fixtures';
export {
  issrReplayFixture,
  issrReplaySession,
  toIssrReplayProviderFixture,
} from './phase-3-issr-fixtures';
export type {
  FixtureFruit,
  ReplayProviderFixture,
  SprintFixtureId,
  SprintReplayFixture,
  SprintReplaySession,
  TimestampedPointerSample,
} from './sprint-fixtures';
export type {
  Phase2FixtureId,
  Phase2PointerSample,
  Phase2ReplayFixture,
  Phase2ReplayProviderFixture,
} from './phase-2-fixtures';
export type { IssrAttempt, IssrReplayFixture } from './phase-3-issr-fixtures';
