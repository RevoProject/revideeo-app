/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useRef, useState } from 'react';

interface EditableNumberProps {
  value: number;
  label: string;
  min?: number;
  max?: number;
  suffix?: string;
  onChange: (value: number) => void;
}

/** A number that turns into a text field when clicked. Enter or leaving the field applies it. */
export const EditableNumber = ({ value, label, min = -Infinity, max = Infinity, suffix = '', onChange }: EditableNumberProps) => {
  const [draft, setDraft] = useState<string | null>(null);
  // Escape removes the field, which also blurs it; the blur must not apply the draft then.
  const cancelled = useRef(false);
  const shown = Number(value.toFixed(2));

  const commit = () => {
    if (draft === null || cancelled.current) return;
    const parsed = Number(draft.replace(',', '.').trim());
    setDraft(null);
    if (draft.trim() !== '' && Number.isFinite(parsed) && parsed !== shown) onChange(Math.max(min, Math.min(max, parsed)));
  };

  if (draft === null) {
    return (
      <button type="button" onClick={() => { cancelled.current = false; setDraft(String(shown)); }} aria-label={`${label}: ${shown}${suffix}`} className="cursor-text rounded px-1 text-right text-[11px] tabular-nums text-gray-300 hover:bg-[#2f3239] hover:text-white">
        {shown}{suffix}
      </button>
    );
  }

  return (
    <input
      autoFocus
      type="text"
      inputMode="decimal"
      value={draft}
      aria-label={label}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); commit(); }
        if (event.key === 'Escape') { event.stopPropagation(); cancelled.current = true; setDraft(null); }
      }}
      className="w-16 rounded bg-[#111214] px-1 text-right text-[11px] tabular-nums text-white outline-none ring-1 ring-blue-500"
    />
  );
};
