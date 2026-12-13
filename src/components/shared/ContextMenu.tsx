/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ContextMenuItem {
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

// Keys that move around or activate the menu; anything else closes it.
const MENU_KEYS = new Set(['Tab', 'Enter', 'Shift']);
const EDGE_GAP = 8;

export const ContextMenu = ({ x, y, items, onClose }: ContextMenuProps) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const [position, setPosition] = useState({ left: x, top: y });

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    setPosition({
      left: Math.max(EDGE_GAP, Math.min(x, window.innerWidth - menu.offsetWidth - EDGE_GAP)),
      top: Math.max(EDGE_GAP, Math.min(y, window.innerHeight - menu.offsetHeight - EDGE_GAP)),
    });
  }, [x, y, items.length]);

  useEffect(() => {
    const close = () => closeRef.current();
    const closeIfOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) close();
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (!MENU_KEYS.has(event.key)) close();
    };
    // Capture phase: clips, track headers and other controls stop these events from bubbling.
    window.addEventListener('pointerdown', closeIfOutside, true);
    window.addEventListener('wheel', closeIfOutside, true);
    window.addEventListener('keydown', closeOnKey, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', closeIfOutside, true);
      window.removeEventListener('wheel', closeIfOutside, true);
      window.removeEventListener('keydown', closeOnKey, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, []);

  return (
    <div
      ref={menuRef}
      role="menu"
      className="fixed z-[80] max-h-[calc(100vh-16px)] min-w-48 overflow-y-auto rounded-lg border border-[#3a3d45] bg-[#202124] p-1 shadow-2xl"
      style={position}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button key={item.label} type="button" role="menuitem" onClick={item.onClick} className={`flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs transition-colors ${item.danger ? 'text-red-400 hover:bg-red-600/15' : 'text-gray-300 hover:bg-[#2f3239]'}`}>
          {item.icon}
          {item.label}
        </button>
      ))}
    </div>
  );
};
