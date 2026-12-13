/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useEffect, useRef, useState } from 'react';
import { createAudioWaveform } from '../utils/audioWaveform';
import type { MediaAsset } from '../editor/editorTypes';

const PREVIEW_WIDTH = 320;
/** A file the browser cannot seek in must not hold up the ones after it. */
const SEEK_TIMEOUT = 10_000;

export const createVideoThumbnails = (blob: Blob, count = 8): Promise<string[]> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    const thumbnails: string[] = [];
    let duration = 0;
    let index = 0;
    let timer = 0;
    let done = false;
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(thumbnails);
    };
    const seek = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(finish, SEEK_TIMEOUT);
      video.currentTime = duration * (index + 0.5) / count;
    };
    video.onloadedmetadata = () => {
      duration = Number.isFinite(video.duration) ? video.duration : 0;
      if (!video.videoWidth || !duration) finish();
      else seek();
    };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = PREVIEW_WIDTH;
      canvas.height = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * PREVIEW_WIDTH)) || 180;
      const context = canvas.getContext('2d');
      if (!context || !video.videoWidth) {
        finish();
        return;
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      thumbnails.push(canvas.toDataURL('image/jpeg', 0.78));
      index += 1;
      if (index >= count) finish();
      else seek();
    };
    video.onerror = () => finish();
    timer = window.setTimeout(finish, SEEK_TIMEOUT);
    video.src = url;
  });

export const createImageThumbnail = async (blob: Blob): Promise<string[]> => {
  try {
    // The browser decodes and scales the picture off the main thread.
    const bitmap = await createImageBitmap(blob, { resizeWidth: PREVIEW_WIDTH, resizeQuality: 'medium' });
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    return [canvas.toDataURL('image/webp', 0.8)];
  } catch {
    return [];
  }
};

type Preview = Partial<Pick<MediaAsset, 'thumbnails' | 'waveform'>>;

const missingPreview = (asset: MediaAsset): boolean =>
  asset.blob.type.startsWith('audio/') ? !asset.waveform?.length : !asset.thumbnails?.length;

const createPreview = async ({ blob }: MediaAsset): Promise<Preview> => {
  if (blob.type.startsWith('audio/')) return { waveform: await createAudioWaveform(blob) };
  return { thumbnails: blob.type.startsWith('image/') ? await createImageThumbnail(blob) : await createVideoThumbnails(blob) };
};

/**
 * Fills in thumbnails and waveforms after the editor is on screen, one file at a time,
 * starting with the files that are on the timeline.
 */
export const useAssetPreviews = (
  assets: MediaAsset[],
  clips: readonly { sourceId: string }[],
  setAssets: React.Dispatch<React.SetStateAction<MediaAsset[]>>,
): void => {
  // Files already tried, so that one without a preview is not tried forever.
  const tried = useRef(new WeakSet<Blob>());
  const busy = useRef(false);
  const [finished, setFinished] = useState(0);

  useEffect(() => {
    if (busy.current) return;
    const used = new Set(clips.map((clip) => clip.sourceId));
    const waiting = assets.filter((asset) => missingPreview(asset) && !tried.current.has(asset.blob));
    const next = waiting.find((asset) => used.has(asset.sourceId)) ?? waiting[0];
    if (!next) return;
    busy.current = true;
    tried.current.add(next.blob);
    // A short pause lets input and painting go first.
    window.setTimeout(() => {
      createPreview(next)
        .catch((): Preview => ({}))
        .then((preview) => setAssets((previous) => previous.map((asset) => (asset.blob === next.blob ? { ...asset, ...preview } : asset))))
        .finally(() => {
          busy.current = false;
          setFinished((count) => count + 1);
        });
    }, 30);
  }, [assets, clips, finished, setAssets]);
};
