/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { dbToGain, gainToDb, previewMixer, EQ_BANDS, MIN_DB, MAX_DB, type MeterKey } from '@revideeo/player';
import type { TrackSettings } from '../../types';
import { EditableNumber } from '../../components/shared/EditableNumber';
import { RangeInput } from '../../components/shared/RangeInput';
import { useTranslation } from '../../i18n';

interface AudioMixerProps {
  tracks: TrackSettings[];
  masterVolume: number;
  playing: boolean;
  /** Called once before a change, so that it can be undone. */
  onBeginEdit: () => void;
  onChangeTrack: (index: number, patch: Partial<Pick<TrackSettings, 'volume' | 'pan' | 'eq'>>) => void;
  onToggle: (index: number, key: 'muted' | 'solo') => void;
  onChangeMaster: (volume: number) => void;
  onReset: () => void;
}

const SLIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

/** A level bar that redraws itself while the film plays, without re-rendering the editor. */
const Meter = ({ source, playing, onClip }: { source: MeterKey; playing: boolean; onClip?: () => void }) => {
  const cover = useRef<HTMLDivElement>(null);
  const clip = useRef(onClip);
  clip.current = onClip;

  useEffect(() => {
    const element = cover.current;
    if (!element || !playing) return;
    let frame = 0;
    let shown = 0;
    const draw = () => {
      const peak = previewMixer.level(source);
      if (peak >= 1) clip.current?.();
      const level = peak > 0 ? Math.max(0, Math.min(1, 1 - (20 * Math.log10(peak)) / MIN_DB)) : 0;
      // Falls slowly, so that short peaks can be read.
      shown = Math.max(level, shown - 0.02);
      element.style.width = `${(1 - shown) * 100}%`;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      element.style.width = '100%';
    };
  }, [source, playing]);

  return (
    <div className="relative h-1.5 overflow-hidden rounded-full" style={{ background: 'linear-gradient(to right, #22c55e 0 70%, #eab308 85%, #ef4444 100%)' }}>
      <div ref={cover} className="absolute inset-y-0 right-0 bg-[#2a2c33]" style={{ width: '100%' }} />
    </div>
  );
};

const Control = ({ label, value, min, max, step, suffix, initial, onBeginEdit, onChange }: { label: string; value: number; min: number; max: number; step: number; suffix: string; initial: number; onBeginEdit: () => void; onChange: (value: number) => void }) => (
  <label className="flex flex-col gap-0.5 text-[11px] text-gray-500">
    <span className="flex items-center justify-between">
      <span>{label}</span>
      <EditableNumber label={label} value={value} min={min} max={max} suffix={suffix} onChange={(next) => { onBeginEdit(); onChange(next); }} />
    </span>
    <RangeInput
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onPointerDown={onBeginEdit}
      onKeyDown={(event) => { if (SLIDER_KEYS.includes(event.key) && !event.repeat) onBeginEdit(); }}
      onChange={(event) => onChange(Number(event.target.value))}
      onDoubleClick={() => { onBeginEdit(); onChange(initial); }}
    />
  </label>
);

/** Decibel fader. The slider counts from the bottom of its range, so that its fill starts at the left. */
const Fader = ({ label, gain, onBeginEdit, onChange }: { label: string; gain: number; onBeginEdit: () => void; onChange: (gain: number) => void }) => {
  const db = Math.round(gainToDb(gain) * 10) / 10;
  return (
    <div className="flex items-center gap-2">
      <RangeInput
        aria-label={label}
        aria-valuetext={`${db} dB`}
        value={db - MIN_DB}
        min={0}
        max={MAX_DB - MIN_DB}
        step={0.5}
        onPointerDown={onBeginEdit}
        onKeyDown={(event) => { if (SLIDER_KEYS.includes(event.key) && !event.repeat) onBeginEdit(); }}
        onChange={(event) => onChange(dbToGain(Number(event.target.value) + MIN_DB))}
        onDoubleClick={() => { onBeginEdit(); onChange(1); }}
      />
      <span className="w-14 shrink-0 text-right">
        <EditableNumber label={label} value={db} min={MIN_DB} max={MAX_DB} suffix=" dB" onChange={(next) => { onBeginEdit(); onChange(dbToGain(next)); }} />
      </span>
    </div>
  );
};

export const AudioMixer = ({ tracks, masterVolume, playing, onBeginEdit, onChangeTrack, onToggle, onChangeMaster, onReset }: AudioMixerProps) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const [clipped, setClipped] = useState(false);
  const hasSolo = tracks.some((track) => track.solo);
  const toggle = (index: number, key: 'muted' | 'solo') => { onBeginEdit(); onToggle(index, key); };

  return (
    <div data-testid="audio-mixer" className="flex flex-col gap-2">
      {/* The highest track first, as on the timeline. */}
      {tracks.map((track, index) => ({ track, index })).reverse().map(({ track, index }) => {
        const silent = track.muted || track.hidden || (hasSolo && !track.solo);
        const changed = (track.pan ?? 0) !== 0 || EQ_BANDS.some(({ key }) => (track.eq?.[key] ?? 0) !== 0);
        return (
          <section key={index} aria-label={track.name} className="flex flex-col gap-1.5 rounded-lg border border-[#2c2d33] bg-[#202124] p-2.5">
            <div className="flex items-center gap-1.5">
              <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${silent ? 'text-gray-500' : 'text-gray-200'}`}>{track.name}</span>
              <button type="button" aria-pressed={track.muted} aria-label={`${t('mixer.mute')}: ${track.name}`} title={t('mixer.mute')} onClick={() => toggle(index, 'muted')} className={`h-6 w-6 rounded text-[10px] font-bold ${track.muted ? 'bg-red-600 text-white' : 'bg-[#2a2c33] text-gray-400 hover:text-white'}`}>M</button>
              <button type="button" aria-pressed={Boolean(track.solo)} aria-label={`${t('mixer.solo')}: ${track.name}`} title={t('mixer.solo')} onClick={() => toggle(index, 'solo')} className={`h-6 w-6 rounded text-[10px] font-bold ${track.solo ? 'bg-amber-500 text-black' : 'bg-[#2a2c33] text-gray-400 hover:text-white'}`}>S</button>
            </div>
            <div className={silent ? 'opacity-50' : undefined}>
              <Meter source={index} playing={playing} />
              <Fader label={t('mixer.track', { name: track.name })} gain={track.volume ?? 1} onBeginEdit={onBeginEdit} onChange={(volume) => onChangeTrack(index, { volume })} />
            </div>
            <button type="button" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)} className="flex items-center gap-1 text-[10px] text-gray-500 hover:text-gray-200">
              {open === index ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              {t('mixer.details')}
              {changed && <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />}
            </button>
            {open === index && (
              <div className="flex flex-col gap-2 border-t border-[#303136] pt-2">
                <Control label={t('mixer.pan')} value={Math.round((track.pan ?? 0) * 100)} min={-100} max={100} step={5} suffix="" initial={0} onBeginEdit={onBeginEdit} onChange={(pan) => onChangeTrack(index, { pan: pan / 100 })} />
                {[...EQ_BANDS].reverse().map(({ key }) => (
                  <Control key={key} label={t(`mixer.${key}`)} value={track.eq?.[key] ?? 0} min={-12} max={12} step={0.5} suffix=" dB" initial={0} onBeginEdit={onBeginEdit} onChange={(value) => onChangeTrack(index, { eq: { ...track.eq, [key]: value } })} />
                ))}
              </div>
            )}
          </section>
        );
      })}

      <section aria-label={t('mixer.master')} className="flex flex-col gap-1.5 rounded-lg border border-blue-500/40 bg-[#1d2330] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-white">{t('mixer.master')}</span>
          {clipped && <button type="button" onClick={() => setClipped(false)} title={t('mixer.clipHint')} className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{t('mixer.clip')}</button>}
        </div>
        <Meter source="left" playing={playing} onClip={() => setClipped(true)} />
        <Meter source="right" playing={playing} onClip={() => setClipped(true)} />
        <Fader label={t('mixer.master')} gain={masterVolume} onBeginEdit={onBeginEdit} onChange={onChangeMaster} />
      </section>

      <button type="button" onClick={() => { setClipped(false); onReset(); }} className="flex items-center justify-center gap-1.5 rounded-lg bg-[#202124] px-3 py-2 text-[11px] font-semibold text-gray-300 hover:bg-[#2a2b30]">
        <RotateCcw size={12} /> {t('mixer.reset')}
      </button>
      <p className="text-[10px] leading-relaxed text-gray-500">{t('mixer.hint')}</p>
    </div>
  );
};
