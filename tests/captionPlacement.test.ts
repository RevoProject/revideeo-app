/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */
import { describe, expect, it } from 'vitest';
import { arrangeCaptions, segmentsToCaptions } from '../plugins/auto-captions/utils';

const segments = [
  { text: 'before', start: 0, end: 1 },
  { text: 'edge', start: 1.5, end: 2.5 },
  { text: 'inside', start: 3, end: 4 },
  { text: 'after', start: 9, end: 10 },
];

describe('captions of a trimmed clip', () => {
  it('keeps only speech that is heard and shifts it by the trim', () => {
    const captions = segmentsToCaptions(segments, 100, 30, { startFrame: 60, durationInFrames: 90 });
    expect(captions.map((c) => [c.text, c.startFrame, c.durationFrames])).toEqual([
      ['edge', 100, 15],
      ['inside', 130, 30],
    ]);
  });

  it('follows the playback speed', () => {
    const captions = segmentsToCaptions(segments, 0, 30, { durationInFrames: 60, playbackRate: 2 });
    expect(captions.map((c) => [c.text, c.startFrame, c.durationFrames])).toEqual([
      ['before', 0, 15],
      ['edge', 23, 15],
      ['inside', 45, 15],
    ]);
  });

  it('removes repeats and overlaps on the captions track', () => {
    const captions = arrangeCaptions([
      { id: 'b', text: 'second', startFrame: 20, durationFrames: 30 },
      { id: 'a', text: 'first', startFrame: 0, durationFrames: 30 },
      { id: 'c', text: 'first', startFrame: 0, durationFrames: 30 },
    ]);
    expect(captions.map((c) => [c.text, c.startFrame, c.durationFrames])).toEqual([
      ['first', 0, 20],
      ['second', 20, 30],
    ]);
  });
});
