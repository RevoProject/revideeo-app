// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { activeEffects, defaultEffect, effectRegistry, parseEffectFile } from '@revideeo/player';
import { EFFECT_TEMPLATE, importEffectFile, removeImportedEffect } from '../src/effects/importedEffects';

const file = (patch: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(EFFECT_TEMPLATE), ...patch });

describe('video effects', () => {
  afterEach(() => { removeImportedEffect('my.duotone'); localStorage.clear(); });

  it('has a definition for every built-in with usable defaults', () => {
    const ids = effectRegistry.list().map((effect) => effect.id);
    expect(ids).toEqual(expect.arrayContaining(['greenScreen', 'blur', 'colorCorrection', 'brightnessContrast', 'sharpen', 'glow', 'vignette', 'noiseReduction']));
    const green = effectRegistry.get('greenScreen')!;
    expect(defaultEffect(green).params.keyColor).toBe('#00ff00');
  });

  it('accepts the example file', () => {
    expect(parseEffectFile(EFFECT_TEMPLATE)).toMatchObject({ id: 'my.duotone', name: 'Duotone', passes: [expect.stringContaining('effect')] });
  });

  it.each([
    ['not JSON', '{'],
    ['another format', file({ format: 'other' })],
    ['a missing shader', file({ fragment: 'void main() {}' })],
    ['a key that is not an identifier', file({ params: [{ key: 'a; uniform', default: 0 }] })],
    ['a reserved key', file({ params: [{ key: 'uImage', default: 0 }] })],
    ['an empty range', file({ params: [{ key: 'a', min: 1, max: 1 }] })],
  ])('rejects %s', (_, text) => {
    expect(() => parseEffectFile(text)).toThrow();
  });

  it('keeps imported effects and protects built-ins', () => {
    importEffectFile(EFFECT_TEMPLATE);
    expect(effectRegistry.get('my.duotone')?.name).toBe('Duotone');
    expect(localStorage.getItem('revideeo:effects')).toContain('my.duotone');
    expect(() => importEffectFile(file({ id: 'blur' }))).toThrow(/built-in/);
    removeImportedEffect('my.duotone');
    expect(effectRegistry.get('my.duotone')).toBeUndefined();
  });

  it('skips disabled effects', () => {
    expect(activeEffects([{ effectId: 'blur', params: {} }, { effectId: 'sepia', params: {}, enabled: false }]).map((item) => item.effectId)).toEqual(['blur']);
  });
});
