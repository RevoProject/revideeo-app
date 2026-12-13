import type { TranscriptionSegment, Caption } from './types';

/** Part of the source that a clip plays: trim in frames, length on the timeline and speed. */
export interface CaptionRange {
  startFrame?: number;
  durationInFrames?: number;
  playbackRate?: number;
}

export function segmentsToCaptions(
  segments: TranscriptionSegment[],
  clipOffsetInTimeline: number,
  fps: number,
  range: CaptionRange = {},
  idPrefix = String(clipOffsetInTimeline),
): Caption[] {
  const sourceStart = range.startFrame ?? 0;
  const rate = range.playbackRate && range.playbackRate > 0 ? range.playbackRate : 1;
  const length = range.durationInFrames ?? Number.POSITIVE_INFINITY;
  const toClipFrame = (seconds: number) => (seconds * fps - sourceStart) / rate;

  return segments.flatMap((segment, index) => {
    const text = segment.text.trim();
    const start = Math.max(0, Math.round(toClipFrame(segment.start)));
    const end = Math.min(length, Math.round(toClipFrame(segment.end)));
    // Speech outside the trimmed part of the clip is not heard, so it gets no caption.
    if (!text || start >= length || toClipFrame(segment.end) <= 0) return [];
    return [{
      id: `cap-${idPrefix}-${index}`,
      text,
      startFrame: clipOffsetInTimeline + start,
      durationFrames: Math.max(1, end - start),
    }];
  });
}

/** Puts captions of several clips on one track: in order, without repeats or overlaps. */
export function arrangeCaptions(captions: Caption[]): Caption[] {
  const sorted = [...captions].sort((a, b) => a.startFrame - b.startFrame);
  const arranged: Caption[] = [];
  for (const caption of sorted) {
    const previous = arranged[arranged.length - 1];
    if (previous) {
      // Linked video and audio clips share a source and would say everything twice.
      if (previous.startFrame === caption.startFrame) continue;
      previous.durationFrames = Math.min(previous.durationFrames, caption.startFrame - previous.startFrame);
    }
    arranged.push({ ...caption });
  }
  return arranged;
}

export function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.floor((s % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}
