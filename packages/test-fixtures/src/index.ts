/** Package identity for the test-fixtures boundary. */
export const packageId = '@camera-slice/test-fixtures' as const;

export {
  sprintReplayFixtures,
  sprintReplaySession,
  toReplayProviderFixture,
} from './sprint-fixtures';
export type {
  FixtureFruit,
  ReplayProviderFixture,
  SprintFixtureId,
  SprintReplayFixture,
  SprintReplaySession,
  TimestampedPointerSample,
} from './sprint-fixtures';
