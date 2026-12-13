/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Diamond, Timer, Trash2 } from 'lucide-react';
import { EASINGS, TRANSFORM_PROPERTIES, effectProperty, effectRegistry, propertyValue, setKeyframe, withTrack, type Easing, type Keyframe } from '@revideeo/player';
import type { StoredClip } from '../../types';
import { useTranslation } from '../../i18n';
import { EditableNumber } from '../../components/shared/EditableNumber';

interface Property {
  key: string;
  label: string;
  min: number;
  max: number;
  /** Factor between the stored value and the shown one. */
  unit: number;
  suffix: string;
  fallback?: number;
}

const TRANSFORMS: Record<(typeof TRANSFORM_PROPERTIES)[number], Omit<Property, 'key' | 'label'>> = {
  posX: { min: -8000, max: 8000, unit: 1, suffix: '' },
  posY: { min: -8000, max: 8000, unit: 1, suffix: '' },
  scale: { min: 0.01, max: 10, unit: 1, suffix: 'x' },
  rotation: { min: -3600, max: 3600, unit: 1, suffix: '°' },
  opacity: { min: 0, max: 1, unit: 100, suffix: '%' },
};

interface LaneProps {
  clip: StoredClip;
  track: readonly Keyframe[];
  localFrame: number;
  selected: number | null;
  label: string;
  onSelect: (at: number) => void;
  onMove: (from: number, to: number) => void;
  onSeek: (localFrame: number) => void;
}

/** The keyframes of one property over the duration of the clip. */
const Lane = ({ clip, track, localFrame, selected, label, onSelect, onMove, onSeek }: LaneProps) => {
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const last = Math.max(1, clip.durationInFrames - 1);
  const percent = (local: number) => `${(local / last) * 100}%`;

  const frameAt = (clientX: number, lane: Element) => {
    const bounds = lane.getBoundingClientRect();
    return Math.round(Math.max(0, Math.min(1, (clientX - bounds.left) / (bounds.width || 1))) * last);
  };

  // The move is applied on release, so that a drag is one undo step.
  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>, at: number) => {
    event.stopPropagation();
    const lane = event.currentTarget.parentElement!;
    const startX = event.clientX;
    let to = at;
    const move = (moved: PointerEvent) => {
      if (Math.abs(moved.clientX - startX) < 3 && to === at) return;
      to = clip.startFrame + frameAt(moved.clientX, lane);
      setDrag({ from: at, to });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      setDrag(null);
      if (to !== at) onMove(at, to);
      onSelect(to);
      onSeek(to - clip.startFrame);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  return (
    <div className="mx-1.5">
      <div data-lane={label} className="relative h-4 cursor-pointer" style={{ touchAction: 'none' }} onPointerDown={(event) => onSeek(frameAt(event.clientX, event.currentTarget))}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-[#474b57]" />
        <div className="pointer-events-none absolute inset-y-0 w-px bg-red-400" style={{ left: percent(localFrame) }} />
        {track.map((keyframe) => {
          const at = drag?.from === keyframe.at ? drag.to : keyframe.at;
          const local = at - clip.startFrame;
          if (local < 0 || local > last) return null;
          return (
            <button key={keyframe.at} type="button" aria-label={`${label} ${local}`} aria-pressed={selected === keyframe.at} onPointerDown={(event) => beginDrag(event, keyframe.at)} className="absolute top-1/2 flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center">
              <span className={`h-2 w-2 rotate-45 rounded-[1px] ${selected === keyframe.at ? 'bg-white ring-2 ring-blue-500' : 'bg-blue-400'}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const AnimationPanel = ({ clip, localFrame, onChange, onSeek }: { clip: StoredClip | null; localFrame: number; onChange: (patch: Partial<StoredClip>) => void; onSeek: (localFrame: number) => void }) => {
  const { t } = useTranslation();
  const definitions = useSyncExternalStore(effectRegistry.subscribe, effectRegistry.list);
  const [selected, setSelected] = useState<{ property: string; at: number } | null>(null);

  if (!clip || clip.type === 'audio') return <p className="rounded bg-[#202124] p-3 text-xs text-gray-500">{t('animation.selectClip')}</p>;

  const at = clip.startFrame + localFrame;
  const translated = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };

  const properties: Property[] = [
    ...TRANSFORM_PROPERTIES.map((key) => ({ key, label: t(`animation.${key}`), ...TRANSFORMS[key] })),
    ...(clip.effects ?? []).flatMap((applied) => {
      const effect = definitions.find((definition) => definition.id === applied.effectId);
      if (!effect) return [];
      const builtin = effectRegistry.isBuiltin(effect.id);
      const name = builtin ? translated(`effect.${effect.id}`, effect.name) : effect.name;
      return effect.params.filter((param) => param.type !== 'color').map((param) => ({
        key: effectProperty(effect.id, param.key),
        label: `${name}: ${builtin ? translated(`effect.param.${param.key}`, param.label) : param.label}`,
        min: param.min ?? 0,
        max: param.max ?? 1,
        unit: 1,
        suffix: '',
        fallback: Number(param.default),
      }));
    }),
  ];

  const save = (property: string, track: readonly Keyframe[], extra: Partial<StoredClip> = {}) => onChange({ ...extra, keyframes: withTrack(clip.keyframes, property, track) });

  // Turning animation off keeps the value that is on screen.
  const stop = (property: string, value: number) => {
    if (property.startsWith('effect:')) {
      const [, effectId, key] = property.split(':');
      save(property, [], { effects: clip.effects?.map((effect) => (effect.effectId === effectId ? { ...effect, params: { ...effect.params, [key]: value } } : effect)) });
    } else {
      save(property, [], { [property]: value });
    }
  };

  const iconButton = 'rounded p-0.5 text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500';

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] text-gray-500">{t('animation.hint')}</p>
      {properties.map((property) => {
        const track = clip.keyframes?.[property.key] ?? [];
        const animated = track.length > 0;
        const value = propertyValue(clip, property.key, localFrame, property.fallback);
        const here = track.some((keyframe) => keyframe.at === at);
        const previous = [...track].reverse().find((keyframe) => keyframe.at < at);
        const next = track.find((keyframe) => keyframe.at > at);
        const chosen = selected?.property === property.key ? track.find((keyframe) => keyframe.at === selected.at) : undefined;
        const jump = (keyframe: Keyframe) => {
          setSelected({ property: property.key, at: keyframe.at });
          onSeek(keyframe.at - clip.startFrame);
        };

        return (
          <section key={property.key} aria-label={property.label} className={`rounded-lg border p-1.5 ${animated ? 'border-[#34363d] bg-[#202124]' : 'border-transparent'}`}>
            <div className="flex items-center gap-1">
              <button type="button" aria-pressed={animated} aria-label={t(animated ? 'animation.stop' : 'animation.start', { name: property.label })} title={t(animated ? 'animation.stop' : 'animation.start', { name: property.label })} onClick={() => (animated ? stop(property.key, value) : save(property.key, setKeyframe([], at, value)))} className={`rounded p-0.5 ${animated ? 'text-blue-400' : 'text-gray-500 hover:text-gray-200'}`}><Timer size={14} /></button>
              <span className="min-w-0 flex-1 truncate text-[11px] text-gray-300" title={property.label}>{property.label}</span>
              {animated && <>
                <button type="button" disabled={!previous} onClick={() => previous && jump(previous)} aria-label={t('animation.previous')} title={t('animation.previous')} className={iconButton}><ChevronLeft size={13} /></button>
                <button type="button" aria-pressed={here} onClick={() => save(property.key, here ? track.filter((keyframe) => keyframe.at !== at) : setKeyframe(track, at, value))} aria-label={t(here ? 'animation.remove' : 'animation.add')} title={t(here ? 'animation.remove' : 'animation.add')} className={`rounded p-0.5 ${here ? 'text-blue-400' : 'text-gray-500 hover:text-gray-200'}`}><Diamond size={12} fill={here ? 'currentColor' : 'none'} /></button>
                <button type="button" disabled={!next} onClick={() => next && jump(next)} aria-label={t('animation.next')} title={t('animation.next')} className={iconButton}><ChevronRight size={13} /></button>
              </>}
              <EditableNumber
                label={property.label}
                value={value * property.unit}
                min={property.min * property.unit}
                max={property.max * property.unit}
                suffix={property.suffix}
                onChange={(shown) => {
                  const stored = shown / property.unit;
                  if (animated) save(property.key, setKeyframe(track, at, stored));
                  else stop(property.key, stored);
                }}
              />
            </div>
            {animated && <Lane
              clip={clip}
              track={track}
              localFrame={localFrame}
              selected={chosen?.at ?? null}
              label={property.label}
              onSelect={(keyframe) => setSelected({ property: property.key, at: keyframe })}
              onMove={(from, to) => {
                const moved = track.find((keyframe) => keyframe.at === from);
                if (moved) save(property.key, setKeyframe(track.filter((keyframe) => keyframe.at !== from), to, moved.value, moved.easing));
              }}
              onSeek={onSeek}
            />}
            {chosen && (
              <div className="mt-1 flex items-center gap-1.5">
                <select value={chosen.easing} aria-label={t('animation.easing')} title={t('animation.easing')} onChange={(event) => save(property.key, setKeyframe(track, chosen.at, chosen.value, event.target.value as Easing))} className="min-w-0 flex-1 rounded bg-[#111214] px-1.5 py-1 text-[11px] text-gray-200 outline-none">
                  {EASINGS.map((easing) => <option key={easing} value={easing}>{t(`animation.easing.${easing}`)}</option>)}
                </select>
                <button type="button" onClick={() => { save(property.key, track.filter((keyframe) => keyframe.at !== chosen.at)); setSelected(null); }} aria-label={t('animation.remove')} title={t('animation.remove')} className="rounded p-1 text-gray-500 hover:text-red-400"><Trash2 size={13} /></button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
