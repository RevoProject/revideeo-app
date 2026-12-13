/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import type { StoredClip, TransitionType } from '../../../types';
import { Film, Image, Link2, Type, Volume2 } from 'lucide-react';
import { ClipThumbnailStrip } from './ClipThumbnailStrip';
import { ClipTrimEars, ClipTrimHandles } from './ClipTrimHandles';
import { ClipFadeHandles } from './ClipFadeHandles';
import { ClipWaveform } from './ClipWaveform';
import { TransitionHandle } from './TransitionHandle';
import { useTranslation } from '../../../i18n';

// One colour per media type: a solid title strip over a darker body.
const KINDS = {
  video: { icon: Film, label: 'media.video', body: 'bg-[#1b2942]', strip: 'bg-[#2c5aad]', edge: 'ring-[#5b93f5]/60' },
  audio: { icon: Volume2, label: 'media.audio', body: 'bg-[#10302a]', strip: 'bg-[#197056]', edge: 'ring-[#3ec99a]/60' },
  image: { icon: Image, label: 'media.image', body: 'bg-[#372a14]', strip: 'bg-[#8d611b]', edge: 'ring-[#e0a33b]/60' },
  text: { icon: Type, label: 'media.text', body: 'bg-[#292145]', strip: 'bg-[#634bb8]', edge: 'ring-[#9d7cf4]/60' },
};

interface TimelineClipProps {
  clip: StoredClip;
  index: number;
  assetName: string;
  thumbnails: string[];
  showName: boolean;
  trimStart: number;
  trimEnd: number;
  isSelected: boolean;
  locked: boolean;
  touch?: boolean;
  hasTransition: boolean;
  transitionLeft: string;
  transitionWidth: string;
  transitionTitle: string;
  transitionLabel?: string;
  transitionType?: TransitionType;
  left: string;
  width: string;
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onTrimLeftPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onTrimRightPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onFadeInPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onFadeOutPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onTransitionPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onTransitionDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void;
  onTransitionContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void;
  /** Positions of keyframes, in percent of the clip width. */
  keyframes?: number[];
}

export const TimelineClip = ({
  clip,
  index,
  assetName,
  thumbnails,
  showName,
  trimStart,
  trimEnd,
  isSelected,
  locked,
  touch = false,
  hasTransition,
  transitionLeft,
  transitionWidth,
  transitionTitle,
  transitionLabel,
  transitionType,
  left,
  width,
  onContextMenu,
  onDoubleClick,
  onPointerDown,
  onClick,
  onTrimLeftPointerDown,
  onTrimRightPointerDown,
  onFadeInPointerDown,
  onFadeOutPointerDown,
  onTransitionPointerDown,
  onTransitionDoubleClick,
  onTransitionContextMenu,
  keyframes,
}: TimelineClipProps) => {
  const { t } = useTranslation();
  const kind = KINDS[clip.type ?? 'video'];
  const KindIcon = kind.icon;
  const percentOfClip = (frames: number) => Math.min(100, (frames / Math.max(1, clip.durationInFrames)) * 100);
  const fadeIn = percentOfClip((clip.type === 'audio' ? clip.audioFadeInFrames : clip.fadeInFrames) ?? 0);
  const fadeOut = percentOfClip((clip.type === 'audio' ? clip.audioFadeOutFrames : clip.fadeOutFrames) ?? 0);
  return (
  <>
    <div
      onContextMenu={onContextMenu}
      onDoubleClick={onDoubleClick}
      onPointerDown={onPointerDown}
      onClick={onClick}
      data-clip-id={clip.id}
      data-clip-index={index}
      data-clip-kind={clip.type ?? 'video'}
      style={{ left, width, touchAction: 'none' }}
      className={`group absolute top-2 bottom-2 flex min-w-[24px] cursor-grab flex-col overflow-hidden rounded-md transition-[filter] hover:brightness-110 active:cursor-grabbing ${kind.body} ${isSelected ? 'z-10' : 'z-[1]'}`}
    >
      <div className={`relative z-10 flex h-[18px] shrink-0 items-center gap-1 px-1.5 text-[10px] font-medium text-white ${kind.strip}`}>
        <KindIcon size={11} className="shrink-0 opacity-80" aria-hidden="true" />
        <span className="sr-only">{t(kind.label)}</span>
        {showName && <span className="truncate">{clip.type === 'text' ? clip.text ?? t('props.standardText') : assetName}</span>}
        {clip.groupId && <Link2 size={11} className="ml-auto shrink-0" aria-hidden="true" />}
      </div>
      <div className="relative min-h-0 flex-1">
        {clip.type !== 'audio' && <ClipThumbnailStrip clipId={clip.id} thumbnails={thumbnails} trimStart={trimStart} trimEnd={trimEnd} />}
        {clip.type === 'audio' && (clip.waveform?.length ?? 0) > 0 && <ClipWaveform peaks={clip.waveform ?? []} trimStart={trimStart} trimEnd={trimEnd} />}
        {(fadeIn > 0 || fadeOut > 0) && (
          <svg className="pointer-events-none absolute inset-0 z-[2] h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {fadeIn > 0 && <><path d={`M0 0 L${fadeIn} 0 L0 100 Z`} fill="black" fillOpacity="0.55" /><path d={`M0 100 L${fadeIn} 0`} stroke="white" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" /></>}
            {fadeOut > 0 && <><path d={`M100 0 L${100 - fadeOut} 0 L100 100 Z`} fill="black" fillOpacity="0.55" /><path d={`M${100 - fadeOut} 0 L100 100`} stroke="white" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" /></>}
          </svg>
        )}
      </div>
      {keyframes?.map((position) => <span key={position} data-keyframe-marker aria-hidden="true" className="pointer-events-none absolute top-px z-[25] h-1.5 w-1.5 -translate-x-1/2 rotate-45 rounded-[1px] border border-black/60 bg-amber-300" style={{ left: `clamp(11px, ${position}%, 100% - 11px)` }} />)}
      <div className={`pointer-events-none absolute inset-0 z-20 rounded-md ring-inset ${isSelected ? 'ring-2 ring-white' : `ring-1 ${kind.edge}`}`} />
      <ClipTrimHandles disabled={locked || touch} selected={isSelected} onTrimLeftPointerDown={onTrimLeftPointerDown} onTrimRightPointerDown={onTrimRightPointerDown} />
      <ClipFadeHandles disabled={locked} selected={isSelected} fadeIn={fadeIn} fadeOut={fadeOut} onFadeInPointerDown={onFadeInPointerDown ?? (() => undefined)} onFadeOutPointerDown={onFadeOutPointerDown ?? (() => undefined)} />
    </div>
    {touch && isSelected && !locked && <ClipTrimEars left={left} width={width} onTrimLeftPointerDown={onTrimLeftPointerDown} onTrimRightPointerDown={onTrimRightPointerDown} />}
    {hasTransition && <TransitionHandle left={transitionLeft} width={transitionWidth} title={transitionTitle} label={transitionLabel} type={transitionType} onPointerDown={onTransitionPointerDown} onDoubleClick={onTransitionDoubleClick} onContextMenu={onTransitionContextMenu} />}
  </>
  );
};
