/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { Blend, ChevronsRight, Droplet, Flame, Maximize2, MoveRight, Sparkles, SquareSplitHorizontal, type LucideIcon } from 'lucide-react';
import type { TransitionType } from '../../../types';

const ICONS: Record<Exclude<TransitionType, 'none'>, LucideIcon> = {
  fade: Blend,
  slide: MoveRight,
  wipe: SquareSplitHorizontal,
  push: ChevronsRight,
  'cross-zoom': Maximize2,
  'dreamy-zoom': Sparkles,
  'linear-blur': Droplet,
  'film-burn': Flame,
};

interface TransitionHandleProps {
  left: string;
  width: string;
  title: string;
  label?: string;
  type?: TransitionType;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void;
}

// A cross-fade zone: two curves trading places, with the transition type in the middle.
// It starts low enough to leave the clip name, fade handle and upper part of the trim edge free.
export const TransitionHandle = ({ left, width, title, label, type = 'fade', onPointerDown, onDoubleClick, onContextMenu }: TransitionHandleProps) => {
  const Icon = ICONS[type === 'none' ? 'fade' : type];
  return (
    <div
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      style={{ left, width, top: 'min(43px, 50%)', bottom: '8px', touchAction: 'none' }}
      title={title}
      data-transition={type}
      className="group/transition @container absolute z-[25] cursor-ew-resize"
    >
      <div className="absolute inset-0 overflow-hidden rounded-b-md border-x border-white/40 bg-[#0d0e12]/55 backdrop-blur-[2px] transition-colors group-hover/transition:border-white/80 group-hover/transition:bg-[#0d0e12]/35">
        <svg className="h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 0 C50 0 50 100 100 100 L0 100 Z" fill="white" fillOpacity="0.14" />
          <path d="M0 0 C50 0 50 100 100 100 M0 100 C50 100 50 0 100 0" fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#17181d] shadow-[0_1px_4px_rgba(0,0,0,0.5)] transition-transform group-hover/transition:scale-110">
        <Icon size={11} strokeWidth={2.5} />
      </span>
      {label && <span className="pointer-events-none absolute inset-x-0 bottom-0.5 hidden truncate px-1 text-center text-[9px] font-medium text-white @[72px]:block">{label}</span>}
    </div>
  );
};
