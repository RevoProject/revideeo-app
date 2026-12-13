/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

export type Orientation = '16:9' | '9:16';

export type TransitionType =
  | 'none'
  | 'fade'
  | 'slide'
  | 'wipe'
  | 'push'
  | 'cross-zoom'
  | 'dreamy-zoom'
  | 'linear-blur'
  | 'film-burn';

export interface ProjectConfig {
  resolutionLabel: string;
  orientation: Orientation;
  fps: number;
  /** Mixer: linear gain of the whole film. */
  masterVolume?: number;
}

export interface StoredClip {
  id: string;
  type?: 'video' | 'text' | 'audio' | 'image';
  sourceId: string;
  trackIndex: number;
  offsetInTimeline: number;
  startFrame: number;
  durationInFrames: number;
  scale: number;
  posX: number;
  posY?: number;
  width?: number;
  height?: number;
  groupId?: string;
  rotation?: number;
  opacity?: number;
  displayName?: string;
  fitMode?: 'contain' | 'cover';
  borderRadius?: number;
  cropLeft?: number;
  cropTop?: number;
  cropRight?: number;
  cropBottom?: number;
  playbackRate?: number;
  fadeInFrames?: number;
  fadeOutFrames?: number;
  volume?: number;
  audioFadeInFrames?: number;
  audioFadeOutFrames?: number;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  textColor?: string;
  textAlign?: 'left' | 'center' | 'right';
  textBackground?: string;
  /** Outline around the letters, in composition pixels. */
  textStrokeWidth?: number;
  textStrokeColor?: string;
  waveform?: number[];
  linkedClipId?: string;
  transitionIn: TransitionType;
  transitionDurationInFrames: number;
  /** Video effects, applied in order. Video and image clips only. */
  effects?: import('@revideeo/player').ClipEffect[];
  /** Animated properties, see `animateClip`. */
  keyframes?: import('@revideeo/player').Keyframes;
}

export interface MediaAssetMeta {
  sourceId: string;
  name: string;
  durationInFrames: number;
  waveform?: number[];
}

export interface TimelineMarker {
  id: string;
  frame: number;
}

export interface TrackSettings {
  name: string;
  locked: boolean;
  muted: boolean;
  hidden: boolean;
  solo?: boolean;
  collapsed?: boolean;
  /** Mixer: linear gain, balance (-1 to 1) and EQ in decibels. */
  volume?: number;
  pan?: number;
  eq?: { low?: number; mid?: number; high?: number };
}

export interface StoredProject {
  id: string;
  name: string;
  savedAt: number;
  config: ProjectConfig;
  clips: StoredClip[];
  assets: MediaAssetMeta[];
  trackCount: number;
  markers?: TimelineMarker[];
  trackSettings?: TrackSettings[];
}

export type AppLanguage = 'pl' | 'en' | 'de';

export interface RenderServer {
  id: string;
  url: string;
  alias?: string;
}

export interface AppSettings {
  autoSaveIntervalMinutes: number; // 0 = disabled
  language: AppLanguage;
  renderServers: RenderServer[];
  mobileRenderEnabled: boolean;
}
