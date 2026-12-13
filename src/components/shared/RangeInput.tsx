/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useRef, type CSSProperties, type InputHTMLAttributes, type PointerEvent } from 'react';

type RangeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'min' | 'max' | 'value'> & {
  value: number;
  min?: number;
  max?: number;
};

/** How far a finger has to move before it counts as dragging the slider or scrolling past it. */
const SLOP_PX = 6;

/** A finger on a slider that has not yet shown what it wants. */
interface Touch {
  x: number;
  y: number;
  down: PointerEvent<HTMLInputElement>;
  /** The value the browser set under the finger, applied only if the touch turns out to be meant. */
  held: string | null;
  scrolling: boolean;
}

/**
 * A thin slider with a filled track. A range that crosses zero is filled from zero.
 *
 * A browser moves a slider as soon as a finger lands on it, also when the finger only starts to
 * scroll the page. So a touch changes nothing until it is a tap or a sideways drag, and
 * onPointerDown is held back until then as well.
 */
export const RangeInput = ({ value, min = 0, max = 100, className = '', style, onChange, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, ...props }: RangeInputProps) => {
  const touch = useRef<Touch | null>(null);
  const accept = (input: HTMLInputElement) => {
    const current = touch.current;
    if (!current) return;
    touch.current = null;
    onPointerDown?.(current.down);
    if (current.held === null) return;
    // Set past React's bookkeeping, so that the event reaches onChange like a real one.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, current.held);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const fraction = (at: number) => Math.max(0, Math.min(1, (at - min) / (max - min || 1)));
  const origin = fraction(min < 0 && max > 0 ? 0 : min);
  const current = fraction(value);
  const from = Math.min(origin, current);
  // Thumb centers stop half a thumb short of the edges. A fill that starts at the edge must cover that gap.
  const fill = { '--from': from, '--to': Math.max(origin, current), '--inset': from === 0 ? 0 : 1 } as CSSProperties;
  return (
    <input
      {...props}
      type="range"
      min={min}
      max={max}
      value={value}
      className={`range ${className}`}
      style={{ ...fill, ...style }}
      onPointerDown={(event) => {
        touch.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY, down: event, held: null, scrolling: false } : null;
        if (!touch.current) onPointerDown?.(event);
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        const current = touch.current;
        if (!current || current.scrolling) return;
        const dx = Math.abs(event.clientX - current.x);
        const dy = Math.abs(event.clientY - current.y);
        if (Math.max(dx, dy) < SLOP_PX) return;
        if (dx > dy) accept(event.currentTarget);
        else current.scrolling = true;
      }}
      onPointerUp={(event) => {
        onPointerUp?.(event);
        if (touch.current && !touch.current.scrolling) accept(event.currentTarget);
      }}
      onPointerCancel={(event) => {
        // The browser took the finger over to scroll. What it set on the way stays ignored.
        onPointerCancel?.(event);
        if (touch.current) touch.current.scrolling = true;
      }}
      onKeyDown={(event) => {
        touch.current = null;
        onKeyDown?.(event);
      }}
      onChange={(event) => {
        if (!touch.current) onChange?.(event);
        else touch.current.held = event.target.value;
      }}
    />
  );
};
