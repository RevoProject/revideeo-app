import { describe, expect, it } from 'vitest';
import { firstGapFrom, freeTrackFor } from '../src/editor/timeline/utils/timelineMutations';

const clip = (trackIndex: number, offsetInTimeline: number, durationInFrames = 100) => ({ trackIndex, offsetInTimeline, durationInFrames });
const open = () => false;

describe('placing a new clip', () => {
  it('keeps the wanted track when it has room, also right after a clip', () => {
    expect(freeTrackFor([clip(1, 0)], clip(1, 100), 3, open)).toBe(1);
  });

  it('takes the next track above, then one below', () => {
    expect(freeTrackFor([clip(1, 0)], clip(1, 50), 3, open)).toBe(2);
    expect(freeTrackFor([clip(1, 0), clip(2, 0)], clip(1, 50), 3, open)).toBe(0);
  });

  it('skips locked tracks and reports when all are taken', () => {
    expect(freeTrackFor([clip(0, 0)], clip(0, 0), 2, (index) => index === 1)).toBeNull();
  });

  it('finds the first gap long enough', () => {
    expect(firstGapFrom([clip(0, 0), clip(0, 150), clip(0, 400)], clip(0, 20))).toBe(250);
  });
});
