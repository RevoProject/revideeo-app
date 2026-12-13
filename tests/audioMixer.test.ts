/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */
import { describe, expect, it } from 'vitest';
import { createTrackBus, dbToGain, gainToDb, hasMixerSettings, trackGain } from '../packages/player/src/audio/mixer';

/** Just enough of Web Audio to see how the nodes are wired. */
const fakeContext = () => {
  const made: Record<string, unknown>[] = [];
  const node = (kind: string, extra: Record<string, unknown> = {}) => {
    const created = { kind, to: [] as unknown[], connect(target: unknown) { this.to.push(target); return target; }, ...extra };
    made.push(created);
    return created;
  };
  const context = {
    createGain: () => node('gain', { gain: { value: 1 } }),
    createBiquadFilter: () => node('filter', { type: '', frequency: { value: 0 }, gain: { value: 0 } }),
    createChannelSplitter: () => node('splitter'),
    createChannelMerger: () => node('merger'),
    createAnalyser: () => node('analyser'),
  };
  return { context: context as unknown as BaseAudioContext, made };
};

describe('levels', () => {
  it('converts between decibels and gain, with silence at the bottom', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(-60)).toBe(0);
    expect(dbToGain(40)).toBeCloseTo(dbToGain(12));
    expect(gainToDb(2)).toBeCloseTo(6.02, 2);
    expect(gainToDb(0)).toBe(-60);
  });

  it('silences muted and hidden tracks, and every track but the soloed ones', () => {
    const tracks = [{ volume: 0.5 }, { muted: true }, { hidden: true }, {}];
    expect(tracks.map((_, index) => trackGain(tracks, index))).toEqual([0.5, 0, 0, 1]);
    const soloed = [{ volume: 0.5 }, { solo: true }, {}];
    expect(soloed.map((_, index) => trackGain(soloed, index))).toEqual([0, 1, 0]);
    expect(trackGain([{ solo: true, muted: true }], 0)).toBe(0);
    expect(trackGain([], 4)).toBe(1);
  });

  it('knows when only the browser renderer can reproduce the sound', () => {
    expect(hasMixerSettings([{ muted: true }, { volume: 1, pan: 0, eq: { low: 0 } }])).toBe(false);
    expect(hasMixerSettings([{ volume: 0.8 }])).toBe(true);
    expect(hasMixerSettings([{ pan: -1 }])).toBe(true);
    expect(hasMixerSettings([{ eq: { high: 3 } }])).toBe(true);
    expect(hasMixerSettings([{ solo: true }])).toBe(true);
    expect(hasMixerSettings([{}], 0.5)).toBe(true);
  });
});

describe('track bus', () => {
  it('runs sound through the EQ, the balance and the fader, and applies the settings', () => {
    const { context, made } = fakeContext();
    const destination = { kind: 'destination' };
    const bus = createTrackBus(context, destination as unknown as AudioNode, true);
    bus.apply({ pan: 0.25, eq: { low: -6, high: 3 } }, 0.5);

    const order: string[] = [];
    let current = bus.input as unknown as { kind: string; to: { kind: string; to: unknown[] }[] };
    while (current) {
      order.push(current.kind);
      current = current.to?.[0] as typeof current;
    }
    expect(order).toEqual(['gain', 'filter', 'filter', 'filter', 'gain', 'splitter', 'gain', 'merger', 'gain', 'destination']);
    const values = (kind: string) => made.filter((n) => n.kind === kind).map((n) => (n as unknown as { gain: { value: number } }).gain.value);
    expect(values('filter')).toEqual([-6, 0, 3]);
    // input, stereo, left, right, fader
    expect(values('gain')).toEqual([1, 1, 0.75, 1, 0.5]);
    expect(bus.analyser).not.toBeNull();
  });
});
