import { describe, expect, it } from 'vitest';
import { animateClip, keyframeFrames } from '@revideeo/player';
import { PRESETS, applyPreset, copyKeyframes, pasteKeyframes, reverseKeyframes } from '../src/animation/presets';
import type { StoredClip } from '../src/types';

const clip: StoredClip = { id: 'a', sourceId: 's', type: 'image', trackIndex: 0, startFrame: 30, offsetInTimeline: 0, durationInFrames: 91, posX: 10, scale: 1, transitionIn: 'none', transitionDurationInFrames: 0 };
const context = { fps: 30, localFrame: 40, width: 1280, height: 720 };
const animated = (preset: (typeof PRESETS)[number]) => ({ ...clip, keyframes: applyPreset(clip, preset, context) });

describe('animation presets', () => {
  it.each(PRESETS)('%s stays inside the clip', (preset) => {
    const frames = keyframeFrames(animated(preset));
    expect(frames.length).toBeGreaterThanOrEqual(2);
    expect(Object.values(animated(preset).keyframes).flat().every((keyframe) => keyframe.at >= 30 && keyframe.at <= 120)).toBe(true);
  });

  it('brings the clip in from outside to where it was', () => {
    expect(animateClip(animated('slideLeft'), 0).posX).toBe(-1270);
    expect(animateClip(animated('slideLeft'), 90).posX).toBe(10);
  });

  it('combines an entrance with an exit', () => {
    const both = { ...clip, keyframes: applyPreset(animated('fadeIn'), 'fadeOut', context) };
    expect([0, 45, 90].map((frame) => animateClip(both, frame).opacity)).toEqual([0, 1, 0]);
  });

  it('reverses the motion in time, twice giving the original', () => {
    const slide = animated('slideLeft').keyframes;
    const back = { ...clip, keyframes: reverseKeyframes(slide) };
    for (const frame of [0, 6, 12, 24]) expect(animateClip(back, frame).posX).toBeCloseTo(animateClip(animated('slideLeft'), 24 - frame).posX, 2);
    expect(reverseKeyframes(back.keyframes)).toEqual(slide);
  });

  it('pastes relative to the start of the other clip and skips missing effects', () => {
    const source = { ...clip, keyframes: { ...applyPreset(clip, 'fadeIn', context), 'effect:blur:radius': [{ at: 30, value: 4, easing: 'linear' as const }] } };
    const pasted = pasteKeyframes({ ...clip, startFrame: 0 }, copyKeyframes(source));
    expect(pasted.opacity.map((keyframe) => keyframe.at)).toEqual([0, 24]);
    expect(pasted['effect:blur:radius']).toBeUndefined();
  });

  it('compresses a pasted animation into a shorter clip', () => {
    const copied = copyKeyframes(animated('fadeOut'));
    const short = pasteKeyframes({ ...clip, startFrame: 0, durationInFrames: 46 }, copied);
    expect(short.opacity.map((keyframe) => keyframe.at)).toEqual([33, 45]);
  });
});
