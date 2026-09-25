/**
 * Tracking lifecycle label carried on pointer state.
 *
 * This package defines the union only. Transition rules live in the pointer
 * processor. Leaving `tracked` clears slash eligibility immediately.
 */
export type TrackingState =
  | 'searching'
  | 'tracked'
  | 'temporarily-lost'
  | 'lost';
