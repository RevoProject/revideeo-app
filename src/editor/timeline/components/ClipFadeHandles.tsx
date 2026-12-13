/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useTranslation } from '../../../i18n';

interface ClipFadeHandlesProps {
  disabled: boolean;
  selected: boolean;
  // Length of each fade as a percentage of the clip.
  fadeIn: number;
  fadeOut: number;
  onFadeInPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onFadeOutPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
}

export const ClipFadeHandles = ({ disabled, selected, fadeIn, fadeOut, onFadeInPointerDown, onFadeOutPointerDown }: ClipFadeHandlesProps) => {
  const { t } = useTranslation();
  if (disabled) return null;
  // Shown on hover, and on the selected clip for touch screens.
  const visibility = selected ? 'flex' : 'hidden [.group:hover_&]:flex';
  // A 16px target around a 9px dot, placed where the fade ends, clear of the trim grip at the edge.
  const handle = `absolute top-[18px] z-40 h-4 w-4 cursor-ew-resize items-center justify-center after:h-[9px] after:w-[9px] after:rounded-full after:border after:border-black/40 after:bg-white after:content-[''] hover:after:scale-125 ${visibility}`;
  return (
    <>
      <button type="button" data-fade-handle="in" onPointerDown={onFadeInPointerDown} style={{ left: `max(16px, ${fadeIn}%)` }} className={`-translate-x-1/2 ${handle}`} title={t('timeline.fadeIn')} aria-label={t('timeline.fadeIn')} />
      <button type="button" data-fade-handle="out" onPointerDown={onFadeOutPointerDown} style={{ right: `max(16px, ${fadeOut}%)` }} className={`translate-x-1/2 ${handle}`} title={t('timeline.fadeOut')} aria-label={t('timeline.fadeOut')} />
    </>
  );
};
