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
