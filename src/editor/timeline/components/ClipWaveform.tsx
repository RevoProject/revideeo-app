/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

interface ClipWaveformProps {
  peaks: number[];
  trimStart: number;
  trimEnd: number;
}

// The peaks describe the whole source file; the view box shows only the used part.
export const ClipWaveform = ({ peaks, trimStart, trimEnd }: ClipWaveformProps) => {
  const points = peaks.map((peak, index) => ({ x: index + 0.5, half: Math.max(2, peak * 44) }));
  const top = points.map(({ x, half }) => `L${x} ${50 - half}`).join('');
  const bottom = [...points].reverse().map(({ x, half }) => `L${x} ${50 + half}`).join('');
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`${trimStart * peaks.length} 0 ${Math.max(0.001, trimEnd - trimStart) * peaks.length} 100`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 50${top}L${peaks.length} 50${bottom}Z`} fill="#7ee2bd" fillOpacity="0.85" />
    </svg>
  );
};
