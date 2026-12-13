/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useTranslation } from '../../../i18n';

interface ClipTrimHandlesProps {
  disabled: boolean;
  selected: boolean;
  onTrimLeftPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onTrimRightPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}

export const ClipTrimHandles = ({ disabled, selected, onTrimLeftPointerDown, onTrimRightPointerDown }: ClipTrimHandlesProps) => {
  const { t } = useTranslation();
  if (disabled) return null;
  // Shown on hover, and on the selected clip for touch screens. Not rendered otherwise:
  // hundreds of transparent handles would still be composited on every frame of playback.
  const visibility = selected ? 'flex' : 'hidden [.group:hover_&]:flex';
  const grip = `absolute top-0 bottom-0 z-30 w-2 cursor-ew-resize items-center justify-center bg-white/85 group-has-[button:hover]:!opacity-0 hover:bg-white ${visibility}`;
  const notch = <span className="pointer-events-none h-3 w-px bg-black/50" />;
  return (
    <>
      <div onPointerDown={onTrimLeftPointerDown} style={{ touchAction: 'none' }} className={`left-0 rounded-l-md ${grip}`} title={t('timeline.trimStart')}>{notch}</div>
      <div onPointerDown={onTrimRightPointerDown} style={{ touchAction: 'none' }} className={`right-0 rounded-r-md ${grip}`} title={t('timeline.trimEnd')}>{notch}</div>
    </>
  );
};

interface ClipTrimEarsProps {
  // Where the clip starts and how wide it is, as CSS lengths within the track.
  left: string;
  width: string;
  onTrimLeftPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onTrimRightPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}

/**
 * Trim handles for fingers: as tall as the track and outside the selected clip, so that they cover
 * none of it and stay apart on a short one. They sit under the transition of a neighbour.
 */
export const ClipTrimEars = ({ left, width, onTrimLeftPointerDown, onTrimRightPointerDown }: ClipTrimEarsProps) => {
  const { t } = useTranslation();
  const ear = (side: 'start' | 'end', onPointerDown: ClipTrimEarsProps['onTrimLeftPointerDown']) => (
    <div
      data-trim-ear={side}
      role="button"
      aria-label={t(side === 'start' ? 'timeline.trimStart' : 'timeline.trimEnd')}
      onPointerDown={onPointerDown}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
      // The clip is never drawn narrower than 24px.
      style={{ left: side === 'start' ? left : `calc(${left} + max(${width}, 24px))`, touchAction: 'none' }}
      className={`absolute inset-y-0 z-[24] flex w-6 cursor-ew-resize py-2 ${side === 'start' ? '-translate-x-full justify-end' : 'justify-start'}`}
    >
      <span className={`flex w-[18px] items-center justify-center bg-white ${side === 'start' ? 'rounded-l-md' : 'rounded-r-md'}`}><span className="h-4 w-0.5 rounded-full bg-black/60" /></span>
    </div>
  );
  return <>{ear('start', onTrimLeftPointerDown)}{ear('end', onTrimRightPointerDown)}</>;
};
