import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ContextMenu } from '../src/components/shared/ContextMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ContextMenu', () => {
  it('closes on outside actions even when the target stops propagation', () => {
    const onClose = vi.fn();
    const host = document.body.appendChild(document.createElement('div'));
    // Timeline clips and track buttons do this, which used to keep the menu open.
    const outside = document.body.appendChild(document.createElement('button'));
    outside.addEventListener('pointerdown', (event) => event.stopPropagation());
    const root = createRoot(host);
    act(() => root.render(<ContextMenu x={0} y={0} items={[{ label: 'Cut', icon: null, onClick: () => {} }]} onClose={onClose} />));

    host.querySelector('button')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();

    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    outside.dispatchEvent(new Event('wheel', { bubbles: true }));
    outside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    window.dispatchEvent(new Event('blur'));
    expect(onClose).toHaveBeenCalledTimes(4);

    act(() => root.unmount());
    window.dispatchEvent(new Event('blur'));
    expect(onClose).toHaveBeenCalledTimes(4);
  });
});
