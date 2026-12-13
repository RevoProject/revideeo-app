/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useEffect, useRef, useState } from 'react';
import { createAudioWaveform } from '../utils/audioWaveform';
import type { MediaAsset } from '../editor/editorTypes';
import { previewKey, readThumbnails, writeThumbnails } from './previewCache';

const PREVIEW_WIDTH = 320;
/** A file the browser cannot seek in must not hold up the ones after it. */
const SEEK_TIMEOUT = 10_000;
const THUMBNAILS = 8;
/** Files previewed at the same time. Each has a decoder of its own. */
const PARALLEL = Math.max(1, Math.min(4, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 2) / 2)));

type PartialListener = (thumbnails: string[]) => void;

// The full strip from the pictures made so far, the last one standing in for the rest.
const filled = (made: string[], count: number): string[] =>
  Array.from({ length: count }, (_, index) => made[Math.min(index, made.length - 1)]);

const toDataUrl = (source: CanvasImageSource & { width: number; height: number }): string => {
  const canvas = document.createElement('canvas');
  canvas.width = source.width as number;
  canvas.height = source.height as number;
  canvas.getContext('2d')?.drawImage(source, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.78);
};

/**
 * Decodes the frames straight from the file. Where a key frame lies close enough to the
 * wanted moment it is used instead, which costs one frame rather than all those before it.
 */
const decodeThumbnails = async (blob: Blob, count: number, onPartial?: PartialListener): Promise<string[]> => {
  const { ALL_FORMATS, BlobSource, CanvasSink, EncodedPacketSink, Input } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return [];
    const first = await track.getFirstTimestamp();
    const step = ((await track.computeDuration()) - first) / count;
    if (!(step > 0)) return [];
    const packets = new EncodedPacketSink(track);
    const moments: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const wanted = first + step * (index + 0.5);
      const key = await packets.getKeyPacket(wanted, { verifyKeyPackets: true });
      moments.push(key && wanted - key.timestamp <= step ? key.timestamp : wanted);
    }
    const made: string[] = [];
    for await (const frame of new CanvasSink(track, { width: PREVIEW_WIDTH, poolSize: 1 }).canvasesAtTimestamps(moments)) {
      if (!frame) return [];
      made.push(toDataUrl(frame.canvas));
      // Only the first: every update re-renders the editor.
      if (made.length === 1) onPartial?.(filled(made, count));
    }
    return made.length === count ? made : [];
  } finally {
    input.dispose();
  }
};

// The slow way, through a video element, for what the decoder above cannot read.
const seekThumbnails = (blob: Blob, count: number): Promise<string[]> =>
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

export const createVideoThumbnails = async (blob: Blob, onPartial?: PartialListener, count = THUMBNAILS): Promise<string[]> => {
  if (typeof VideoDecoder !== 'undefined') {
    const decoded = await decodeThumbnails(blob, count, onPartial).catch((): string[] => []);
    if (decoded.length > 0) return decoded;
  }
  return seekThumbnails(blob, count);
};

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

const isVideo = ({ blob }: MediaAsset): boolean => !blob.type.startsWith('audio/') && !blob.type.startsWith('image/');

const createPreview = async (asset: MediaAsset, onPartial: PartialListener): Promise<Preview> => {
  const { blob } = asset;
  if (blob.type.startsWith('audio/')) return { waveform: await createAudioWaveform(blob) };
  if (!isVideo(asset)) return { thumbnails: await createImageThumbnail(blob) };
  const thumbnails = await createVideoThumbnails(blob, onPartial);
  if (thumbnails.length > 0) void previewKey(blob).then((key) => writeThumbnails(key, thumbnails));
  return { thumbnails };
};

// Thumbnails kept from earlier sessions, for all files at once.
const readKept = async (assets: MediaAsset[]): Promise<Map<Blob, string[]>> => {
  const found = await Promise.all(assets.map(async (asset) => {
    const thumbnails = await previewKey(asset.blob).then(readThumbnails).catch(() => null);
    return thumbnails ? [[asset.blob, thumbnails] as const] : [];
  }));
  return new Map(found.flat());
};

/**
 * Fills in thumbnails and waveforms after the editor is on screen: first what was kept,
 * then a few files at a time, starting with the files that are on the timeline.
 */
export const useAssetPreviews = (
  assets: MediaAsset[],
  clips: readonly { sourceId: string }[],
  setAssets: React.Dispatch<React.SetStateAction<MediaAsset[]>>,
): void => {
  // Files already looked up and tried, so that one without a preview is not tried forever.
  const lookedUp = useRef(new WeakSet<Blob>());
  const tried = useRef(new WeakSet<Blob>());
  const lookingUp = useRef(false);
  const running = useRef(0);
  const [finished, setFinished] = useState(0);

  useEffect(() => {
    if (lookingUp.current) return;
    const waiting = assets.filter((asset) => missingPreview(asset) && !tried.current.has(asset.blob));

    const unknown = waiting.filter((asset) => isVideo(asset) && !lookedUp.current.has(asset.blob));
    if (unknown.length > 0) {
      lookingUp.current = true;
      unknown.forEach((asset) => lookedUp.current.add(asset.blob));
      void readKept(unknown)
        .then((kept) => {
          if (kept.size > 0) setAssets((previous) => previous.map((asset) => (kept.has(asset.blob) ? { ...asset, thumbnails: kept.get(asset.blob)! } : asset)));
        })
        .finally(() => {
          lookingUp.current = false;
          setFinished((count) => count + 1);
        });
      return;
    }

    const used = new Set(clips.map((clip) => clip.sourceId));
    waiting.sort((a, b) => Number(used.has(b.sourceId)) - Number(used.has(a.sourceId)));
    for (const next of waiting.slice(0, Math.max(0, PARALLEL - running.current))) {
      running.current += 1;
      tried.current.add(next.blob);
      const apply = (preview: Preview) => setAssets((previous) => previous.map((asset) => (asset.blob === next.blob ? { ...asset, ...preview } : asset)));
      // A short pause lets input and painting go first.
      window.setTimeout(() => {
        createPreview(next, (thumbnails) => apply({ thumbnails }))
          .catch((): Preview => ({}))
          .then(apply)
          .finally(() => {
            running.current -= 1;
            setFinished((count) => count + 1);
          });
      }, 30);
    }
  }, [assets, clips, finished, setAssets]);
};
