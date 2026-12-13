import { describe, expect, it } from 'vitest';
import { addEdgeTrack } from '../src/editor/timeline/utils/timelineMutations';
import type { StoredClip, TrackSettings } from '../src/types';

const clip = { id: 'a', trackIndex: 0 } as StoredClip;
const track = (name: string): TrackSettings => ({ name, locked: false, muted: false, hidden: false });

describe('addEdgeTrack', () => {
  it('adds a track on top without moving clips', () => {
    const result = addEdgeTrack([clip], [track('one')], track('new'), 'top');
    expect(result.trackIndex).toBe(1);
    expect(result.settings.map((item) => item.name)).toEqual(['one', 'new']);
    expect(result.clips[0].trackIndex).toBe(0);
  });

  it('adds a track at the bottom and keeps clips on their own tracks', () => {
    const result = addEdgeTrack([clip], [track('one')], track('new'), 'bottom');
    expect(result.trackIndex).toBe(0);
    expect(result.settings.map((item) => item.name)).toEqual(['new', 'one']);
    expect(result.clips[0].trackIndex).toBe(1);
    expect(clip.trackIndex).toBe(0);
  });
});
