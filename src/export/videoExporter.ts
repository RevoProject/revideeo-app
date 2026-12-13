/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { hasMixerSettings } from '@revideeo/player';
import type { StoredClip, TrackSettings } from '../types';
import { detectTrueVideoDuration } from '../utils/videoDuration';

export type VideoExportFormat = 'mp4' | 'mkv' | 'webm';
export type VideoExportTarget = { kind: 'onda' } | { kind: 'server'; serverUrl: string };

export const isOndaSupported = (): boolean => (
  'VideoEncoder' in globalThis
  && 'VideoDecoder' in globalThis
  && 'OfflineAudioContext' in globalThis
);

interface ExportAsset {
  sourceId: string;
  blob: Blob;
}

export interface VideoExportInput {
  clips: StoredClip[];
  assets: ExportAsset[];
  trackSettings: TrackSettings[];
  masterVolume?: number;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  renderEndFrame?: number;
  startFrame?: number;
  format: VideoExportFormat;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
  serverUrl?: string;
  target?: VideoExportTarget;
  normalize?: boolean;
}

export const safeName = (name: string): string => name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'revideeo-film';

export const serializeName = (name: string): string => {
  const serialized = name
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[()]/g, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .trim();
  return serialized || 'revideeo';
};

export const checkAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new DOMException('Eksport anulowany', 'AbortError');
};

export const correctAssetDurationsBeforeExport = async (
  assets: ExportAsset[],
  fps: number,
  signal?: AbortSignal,
): Promise<Map<string, number>> => {
  const corrected = new Map<string, number>();
  for (const asset of assets) {
    checkAborted(signal);
    if (asset.blob.size <= 0) continue;
    const frames = await detectTrueVideoDuration(asset.blob, fps);
    corrected.set(asset.sourceId, frames);
  }
  return corrected;
};

import { exportVideoViaRenderServer, exportVideoViaManifest, ManifestEndpointUnavailableError } from './renderClient';

/** Whether the clip uses something that only the browser renderer can draw. */
export const needsBrowserRender = (clip: StoredClip): boolean =>
  Boolean(clip.effects?.some((effect) => effect.enabled !== false)) || Object.keys(clip.keyframes ?? {}).length > 0 || Boolean(clip.textStrokeWidth);

export const exportVideo = async (input: VideoExportInput): Promise<Blob> => {
  checkAborted(input.signal);
  // The render server does not know effects, keyframes, text outlines or the mixer, so such films are rendered here.
  if (input.target?.kind === 'onda' || input.clips.some(needsBrowserRender) || hasMixerSettings(input.trackSettings, input.masterVolume)) {
    const { exportVideoWithOnda } = await import('./ondaRenderer');
    return exportVideoWithOnda(input);
  }
  try {
    return await exportVideoViaManifest(input);
  } catch (error) {
    if (!(error instanceof ManifestEndpointUnavailableError)) throw error;
    return exportVideoViaRenderServer(input);
  }
};

export const downloadVideoBlob = (blob: Blob, name: string, format: VideoExportFormat): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeName(name)}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};
