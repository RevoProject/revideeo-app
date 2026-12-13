/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import type { CSSProperties, InputHTMLAttributes } from 'react';

type RangeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'min' | 'max' | 'value'> & {
  value: number;
  min?: number;
  max?: number;
};

/** A thin slider with a filled track. A range that crosses zero is filled from zero. */
export const RangeInput = ({ value, min = 0, max = 100, className = '', style, ...props }: RangeInputProps) => {
  const fraction = (at: number) => Math.max(0, Math.min(1, (at - min) / (max - min || 1)));
  const origin = fraction(min < 0 && max > 0 ? 0 : min);
  const current = fraction(value);
  const from = Math.min(origin, current);
  // Thumb centers stop half a thumb short of the edges. A fill that starts at the edge must cover that gap.
  const fill = { '--from': from, '--to': Math.max(origin, current), '--inset': from === 0 ? 0 : 1 } as CSSProperties;
  return <input {...props} type="range" min={min} max={max} value={value} className={`range ${className}`} style={{ ...fill, ...style }} />;
};
