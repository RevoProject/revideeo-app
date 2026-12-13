/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { propertyValue, setKeyframe, type Easing, type Keyframe, type Keyframes } from '@revideeo/player';
import type { StoredClip } from '../types';

export const PRESETS = ['fadeIn', 'fadeOut', 'slideLeft', 'slideRight', 'slideUp', 'pop', 'spin', 'pulse', 'zoomIn', 'zoomOut'] as const;
export type Preset = (typeof PRESETS)[number];

export interface PresetContext {
  fps: number;
  localFrame: number;
  width: number;
  height: number;
}

type Point = [localFrame: number, value: number, easing: Easing];

/** Replaces the keyframes of one property between the first and last point. */
const write = (clip: StoredClip, keyframes: Keyframes, property: string, points: Point[]): Keyframes => {
  const first = clip.startFrame + points[0][0];
  const last = clip.startFrame + points[points.length - 1][0];
  let track: readonly Keyframe[] = (keyframes[property] ?? []).filter((keyframe) => keyframe.at < first || keyframe.at > last);
  for (const [local, value, easing] of points) track = setKeyframe(track, clip.startFrame + local, value, easing);
  return { ...keyframes, [property]: track };
};

/** Keyframes of the clip with a ready-made animation added. It ends on, or starts from, the current look. */
export const applyPreset = (clip: StoredClip, preset: Preset, { fps, localFrame, width, height }: PresetContext): Keyframes => {
  const keyframes = clip.keyframes ?? {};
  const end = Math.max(1, clip.durationInFrames - 1);
  const short = Math.max(1, Math.min(end, Math.round(fps * 0.8)));
  const value = (property: string, at: number) => propertyValue(clip, property, at);
  // An entrance moves to the value the clip has when it is over; an exit starts from it.
  const enter = (property: string, from: (to: number) => number, easing: Easing = 'easeOut') =>
    write(clip, keyframes, property, [[0, from(value(property, short)), easing], [short, value(property, short), easing]]);

  switch (preset) {
    case 'fadeIn': return enter('opacity', () => 0, 'linear');
    case 'fadeOut': return write(clip, keyframes, 'opacity', [[end - short, value('opacity', end - short), 'linear'], [end, 0, 'linear']]);
    case 'slideLeft': return enter('posX', (to) => to - width);
    case 'slideRight': return enter('posX', (to) => to + width);
    case 'slideUp': return enter('posY', (to) => to + height);
    case 'spin': return enter('rotation', (to) => to - 360, 'easeInOut');
    case 'pop': {
      const scale = value('scale', short);
      return write(clip, keyframes, 'scale', [[0, 0.01, 'easeOut'], [Math.round(short * 0.7), scale * 1.12, 'easeInOut'], [short, scale, 'easeInOut']]);
    }
    case 'pulse': {
      const start = Math.max(0, Math.min(end - short, localFrame));
      const scale = value('scale', start);
      return write(clip, keyframes, 'scale', [[start, scale, 'easeInOut'], [start + Math.round(short / 2), scale * 1.15, 'easeInOut'], [start + short, scale, 'easeInOut']]);
    }
    case 'zoomIn': return write(clip, keyframes, 'scale', [[0, value('scale', 0), 'linear'], [end, value('scale', 0) * 1.25, 'linear']]);
    case 'zoomOut': return write(clip, keyframes, 'scale', [[0, value('scale', end) * 1.25, 'linear'], [end, value('scale', end), 'linear']]);
  }
};

const MIRRORED: Record<Easing, Easing> = { linear: 'linear', easeIn: 'easeOut', easeOut: 'easeIn', easeInOut: 'easeInOut', hold: 'hold' };

/** Plays the whole animation backwards within the time it covers. */
export const reverseKeyframes = (keyframes: Keyframes): Keyframes => {
  const times = Object.values(keyframes).flatMap((track) => track.map((keyframe) => keyframe.at));
  const sum = Math.min(...times) + Math.max(...times);
  return Object.fromEntries(Object.entries(keyframes).map(([property, track]) => [
    property,
    // A segment keeps its easing, mirrored; it now belongs to the keyframe at its other end.
    [...track].reverse().map((keyframe, index, reversed) => ({ at: sum - keyframe.at, value: keyframe.value, easing: MIRRORED[(reversed[index + 1] ?? keyframe).easing] })),
  ]));
};

/** Keyframes relative to the start of the clip they were copied from. */
export const copyKeyframes = (clip: StoredClip): Keyframes =>
  Object.fromEntries(Object.entries(clip.keyframes ?? {}).map(([property, track]) => [property, track.map((keyframe) => ({ ...keyframe, at: keyframe.at - clip.startFrame }))]));

/**
 * Replaces the copied tracks on a clip. An animation longer than the clip is compressed to fit.
 * Effect settings are pasted only if the clip has the effect.
 */
export const pasteKeyframes = (clip: StoredClip, copied: Keyframes): Keyframes => {
  const end = Math.max(1, clip.durationInFrames - 1);
  const length = Math.max(0, ...Object.values(copied).flatMap((track) => track.map((keyframe) => keyframe.at)));
  const scale = length > end ? end / length : 1;
  const pasted = Object.entries(copied)
    .filter(([property]) => !property.startsWith('effect:') || clip.effects?.some((effect) => effect.effectId === property.split(':')[1]))
    .map(([property, track]) => [property, track.reduce<readonly Keyframe[]>((result, keyframe) => setKeyframe(result, clip.startFrame + Math.round(keyframe.at * scale), keyframe.value, keyframe.easing), [])]);
  return { ...clip.keyframes, ...Object.fromEntries(pasted) };
};
