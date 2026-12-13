import { describe, expect, it } from 'vitest';
import { animateClip, keyframeEdit, setKeyframe, valueAt, type Animatable } from '@revideeo/player';

const track = [{ at: 10, value: 0, easing: 'linear' as const }, { at: 20, value: 100, easing: 'linear' as const }];
const clip: Animatable = { startFrame: 10, posX: 5, scale: 1, keyframes: { posX: track } };

describe('keyframes', () => {
  it('interpolates between keyframes and holds the ends', () => {
    expect([0, 10, 15, 20, 99].map((at) => valueAt(track, at))).toEqual([0, 0, 50, 100, 100]);
  });

  it('applies the easing of the keyframe a segment starts at', () => {
    const eased = (easing: 'hold' | 'easeIn' | 'easeOut' | 'easeInOut') => valueAt([{ ...track[0], easing }, track[1]], 12);
    expect(eased('hold')).toBe(0);
    expect(eased('easeIn')).toBeLessThan(20);
    expect(eased('easeOut')).toBeGreaterThan(20);
    expect(eased('easeInOut')).toBeLessThan(20);
  });

  it('animates on the clip time line, so trimming keeps the motion on the picture', () => {
    expect(animateClip(clip, 5).posX).toBe(50);
    expect(animateClip({ ...clip, startFrame: 15 }, 0).posX).toBe(50);
  });

  it('returns a clip without keyframes unchanged', () => {
    const still = { startFrame: 0, posX: 1 };
    expect(animateClip(still, 3)).toBe(still);
  });

  it('records an edit of an animated property as a keyframe', () => {
    const patch = keyframeEdit(clip, { posX: 70, scale: 2 }, 5);
    expect(patch.posX).toBeUndefined();
    expect(patch.scale).toBe(2);
    expect(patch.keyframes?.posX.map((keyframe) => [keyframe.at, keyframe.value])).toEqual([[10, 0], [15, 70], [20, 100]]);
  });

  it('does not add a keyframe when the value is the one on screen', () => {
    expect(keyframeEdit(clip, { posX: 50 }, 5)).toEqual({});
  });

  it('keyframes effect settings and keeps their base values', () => {
    const blurred: Animatable = { startFrame: 0, effects: [{ effectId: 'blur', params: { radius: 8 } }], keyframes: { 'effect:blur:radius': setKeyframe([], 0, 2) } };
    const patch = keyframeEdit(blurred, { effects: [{ effectId: 'blur', params: { radius: 20 } }] }, 30);
    expect(patch.effects?.[0].params.radius).toBe(8);
    expect(animateClip({ ...blurred, ...patch }, 30).effects?.[0].params.radius).toBe(20);
    expect(keyframeEdit(blurred, { effects: [] }, 0).keyframes).toEqual({});
  });
});
