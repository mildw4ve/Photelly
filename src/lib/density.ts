import { translateCurrent } from './i18n';

export const MIN_DENSITY = 140;
export const MAX_DENSITY = 400;
export const DEFAULT_DENSITY = 206;

export const DENSITY_PRESETS = [
  { key: 'compact', label: 'Compact', value: 154 },
  { key: 'comfortable', label: 'Comfortable', value: 206 },
  { key: 'large', label: 'Large', value: 330 },
] as const;

export type DensityPresetKey = (typeof DENSITY_PRESETS)[number]['key'];

export function clampDensity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DENSITY;
  return Math.min(MAX_DENSITY, Math.max(MIN_DENSITY, Math.round(value)));
}

export function densityPresetKey(value: number): DensityPresetKey {
  if (value <= 180) return 'compact';
  if (value >= 238) return 'large';
  return 'comfortable';
}

export function densityLabel(value: number): string {
  const key = densityPresetKey(value);
  const preset = DENSITY_PRESETS.find((entry) => entry.key === key) ?? DENSITY_PRESETS[1];
  return translateCurrent(preset.label);
}
