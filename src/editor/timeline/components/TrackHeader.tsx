/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import React from 'react';
import { useState } from 'react';
import { Eye, EyeOff, Lock, LockOpen, Minimize2, Rows3, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from '../../../i18n';
import type { TrackSettings } from '../../../types';

interface TrackHeaderProps {
  trackIndex: number;
  settings: TrackSettings | undefined;
  selected: boolean;
  height: number;
  mobile?: boolean;
  onSelect: () => void;
  onToggle: (key: keyof TrackSettings) => void;
  onRename: (name: string) => void;
  onContextMenu: (event: React.MouseEvent) => void;
  showControls?: boolean;
}

export const TrackHeader = ({ trackIndex, settings, selected, height, mobile = false, onSelect, onToggle, onRename, onContextMenu, showControls = true }: TrackHeaderProps) => {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(settings?.name ?? t('timeline.track', { index: String(trackIndex + 1) }));
  const commit = () => { onRename(draft.trim() || t('timeline.track', { index: String(trackIndex + 1) })); setEditing(false); };
  const label = mobile ? `V${trackIndex + 1}` : (settings?.name ?? t('timeline.track', { index: String(trackIndex + 1) }));
  const collapsed = height < 48;
  const button = (active: boolean, tone: string) => `flex h-[22px] w-[22px] items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${active ? tone : 'text-gray-500 hover:bg-white/10 hover:text-gray-200'}`;
  const controls: { key: keyof TrackSettings; title: string; active: boolean; tone: string; icon: React.ReactNode }[] = [
    { key: 'locked', title: settings?.locked ? t('timeline.unlock') : t('timeline.lock'), active: Boolean(settings?.locked), tone: 'bg-amber-400/15 text-amber-300', icon: settings?.locked ? <Lock size={12} /> : <LockOpen size={12} /> },
    { key: 'muted', title: settings?.muted ? t('timeline.unmute') : t('timeline.mute'), active: Boolean(settings?.muted), tone: 'bg-amber-400/15 text-amber-300', icon: settings?.muted ? <VolumeX size={12} /> : <Volume2 size={12} /> },
    { key: 'hidden', title: settings?.hidden ? t('timeline.show') : t('timeline.hide'), active: Boolean(settings?.hidden), tone: 'bg-amber-400/15 text-amber-300', icon: settings?.hidden ? <EyeOff size={12} /> : <Eye size={12} /> },
    { key: 'solo', title: t('timeline.solo'), active: Boolean(settings?.solo), tone: 'bg-blue-500/20 text-blue-300', icon: <span className="text-[11px] font-bold">S</span> },
    { key: 'collapsed', title: settings?.collapsed ? t('timeline.expandTrack') : t('timeline.collapseTrack'), active: Boolean(settings?.collapsed), tone: 'bg-blue-500/20 text-blue-300', icon: settings?.collapsed ? <Rows3 size={12} /> : <Minimize2 size={12} /> },
  ];
  return (
    <div onContextMenu={onContextMenu} style={{ height }} className={`relative flex min-w-0 overflow-hidden rounded-lg text-xs font-semibold transition-colors ${mobile ? 'items-center justify-center' : collapsed ? 'items-center justify-between gap-1 pl-2.5 pr-1' : 'flex-col justify-center gap-1.5 pl-2.5 pr-1.5'} ${selected ? 'bg-[#1c202c] text-gray-100' : 'bg-[#1d1e23] text-gray-400'}`}>
      {selected && <span className="absolute inset-y-0 left-0 w-[3px] bg-blue-500" />}
      {editing ? <input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === 'Enter') commit(); if (event.key === 'Escape') setEditing(false); }} className="w-full min-w-0 rounded border border-blue-500 bg-[#111214] px-1 py-0.5 text-xs text-gray-200 outline-none" /> : (
        <button type="button" onPointerDown={onSelect} onDoubleClick={(event) => { event.preventDefault(); event.stopPropagation(); if (mobile) onSelect(); else { setDraft(settings?.name ?? t('timeline.track', { index: String(trackIndex + 1) })); setEditing(true); } }} className={`min-w-0 truncate text-left ${mobile ? 'text-[11px]' : ''}`}>{label}</button>
      )}
      {showControls && <div className="-ml-1 flex shrink-0 items-center">
        {controls.map((control) => <button key={control.key} type="button" title={control.title} aria-label={control.title} aria-pressed={control.active} onPointerDown={(event) => { event.stopPropagation(); onToggle(control.key); }} className={button(control.active, control.tone)}>{control.icon}</button>)}
      </div>}
    </div>
  );
};
