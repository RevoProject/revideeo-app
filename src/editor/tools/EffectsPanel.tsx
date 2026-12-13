/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useRef, useState, useSyncExternalStore } from 'react';
import { ArrowUp, Download, Eye, EyeOff, Plus, RotateCcw, Trash2, Upload, Wand2, X } from 'lucide-react';
import { defaultEffect, effectRegistry, type ClipEffect, type EffectParam, type VideoEffect } from '@revideeo/player';
import type { StoredClip } from '../../types';
import { useTranslation } from '../../i18n';
import { EditableNumber } from '../../components/shared/EditableNumber';
import { RangeInput } from '../../components/shared/RangeInput';
import { EFFECT_TEMPLATE, importEffectFile, isImportedEffect, removeImportedEffect } from '../../effects/importedEffects';

const downloadTemplate = () => {
  const url = URL.createObjectURL(new Blob([EFFECT_TEMPLATE], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'duotone.revfx.json';
  anchor.click();
  URL.revokeObjectURL(url);
};

export const EffectsPanel = ({ clip, onChange }: { clip: StoredClip | null; onChange: (effects: ClipEffect[]) => void }) => {
  const { t } = useTranslation();
  const definitions = useSyncExternalStore(effectRegistry.subscribe, effectRegistry.list);
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const editable = clip !== null && (clip.type === 'video' || clip.type === 'image' || clip.type === undefined);
  const applied = (editable ? clip.effects : undefined) ?? [];

  // Built-in names are translated; imported effects bring their own.
  const translated = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };
  const effectName = (effect: VideoEffect) => (effectRegistry.isBuiltin(effect.id) ? translated(`effect.${effect.id}`, effect.name) : effect.name);
  const paramName = (effect: VideoEffect, param: EffectParam) => (effectRegistry.isBuiltin(effect.id) ? translated(`effect.param.${param.key}`, param.label) : param.label);

  const update = (index: number, next: ClipEffect) => onChange(applied.map((item, at) => (at === index ? next : item)));
  const moveUp = (index: number) => {
    const next = [...applied];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    onChange(next);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const effect = importEffectFile(await file.text());
      setMessage({ text: t('effects.imported', { name: effect.name }), error: false });
    } catch (error) {
      setMessage({ text: t('effects.importFailed', { error: error instanceof Error ? error.message : String(error) }), error: true });
    }
  };

  const iconButton = 'rounded p-1 text-gray-500 hover:bg-[#2f3239] hover:text-gray-200';

  return (
    <div className="flex flex-col gap-3">
      {!editable && <p className="rounded bg-[#202124] p-3 text-xs text-gray-500">{t('effects.selectClip')}</p>}

      {applied.map((item, index) => {
        const effect = definitions.find((definition) => definition.id === item.effectId);
        const name = effect ? effectName(effect) : item.effectId;
        const enabled = item.enabled !== false;
        return (
          <section key={item.effectId} aria-label={name} className="rounded-lg border border-[#34363d] bg-[#202124] p-2.5">
            <div className="flex items-center gap-1">
              <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${enabled ? 'text-gray-200' : 'text-gray-500'}`}>{name}</span>
              {index > 0 && <button type="button" onClick={() => moveUp(index)} title={t('effects.moveUp')} aria-label={t('effects.moveUp')} className={iconButton}><ArrowUp size={14} /></button>}
              <button type="button" onClick={() => update(index, { ...item, enabled: !enabled })} title={t(enabled ? 'effects.disable' : 'effects.enable')} aria-label={t(enabled ? 'effects.disable' : 'effects.enable')} aria-pressed={enabled} className={iconButton}>{enabled ? <Eye size={14} /> : <EyeOff size={14} />}</button>
              {effect && <button type="button" onClick={() => update(index, { ...defaultEffect(effect), enabled })} title={t('effects.reset')} aria-label={t('effects.reset')} className={iconButton}><RotateCcw size={14} /></button>}
              <button type="button" onClick={() => onChange(applied.filter((_, at) => at !== index))} title={t('effects.remove')} aria-label={t('effects.remove')} className={`${iconButton} hover:text-red-400`}><X size={14} /></button>
            </div>
            {!effect && <p className="mt-2 text-[11px] text-amber-400">{t('effects.missing')}</p>}
            {effect && enabled && effect.params.length > 0 && (
              <div className="mt-2 flex flex-col gap-2">
                {effect.params.map((param) => {
                  const value = item.params[param.key] ?? param.default;
                  const set = (next: number | string) => update(index, { ...item, params: { ...item.params, [param.key]: next } });
                  return param.type === 'color' ? (
                    <label key={param.key} className="flex items-center justify-between text-[11px] text-gray-400">
                      {paramName(effect, param)}
                      <input type="color" value={String(value)} onChange={(event) => set(event.target.value)} className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent" />
                    </label>
                  ) : (
                    <div key={param.key} className="flex flex-col gap-1 text-[11px] text-gray-400">
                      <span className="flex items-center justify-between"><span>{paramName(effect, param)}</span><EditableNumber label={paramName(effect, param)} value={Number(value)} min={param.min} max={param.max} onChange={set} /></span>
                      <RangeInput aria-label={paramName(effect, param)} min={param.min} max={param.max} step={param.step} value={Number(value)} onChange={(event) => set(Number(event.target.value))} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-gray-300">{t('effects.add')}</span>
        {definitions.map((effect) => (
          <div key={effect.id} className="flex items-stretch gap-1">
            <button type="button" data-effect={effect.id} disabled={!editable || applied.some((item) => item.effectId === effect.id)} onClick={() => onChange([...applied, defaultEffect(effect)])} className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-[#2c2d33] bg-[#202124] px-3 py-2 text-left text-xs text-gray-300 enabled:hover:border-blue-500 enabled:hover:bg-[#2a2b30] disabled:opacity-40">
              <span className="flex min-w-0 items-center gap-2"><Wand2 size={13} className="shrink-0 text-blue-400" /><span className="truncate">{effectName(effect)}</span></span>
              <Plus size={14} className="shrink-0 text-gray-500" />
            </button>
            {isImportedEffect(effect.id) && <button type="button" onClick={() => removeImportedEffect(effect.id)} title={t('effects.deleteImported')} aria-label={t('effects.deleteImported')} className="rounded-lg border border-[#2c2d33] bg-[#202124] px-2 text-gray-500 hover:text-red-400"><Trash2 size={14} /></button>}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-[#303136] pt-3">
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(event) => { void importFile(event.target.files?.[0]); event.target.value = ''; }} />
        <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 p-2.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/20"><Upload size={14} />{t('effects.import')}</button>
        <button type="button" onClick={downloadTemplate} className="flex items-center justify-center gap-2 p-1 text-[11px] text-gray-500 hover:text-gray-300"><Download size={12} />{t('effects.template')}</button>
        {message && <p role="status" className={`break-words rounded bg-[#202124] p-2 text-[11px] ${message.error ? 'text-red-400' : 'text-green-400'}`}>{message.text}</p>}
      </div>
    </div>
  );
};
