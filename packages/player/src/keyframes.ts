/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import type { ClipEffect } from './effects/types.js';

export type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'hold';

export const EASINGS: readonly Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold'];

export interface Keyframe {
  /**
   * Frame on the clip's own time line (`startFrame` + frame within the clip), so that
   * keyframes stay on their picture when the clip is moved, trimmed or split.
   */
  readonly at: number;
  readonly value: number;
  /** How the value travels from this keyframe to the next one. */
  readonly easing: Easing;
}

export type Keyframes = Readonly<Record<string, readonly Keyframe[]>>;

export const TRANSFORM_PROPERTIES = ['posX', 'posY', 'scale', 'rotation', 'opacity'] as const;
export type TransformProperty = (typeof TRANSFORM_PROPERTIES)[number];

const DEFAULTS: Record<TransformProperty, number> = { posX: 0, posY: 0, scale: 1, rotation: 0, opacity: 1 };

export const effectProperty = (effectId: string, param: string) => `effect:${effectId}:${param}`;

/** The clip fields that animation reads and writes. */
export interface Animatable {
  startFrame: number;
  posX?: number;
  posY?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  effects?: readonly ClipEffect[];
  keyframes?: Keyframes;
}

const ease: Record<Easing, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - (1 - t) ** 3,
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  hold: () => 0,
};

const round = (value: number) => Math.round(value * 1000) / 1000;

/** Value of a sorted, non-empty track. It is constant before the first and after the last keyframe. */
export const valueAt = (track: readonly Keyframe[], at: number): number => {
  const next = track.findIndex((keyframe) => keyframe.at > at);
  if (next === 0) return track[0].value;
  if (next === -1) return track[track.length - 1].value;
  const from = track[next - 1];
  const to = track[next];
  return round(from.value + (to.value - from.value) * ease[from.easing]((at - from.at) / (to.at - from.at)));
};

/** Adds a keyframe, or replaces the one on the same frame. */
export const setKeyframe = (track: readonly Keyframe[], at: number, value: number, easing?: Easing): Keyframe[] => {
  const existing = track.find((keyframe) => keyframe.at === at);
  const previous = [...track].reverse().find((keyframe) => keyframe.at < at);
  const added: Keyframe = { at, value, easing: easing ?? existing?.easing ?? previous?.easing ?? 'easeInOut' };
  return [...track.filter((keyframe) => keyframe.at !== at), added].sort((a, b) => a.at - b.at);
};

/** Returns the keyframes with one track replaced; an empty track is dropped. */
export const withTrack = (keyframes: Keyframes | undefined, property: string, track: readonly Keyframe[]): Keyframes => {
  const next: Record<string, readonly Keyframe[]> = { ...keyframes };
  if (track.length > 0) next[property] = track;
  else delete next[property];
  return next;
};

/** The clip as it looks on the given frame. Clips without keyframes are returned unchanged. */
export const animateClip = <T extends Animatable>(clip: T, localFrame: number): T => {
  const keyframes = clip.keyframes;
  if (!keyframes || Object.keys(keyframes).length === 0) return clip;
  const at = clip.startFrame + localFrame;
  const result: T = { ...clip };
  for (const property of TRANSFORM_PROPERTIES) {
    const track = keyframes[property];
    if (track?.length) (result as Animatable)[property] = valueAt(track, at);
  }
  if (clip.effects) {
    (result as Animatable).effects = clip.effects.map((effect) => {
      const params = { ...effect.params };
      for (const key of Object.keys(params)) {
        const track = keyframes[effectProperty(effect.effectId, key)];
        if (track?.length) params[key] = valueAt(track, at);
      }
      return { ...effect, params };
    });
  }
  return result;
};

/** The value of an animatable property on the given frame. */
export const propertyValue = (clip: Animatable, property: string, localFrame: number, fallback?: number): number => {
  const track = clip.keyframes?.[property];
  if (track?.length) return valueAt(track, clip.startFrame + localFrame);
  if (property.startsWith('effect:')) {
    const [, effectId, key] = property.split(':');
    const value = clip.effects?.find((effect) => effect.effectId === effectId)?.params[key];
    return typeof value === 'number' ? value : fallback ?? 0;
  }
  return clip[property as TransformProperty] ?? DEFAULTS[property as TransformProperty];
};

/**
 * Turns an edit of an animated property into a keyframe on the current frame, as in other
 * animation tools. Edits of other properties and explicit keyframe edits pass through.
 */
export const keyframeEdit = <T extends Animatable>(clip: T, patch: Partial<T>, localFrame: number): Partial<T> => {
  let keyframes = clip.keyframes;
  if (!keyframes || patch.keyframes !== undefined) return patch;
  const at = clip.startFrame + localFrame;
  const shown = animateClip(clip, localFrame);
  const result: Partial<T> = { ...patch };
  let changed = false;

  for (const property of TRANSFORM_PROPERTIES) {
    const value = patch[property];
    const track = keyframes[property];
    if (value === undefined || !track?.length) continue;
    delete result[property];
    if (value !== (shown as Animatable)[property]) {
      keyframes = withTrack(keyframes, property, setKeyframe(track, at, value));
      changed = true;
    }
  }

  if (patch.effects) {
    (result as Animatable).effects = patch.effects.map((effect) => {
      const params = { ...effect.params };
      for (const key of Object.keys(params)) {
        const property = effectProperty(effect.effectId, key);
        const track = keyframes![property];
        const value = params[key];
        if (!track?.length || typeof value !== 'number') continue;
        const before = shown.effects?.find((item) => item.effectId === effect.effectId)?.params[key];
        if (value !== before) {
          keyframes = withTrack(keyframes, property, setKeyframe(track, at, value));
          changed = true;
        }
        const base = clip.effects?.find((item) => item.effectId === effect.effectId)?.params[key];
        if (base !== undefined) params[key] = base;
      }
      return { ...effect, params };
    });
    // Keyframes of a removed effect go with it.
    for (const property of Object.keys(keyframes)) {
      if (property.startsWith('effect:') && !patch.effects.some((effect) => effect.effectId === property.split(':')[1])) {
        keyframes = withTrack(keyframes, property, []);
        changed = true;
      }
    }
  }

  if (changed) result.keyframes = keyframes;
  return result;
};

/** Frames within the clip that have a keyframe of any property, in order. */
export const keyframeFrames = (clip: Pick<Animatable, 'startFrame' | 'keyframes'> & { durationInFrames: number }): number[] => {
  const frames = new Set<number>();
  for (const track of Object.values(clip.keyframes ?? {})) {
    for (const keyframe of track) {
      const local = keyframe.at - clip.startFrame;
      if (local >= 0 && local < clip.durationInFrames) frames.add(local);
    }
  }
  return [...frames].sort((a, b) => a - b);
};
