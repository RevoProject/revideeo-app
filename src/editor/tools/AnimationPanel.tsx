/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useState, useSyncExternalStore } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardPaste, Copy, Diamond, FlipHorizontal2, Timer, Trash2 } from 'lucide-react';
import { EASINGS, TRANSFORM_PROPERTIES, effectProperty, effectRegistry, keyframeFrames, propertyValue, setKeyframe, valueAt, withTrack, type Easing, type Keyframe, type Keyframes } from '@revideeo/player';
import type { StoredClip } from '../../types';
import { useTranslation } from '../../i18n';
import { EditableNumber } from '../../components/shared/EditableNumber';
import { PRESETS, applyPreset, copyKeyframes, pasteKeyframes, reverseKeyframes } from '../../animation/presets';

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

// Kept outside the panel so that it survives switching to another clip or tool.
let clipboard: Keyframes | null = null;
let presetsCollapsed = false;

/** The shape of an easing, drawn from the same function that animates. */
const EasingCurve = ({ easing }: { easing: Easing }) => {
  const track = [{ at: 0, value: 0, easing }, { at: 100, value: 100, easing }];
  const points = Array.from({ length: 21 }, (_, index) => `${index === 0 ? 'M' : 'L'}${index * 5} ${100 - valueAt(track, index * 5)}`).join(' ');
  return (
    <svg viewBox="-8 -8 116 116" className="h-4 w-4" aria-hidden="true">
      <path d={easing === 'hold' ? 'M0 100 H100 V0' : points} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/** Calls `onFrame` with the frame under the pointer while it is held down. */
const scrub = (event: React.PointerEvent<HTMLElement>, last: number, onFrame: (frame: number) => void) => {
  const bounds = event.currentTarget.getBoundingClientRect();
  const seek = (clientX: number) => onFrame(Math.round(Math.max(0, Math.min(1, (clientX - bounds.left) / (bounds.width || 1))) * last));
  const move = (moved: PointerEvent) => seek(moved.clientX);
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  seek(event.clientX);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
};

interface LaneProps {
  clip: StoredClip;
  track: readonly Keyframe[];
  localFrame: number;
  selected: number | null;
  label: string;
  onSelect: (at: number) => void;
  onMove: (from: number, to: number) => void;
  onDelete: (at: number) => void;
  onSeek: (localFrame: number) => void;
}

/** The keyframes of one property over the duration of the clip. */
const Lane = ({ clip, track, localFrame, selected, label, onSelect, onMove, onDelete, onSeek }: LaneProps) => {
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const last = Math.max(1, clip.durationInFrames - 1);
  const position = (at: number) => `${(Math.max(0, Math.min(last, at - clip.startFrame)) / last) * 100}%`;

  // The move is applied on release, so that a drag is one undo step.
  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>, at: number) => {
    event.stopPropagation();
    const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
    const startX = event.clientX;
    let to = at;
    const move = (moved: PointerEvent) => {
      if (Math.abs(moved.clientX - startX) < 3 && to === at) return;
      to = clip.startFrame + Math.round(Math.max(0, Math.min(1, (moved.clientX - bounds.left) / (bounds.width || 1))) * last);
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

  const onKey = (event: React.KeyboardEvent, at: number) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (event.key === 'Delete' || event.key === 'Backspace') onDelete(at);
    else if (step) {
      // Stop next to the neighbours: passing one would hand the focus to another keyframe.
      const index = track.findIndex((keyframe) => keyframe.at === at);
      const min = Math.max(clip.startFrame, (track[index - 1]?.at ?? -Infinity) + 1);
      const max = Math.min(clip.startFrame + last, (track[index + 1]?.at ?? Infinity) - 1);
      const to = Math.max(min, Math.min(max, at + step * (event.shiftKey ? 10 : 1)));
      if (to !== at) {
        onMove(at, to);
        onSelect(to);
        onSeek(to - clip.startFrame);
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="mx-2">
      <div data-lane={label} className="relative h-5 cursor-pointer" style={{ touchAction: 'none' }} onPointerDown={(event) => scrub(event, last, onSeek)}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-[#3d414b]" />
        {/* Solid where the value changes, dashed where it jumps. */}
        {track.slice(0, -1).map((keyframe, index) => <div key={keyframe.at} className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${keyframe.easing === 'hold' ? 'border-t border-dashed border-blue-400/60' : track[index + 1].value === keyframe.value ? 'h-0.5 bg-[#5a5f6c]' : 'h-0.5 bg-blue-500/70'}`} style={{ left: position(keyframe.at), right: `calc(100% - ${position(track[index + 1].at)})` }} />)}
        <div className="pointer-events-none absolute inset-y-0 w-px bg-[#ff5a5f]" style={{ left: `${(localFrame / last) * 100}%` }} />
        {track.map((keyframe, index) => {
          const at = drag?.from === keyframe.at ? drag.to : keyframe.at;
          const local = at - clip.startFrame;
          if (local < 0 || local > last) return null;
          return (
            <button key={index} type="button" data-own-keys aria-label={`${label} ${local}`} aria-pressed={selected === keyframe.at} onPointerDown={(event) => { event.currentTarget.focus(); beginDrag(event, keyframe.at); }} onKeyDown={(event) => onKey(event, keyframe.at)} className="group absolute top-1/2 flex h-5 w-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center outline-none" style={{ left: position(at) }}>
              <span className={`h-[9px] w-[9px] rotate-45 rounded-[1px] border border-[#18191c] group-focus-visible:ring-2 group-focus-visible:ring-white ${selected === keyframe.at ? 'bg-white ring-2 ring-blue-500' : 'bg-amber-300 group-hover:bg-amber-200'}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface AnimationPanelProps {
  clip: StoredClip | null;
  fps: number;
  composition: { width: number; height: number };
  localFrame: number;
  onChange: (patch: Partial<StoredClip>) => void;
  onSeek: (localFrame: number) => void;
}

export const AnimationPanel = ({ clip, fps, composition, localFrame, onChange, onSeek }: AnimationPanelProps) => {
  const { t } = useTranslation();
  const definitions = useSyncExternalStore(effectRegistry.subscribe, effectRegistry.list);
  const [selected, setSelected] = useState<{ property: string; at: number } | null>(null);
  const [copied, setCopied] = useState(clipboard !== null);
  const [showPresets, setShowPresets] = useState(!presetsCollapsed);

  if (!clip || clip.type === 'audio') return <p className="rounded bg-[#202124] p-3 text-xs text-gray-500">{t('animation.selectClip')}</p>;

  const at = clip.startFrame + localFrame;
  const last = Math.max(1, clip.durationInFrames - 1);
  const translated = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };
  const seconds = (frames: number) => `${(frames / fps).toFixed(2)}s`;

  const groups: { title: string; properties: Property[] }[] = [
    { title: t('animation.transform'), properties: TRANSFORM_PROPERTIES.map((key) => ({ key, label: t(`animation.${key}`), ...TRANSFORMS[key] })) },
    ...(clip.effects ?? []).flatMap((applied) => {
      const effect = definitions.find((definition) => definition.id === applied.effectId);
      if (!effect) return [];
      const builtin = effectRegistry.isBuiltin(effect.id);
      const properties = effect.params.filter((param) => param.type !== 'color').map((param) => ({
        key: effectProperty(effect.id, param.key),
        label: builtin ? translated(`effect.param.${param.key}`, param.label) : param.label,
        min: param.min ?? 0,
        max: param.max ?? 1,
        unit: 1,
        suffix: '',
        fallback: Number(param.default),
      }));
      return properties.length > 0 ? [{ title: builtin ? translated(`effect.${effect.id}`, effect.name) : effect.name, properties }] : [];
    }),
  ];
  const all = groups.flatMap((group) => group.properties);

  const frames = keyframeFrames(clip);
  const animated = Object.keys(clip.keyframes ?? {}).length > 0;
  const previousFrame = [...frames].reverse().find((frame) => frame < localFrame);
  const nextFrame = frames.find((frame) => frame > localFrame);

  const save = (property: string, track: readonly Keyframe[], extra: Partial<StoredClip> = {}) => onChange({ ...extra, keyframes: withTrack(clip.keyframes, property, track) });
  const valueOf = (property: Property) => propertyValue(clip, property.key, localFrame, property.fallback);

  // Turning animation off keeps the value that is on screen.
  const stop = (property: string, value: number) => {
    if (property.startsWith('effect:')) {
      const [, effectId, key] = property.split(':');
      save(property, [], { effects: clip.effects?.map((effect) => (effect.effectId === effectId ? { ...effect, params: { ...effect.params, [key]: value } } : effect)) });
    } else {
      save(property, [], { [property]: value });
    }
  };

  // A keyframe of every animated property freezes the whole look at this moment.
  const keyAll = () => {
    let keyframes = clip.keyframes ?? {};
    for (const property of all) {
      const track = keyframes[property.key];
      if (track?.length) keyframes = withTrack(keyframes, property.key, setKeyframe(track, at, valueOf(property)));
    }
    onChange({ keyframes });
  };

  const removeAll = () => {
    setSelected(null);
    onChange({ keyframes: {}, posX: clip.posX, posY: clip.posY, scale: clip.scale, rotation: clip.rotation, opacity: clip.opacity, effects: clip.effects });
  };

  const navButton = 'rounded-md bg-[#202124] p-1.5 text-gray-400 enabled:hover:bg-[#2a2b30] enabled:hover:text-white disabled:opacity-30';
  const smallButton = 'rounded p-0.5 text-gray-500 hover:text-gray-200 disabled:opacity-30 disabled:hover:text-gray-500';
  const actionButton = 'flex flex-col items-center gap-1 rounded-md bg-[#202124] p-1.5 text-[10px] leading-tight text-gray-400 enabled:hover:bg-[#2a2b30] enabled:hover:text-white disabled:opacity-30';

  const renderProperty = (property: Property) => {
    const track = clip.keyframes?.[property.key] ?? [];
    const on = track.length > 0;
    const value = valueOf(property);
    const here = track.some((keyframe) => keyframe.at === at);
    const previous = [...track].reverse().find((keyframe) => keyframe.at < at);
    const next = track.find((keyframe) => keyframe.at > at);
    const chosen = selected?.property === property.key ? track.find((keyframe) => keyframe.at === selected.at) : undefined;
    const jump = (keyframe: Keyframe) => {
      setSelected({ property: property.key, at: keyframe.at });
      onSeek(keyframe.at - clip.startFrame);
    };
    const move = (from: number, to: number, changed: Partial<Keyframe> = {}) => {
      const moved = track.find((keyframe) => keyframe.at === from);
      if (!moved) return;
      const next = { ...moved, ...changed };
      save(property.key, setKeyframe(track.filter((keyframe) => keyframe.at !== from), to, next.value, next.easing));
      setSelected({ property: property.key, at: to });
    };
    const remove = (keyframeAt: number) => {
      save(property.key, track.filter((keyframe) => keyframe.at !== keyframeAt));
      setSelected(null);
    };
    const toggle = t(on ? 'animation.stop' : 'animation.start', { name: property.label });

    return (
      <section key={property.key} aria-label={property.label} className={`rounded-lg border ${on ? 'border-[#34363d] bg-[#202124] p-1.5' : 'border-transparent px-1.5'}`}>
        <div className="flex h-6 items-center gap-1.5">
          <button type="button" aria-pressed={on} aria-label={toggle} title={toggle} onClick={() => (on ? stop(property.key, value) : save(property.key, setKeyframe([], at, value)))} className={`rounded p-0.5 ${on ? 'text-amber-300' : 'text-gray-500 hover:text-gray-200'}`}><Timer size={14} /></button>
          <span className={`min-w-0 flex-1 truncate text-[11px] ${on ? 'font-semibold text-gray-200' : 'text-gray-400'}`} title={property.label}>{property.label}</span>
          {on && <span className="flex items-center">
            <button type="button" disabled={!previous} onClick={() => previous && jump(previous)} aria-label={t('animation.previous')} title={t('animation.previous')} className={smallButton}><ChevronLeft size={13} /></button>
            <button type="button" aria-pressed={here} onClick={() => save(property.key, here ? track.filter((keyframe) => keyframe.at !== at) : setKeyframe(track, at, value))} aria-label={t(here ? 'animation.remove' : 'animation.add')} title={t(here ? 'animation.remove' : 'animation.add')} className={`rounded p-0.5 ${here ? 'text-amber-300' : 'text-gray-500 hover:text-gray-200'}`}><Diamond size={12} fill={here ? 'currentColor' : 'none'} /></button>
            <button type="button" disabled={!next} onClick={() => next && jump(next)} aria-label={t('animation.next')} title={t('animation.next')} className={smallButton}><ChevronRight size={13} /></button>
          </span>}
          <span className="flex w-14 justify-end">
            <EditableNumber
              label={property.label}
              value={value * property.unit}
              min={property.min * property.unit}
              max={property.max * property.unit}
              suffix={property.suffix}
              onChange={(shown) => {
                const stored = shown / property.unit;
                if (on) save(property.key, setKeyframe(track, at, stored));
                else stop(property.key, stored);
              }}
            />
          </span>
        </div>
        {on && <Lane clip={clip} track={track} localFrame={localFrame} selected={chosen?.at ?? null} label={property.label} onSelect={(keyframe) => setSelected({ property: property.key, at: keyframe })} onMove={(from, to) => move(from, to)} onDelete={remove} onSeek={onSeek} />}
        {chosen && (
          <div className="mt-1.5 flex flex-col gap-1.5 rounded-md bg-[#111214] p-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
              <span className="flex items-center gap-1">{t('animation.time')}<EditableNumber label={t('animation.time')} value={(chosen.at - clip.startFrame) / fps} min={0} max={last / fps} suffix="s" onChange={(time) => { const to = clip.startFrame + Math.round(time * fps); move(chosen.at, to); onSeek(to - clip.startFrame); }} /></span>
              <span className="flex items-center gap-1">{t('animation.value')}<EditableNumber label={t('animation.value')} value={chosen.value * property.unit} min={property.min * property.unit} max={property.max * property.unit} suffix={property.suffix} onChange={(shown) => move(chosen.at, chosen.at, { value: shown / property.unit })} /></span>
              <button type="button" onClick={() => remove(chosen.at)} aria-label={t('animation.remove')} title={t('animation.remove')} className="rounded p-0.5 text-gray-500 hover:text-red-400"><Trash2 size={13} /></button>
            </div>
            <div role="group" aria-label={t('animation.easing')} className="grid grid-cols-5 gap-1">
              {EASINGS.map((easing) => <button key={easing} type="button" aria-pressed={chosen.easing === easing} aria-label={t(`animation.easing.${easing}`)} title={t(`animation.easing.${easing}`)} onClick={() => move(chosen.at, chosen.at, { easing })} className={`flex justify-center rounded p-1 ${chosen.easing === easing ? 'bg-blue-600 text-white' : 'bg-[#202124] text-gray-400 hover:text-white'}`}><EasingCurve easing={easing} /></button>)}
            </div>
            <button type="button" onClick={() => save(property.key, track.map((keyframe) => ({ ...keyframe, easing: chosen.easing })))} className="text-left text-[10px] text-blue-400 hover:text-blue-300">{t('animation.easingAll')}</button>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 text-xs tabular-nums text-gray-200">{seconds(localFrame)}<span className="text-gray-500"> / {seconds(clip.durationInFrames)}</span></span>
        <button type="button" disabled={previousFrame === undefined} onClick={() => previousFrame !== undefined && onSeek(previousFrame)} aria-label={t('animation.previousAny')} title={t('animation.previousAny')} className={navButton}><ChevronLeft size={14} /></button>
        <button type="button" disabled={!animated} onClick={keyAll} aria-label={t('animation.keyAll')} title={t('animation.keyAll')} className={navButton}><Diamond size={14} /></button>
        <button type="button" disabled={nextFrame === undefined} onClick={() => nextFrame !== undefined && onSeek(nextFrame)} aria-label={t('animation.nextAny')} title={t('animation.nextAny')} className={navButton}><ChevronRight size={14} /></button>
      </div>

      <div className="flex flex-col gap-1.5">
        <button type="button" aria-expanded={showPresets} onClick={() => { presetsCollapsed = showPresets; setShowPresets(!showPresets); }} className="flex items-center justify-between text-left text-xs font-bold text-gray-300">{t('animation.presets')}<ChevronDown size={14} className={`text-gray-500 transition-transform ${showPresets ? '' : '-rotate-90'}`} /></button>
        {showPresets && <div className="grid grid-cols-2 gap-1">
          {PRESETS.map((preset) => <button key={preset} type="button" data-preset={preset} onClick={() => { setSelected(null); onChange({ keyframes: applyPreset(clip, preset, { fps, localFrame, ...composition }) }); }} className="truncate rounded-md border border-[#2c2d33] bg-[#202124] px-2 py-1.5 text-left text-[11px] text-gray-300 hover:border-blue-500 hover:bg-[#2a2b30]">{t(`animation.preset.${preset}`)}</button>)}
        </div>}
      </div>

      {!animated && <p className="text-[11px] text-gray-500">{t('animation.hint')}</p>}

      {/* Stays in view while scrolling, so that there is always somewhere to scrub. */}
      <div className="sticky -top-4 z-10 -mb-2 border-b border-[#303136] bg-[#18191c] px-[15px] pt-1">
        <div data-ruler className="relative h-5 cursor-ew-resize select-none text-[9px] tabular-nums text-gray-500" style={{ touchAction: 'none' }} onPointerDown={(event) => scrub(event, last, onSeek)}>
          {[0, 0.25, 0.5, 0.75, 1].map((part) => <span key={part} className="pointer-events-none absolute bottom-0 flex flex-col" style={{ left: `${part * 100}%`, transform: `translateX(-${part * 100}%)`, alignItems: part === 0 ? 'flex-start' : part === 1 ? 'flex-end' : 'center' }}>{((part * last) / fps).toFixed(1)}<span className="h-1 w-px bg-[#5a5d68]" /></span>)}
          <span className="pointer-events-none absolute bottom-0 h-3 w-2 -translate-x-1/2 bg-[#ff5a5f] [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" style={{ left: `${(localFrame / last) * 100}%` }} />
        </div>
      </div>

      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-1">
          <span className="text-xs font-bold text-gray-300">{group.title}</span>
          {group.properties.map(renderProperty)}
        </div>
      ))}

      <div className="grid grid-cols-4 gap-1 border-t border-[#303136] pt-3">
        <button type="button" disabled={!animated} onClick={() => { clipboard = copyKeyframes(clip); setCopied(true); }} className={actionButton}><Copy size={14} />{t('animation.copy')}</button>
        <button type="button" disabled={!copied} onClick={() => clipboard && onChange({ keyframes: pasteKeyframes(clip, clipboard) })} className={actionButton}><ClipboardPaste size={14} />{t('animation.paste')}</button>
        <button type="button" disabled={!animated} onClick={() => { setSelected(null); onChange({ keyframes: reverseKeyframes(clip.keyframes ?? {}) }); }} className={actionButton}><FlipHorizontal2 size={14} />{t('animation.reverse')}</button>
        <button type="button" disabled={!animated} onClick={removeAll} className={actionButton}><Trash2 size={14} />{t('animation.clear')}</button>
      </div>
    </div>
  );
};
