/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { getEffectEngine } from './effects/engine.js';
import { effectRegistry } from './effects/registry.js';
import type { ClipEffect } from './effects/types.js';

/** Longest side processed for the preview. */
const PREVIEW_SIZE = 1280;

interface EffectCanvasProps {
  mediaRef: RefObject<HTMLVideoElement | HTMLImageElement | null>;
  effects: readonly ClipEffect[];
  time: number;
  style: CSSProperties;
}

/** Shows a video or image element with effects applied, in place of the element itself. */
export const EffectCanvas = ({ mediaRef, effects, time, style }: EffectCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<() => void>(() => {});

  drawRef.current = () => {
    const media = mediaRef.current;
    const canvas = canvasRef.current;
    if (!media || !canvas) return;
    const video = media instanceof HTMLVideoElement ? media : null;
    const sourceWidth = video ? video.videoWidth : (media as HTMLImageElement).naturalWidth;
    const sourceHeight = video ? video.videoHeight : (media as HTMLImageElement).naturalHeight;
    if (!sourceWidth || !sourceHeight || (video && video.readyState < 2)) return;
    const scale = Math.min(1, PREVIEW_SIZE / Math.max(sourceWidth, sourceHeight));
    const width = Math.round(sourceWidth * scale);
    const height = Math.round(sourceHeight * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.drawImage(getEffectEngine()?.apply(media, width, height, effects, time) ?? media, 0, 0, width, height);
  };

  useEffect(() => drawRef.current(), [effects, time]);

  // Redraw when the element shows a new picture: playback and seeking finish after the frame changes.
  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    const redraw = () => drawRef.current();
    const events = ['load', 'loadeddata', 'seeked'];
    for (const event of events) media.addEventListener(event, redraw);
    const unsubscribe = effectRegistry.subscribe(redraw);
    let handle = 0;
    const video = media instanceof HTMLVideoElement && 'requestVideoFrameCallback' in media ? media : null;
    const onVideoFrame = () => {
      redraw();
      handle = video!.requestVideoFrameCallback(onVideoFrame);
    };
    if (video) handle = video.requestVideoFrameCallback(onVideoFrame);
    redraw();
    return () => {
      for (const event of events) media.removeEventListener(event, redraw);
      unsubscribe();
      video?.cancelVideoFrameCallback(handle);
    };
  }, [mediaRef]);

  return <canvas ref={canvasRef} data-effects style={style} />;
};
