/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

/** The audio graph of the mixer, shared by the preview and the browser export so that both sound alike. */

export interface EqSettings {
  readonly low?: number;
  readonly mid?: number;
  readonly high?: number;
}

export interface TrackAudioSettings {
  readonly muted?: boolean;
  readonly hidden?: boolean;
  readonly solo?: boolean;
  /** Linear gain, 1 leaves the level as it is. */
  readonly volume?: number;
  /** Balance: -1 leaves only the left side, 1 only the right. */
  readonly pan?: number;
  /** Gain of each band in decibels. */
  readonly eq?: EqSettings;
}

export const MIN_DB = -60;
export const MAX_DB = 12;

export const EQ_BANDS: readonly { key: keyof EqSettings; type: BiquadFilterType; frequency: number }[] = [
  { key: 'low', type: 'lowshelf', frequency: 200 },
  { key: 'mid', type: 'peaking', frequency: 1000 },
  { key: 'high', type: 'highshelf', frequency: 4000 },
];

export const dbToGain = (db: number): number => (db <= MIN_DB ? 0 : 10 ** (Math.min(db, MAX_DB) / 20));

export const gainToDb = (gain: number): number => (gain <= 0 ? MIN_DB : Math.max(MIN_DB, Math.min(MAX_DB, 20 * Math.log10(gain))));

/** Level of a track after mute, hide and solo. */
export const trackGain = (tracks: readonly (TrackAudioSettings | undefined)[], index: number): number => {
  const track = tracks[index];
  if (track?.muted || track?.hidden) return 0;
  if (!track?.solo && tracks.some((other) => other?.solo)) return 0;
  return Math.max(0, track?.volume ?? 1);
};

/** True when the film sounds different from its clips, which only the browser renderer can reproduce. */
export const hasMixerSettings = (tracks: readonly TrackAudioSettings[], masterVolume = 1): boolean =>
  masterVolume !== 1 || tracks.some((track) => track.solo
    || (track.volume ?? 1) !== 1
    || (track.pan ?? 0) !== 0
    || EQ_BANDS.some(({ key }) => (track.eq?.[key] ?? 0) !== 0));

type ParamSetter = (param: AudioParam, value: number) => void;

export interface TrackBus {
  readonly input: AudioNode;
  readonly analyser: AnalyserNode | null;
  apply: (settings: TrackAudioSettings | undefined, gain: number, set?: ParamSetter) => void;
}

const setNow: ParamSetter = (param, value) => { param.value = value; };

export const createTrackBus = (context: BaseAudioContext, destination: AudioNode, metered = false): TrackBus => {
  const input = context.createGain();
  const filters = EQ_BANDS.map((band) => {
    const filter = context.createBiquadFilter();
    filter.type = band.type;
    filter.frequency.value = band.frequency;
    filter.gain.value = 0;
    return filter;
  });
  // Balance only turns the other side down. A stereo panner would add both sides together,
  // which makes mono sound 6 dB louder at either end.
  const stereo = context.createGain();
  // Mono sound is made stereo first, so that both sides have something to turn down.
  stereo.channelCount = 2;
  stereo.channelCountMode = 'explicit';
  const splitter = context.createChannelSplitter(2);
  const sides = [context.createGain(), context.createGain()];
  const merger = context.createChannelMerger(2);
  const fader = context.createGain();
  [input, ...filters, stereo, splitter].reduce((from, to) => { from.connect(to); return to; });
  sides.forEach((side, channel) => {
    splitter.connect(side, channel);
    side.connect(merger, 0, channel);
  });
  merger.connect(fader);
  fader.connect(destination);
  const analyser = metered ? context.createAnalyser() : null;
  if (analyser) fader.connect(analyser);
  return {
    input,
    analyser,
    apply(settings, gain, set = setNow) {
      EQ_BANDS.forEach((band, index) => set(filters[index].gain, settings?.eq?.[band.key] ?? 0));
      const pan = Math.max(-1, Math.min(1, settings?.pan ?? 0));
      set(sides[0].gain, Math.min(1, 1 - pan));
      set(sides[1].gain, Math.min(1, 1 + pan));
      set(fader.gain, gain);
    },
  };
};
