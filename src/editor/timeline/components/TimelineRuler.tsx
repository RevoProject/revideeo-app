/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import React from 'react';
import { getRulerStepSeconds } from '../utils/timelineGeometry';

interface TimelineRulerProps {
  totalFrames: number;
  fps: number;
  zoom: number;
  onPointerDown?: (event: React.PointerEvent<HTMLDivElement>) => void;
  /** A finger dragged along the ruler moves the playhead instead of scrolling. */
  scrub?: boolean;
  onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  children?: React.ReactNode;
}

export const TimelineRuler = ({ totalFrames, fps, zoom, scrub = false, onPointerDown, onDoubleClick, children }: TimelineRulerProps) => {
  const step = getRulerStepSeconds(totalFrames, fps, zoom);
  const marks = Array.from({ length: Math.floor(totalFrames / (step * fps)) + 1 }, (_, index) => {
    const seconds = index * step;
    const wholeSeconds = Math.floor(seconds);
    const fraction = seconds - wholeSeconds;
    const suffix = fraction > 0 ? `.${Math.round(fraction * 10)}` : '';
    return { frame: Math.min(totalFrames, Math.round(seconds * fps)), label: `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}${suffix}` };
  });
  // Four minor ticks between two labelled ones.
  const minorTick = ((step * fps) / 5 / totalFrames) * 100;
  return (
    <div className={`@container relative h-8 select-none border-b border-[#2a2c33] bg-[#141517] text-[10px] tabular-nums text-gray-500 ${scrub ? 'touch-none' : ''}`} style={{ minWidth: `${zoom * 100}%`, width: zoom < 1 ? `${zoom * 100}%` : undefined, backgroundImage: 'linear-gradient(to right, #34363e 1px, transparent 1px)', backgroundSize: `${minorTick}% 4px`, backgroundPosition: 'left bottom', backgroundRepeat: 'repeat-x' }} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick}>
      {marks.map((mark, index) => <div key={mark.frame} className="absolute bottom-0 h-2.5 border-l border-[#5a5d68]" style={{ left: `${(mark.frame / totalFrames) * 100}%` }}>{mark.frame / totalFrames < 0.97 && <span className={`absolute bottom-3 left-0 whitespace-nowrap ${marks.length > 10 && index % 2 ? 'hidden @[560px]:inline' : ''}`}>{mark.label}</span>}</div>)}
      {children}
    </div>
  );
};
