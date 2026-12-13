/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RangeInput } from '../src/components/shared/RangeInput';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | null = null;

const setup = () => {
  const onChange = vi.fn();
  const onBegin = vi.fn();
  const container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root?.render(<RangeInput aria-label="level" value={50} onPointerDown={onBegin} onChange={(event) => onChange(Number(event.target.value))} />));
  return { slider: container.querySelector('input') as HTMLInputElement, onChange, onBegin };
};

const pointer = (slider: HTMLInputElement, type: string, pointerType: string, x = 100, y = 100) =>
  act(() => { slider.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, clientX: x, clientY: y })); });

/** What a browser does when a finger lands on a slider. */
const land = (slider: HTMLInputElement, pointerType: string) => {
  pointer(slider, 'pointerdown', pointerType);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slider, '80');
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe('RangeInput on touch', () => {
  it('ignores a finger that scrolls past', () => {
    const { slider, onChange, onBegin } = setup();
    land(slider, 'touch');
    pointer(slider, 'pointermove', 'touch', 102, 130);
    pointer(slider, 'pointercancel', 'touch');
    expect(onChange).not.toHaveBeenCalled();
    expect(onBegin).not.toHaveBeenCalled();
    expect(slider.value).toBe('50');
  });

  it('applies a tap when the finger lifts', () => {
    const { slider, onChange, onBegin } = setup();
    land(slider, 'touch');
    expect(onChange).not.toHaveBeenCalled();
    pointer(slider, 'pointerup', 'touch');
    expect(onBegin).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(80);
  });

  it('follows a sideways drag', () => {
    const { slider, onChange, onBegin } = setup();
    land(slider, 'touch');
    pointer(slider, 'pointermove', 'touch', 120, 103);
    expect(onBegin).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith(80);
  });

  it('changes at once with a mouse', () => {
    const { slider, onChange, onBegin } = setup();
    land(slider, 'mouse');
    expect(onBegin).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(80);
  });
});
