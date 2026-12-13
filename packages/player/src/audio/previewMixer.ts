/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { createTrackBus, trackGain, type TrackAudioSettings, type TrackBus } from './mixer.js';

/** Master meter channels; a number is the meter of a track. */
export type MeterKey = number | 'left' | 'right';

export interface PreviewChannel {
  setGain: (gain: number) => void;
  detach: () => void;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let masterMeters: AnalyserNode[] = [];
let tracks: readonly TrackAudioSettings[] = [];
let masterVolume = 1;
const buses = new Map<number, TrackBus>();
// An element can be turned into a source only once, so the source is kept with it.
const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
let samples = new Float32Array(0);

// Short ramps avoid clicks while a fader is moved.
const smooth = (param: AudioParam, value: number) => { param.setTargetAtTime(value, context!.currentTime, 0.015); };

const ensureContext = (): AudioContext | null => {
  if (context) return context;
  if (typeof AudioContext === 'undefined') return null;
  context = new AudioContext();
  master = context.createGain();
  master.gain.value = masterVolume;
  master.connect(context.destination);
  const splitter = context.createChannelSplitter(2);
  // The meter reads stereo even when everything that plays is mono.
  const stereo = context.createGain();
  stereo.channelCount = 2;
  stereo.channelCountMode = 'explicit';
  master.connect(stereo).connect(splitter);
  masterMeters = [0, 1].map((channel) => {
    const analyser = context!.createAnalyser();
    splitter.connect(analyser, channel);
    return analyser;
  });
  return context;
};

const busFor = (index: number): TrackBus => {
  let bus = buses.get(index);
  if (!bus) {
    bus = createTrackBus(context!, master!, true);
    bus.apply(tracks[index], trackGain(tracks, index));
    buses.set(index, bus);
  }
  return bus;
};

const peak = (analyser: AnalyserNode | null | undefined): number => {
  if (!analyser) return 0;
  if (samples.length !== analyser.fftSize) samples = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(samples);
  let highest = 0;
  for (const sample of samples) highest = Math.max(highest, Math.abs(sample));
  return highest;
};

export const previewMixer = {
  /** Routes an element through its track. Returns null where Web Audio is not available. */
  attach(element: HTMLMediaElement, trackIndex: number): PreviewChannel | null {
    if (!ensureContext()) return null;
    let source = sources.get(element);
    if (!source) {
      source = context!.createMediaElementSource(element);
      sources.set(element, source);
    }
    const gain = context!.createGain();
    source.connect(gain).connect(busFor(trackIndex).input);
    return {
      setGain: (value) => smooth(gain.gain, value),
      detach: () => { source.disconnect(); gain.disconnect(); },
    };
  },
  update(nextTracks: readonly TrackAudioSettings[], nextMaster = 1) {
    tracks = nextTracks;
    masterVolume = nextMaster;
    if (!context) return;
    smooth(master!.gain, nextMaster);
    for (const [index, bus] of buses) bus.apply(tracks[index], trackGain(tracks, index), smooth);
  },
  /** Browsers keep audio stopped until the user does something, so call this on play. */
  resume() {
    void ensureContext()?.resume();
  },
  /** Highest sample since the last moments, 1 being full scale. */
  level(key: MeterKey): number {
    if (key === 'left') return peak(masterMeters[0]);
    if (key === 'right') return peak(masterMeters[1]);
    return peak(buses.get(key)?.analyser);
  },
};
