import type { StylePreferences } from './api';

const PREFERENCE_FIELDS = ['aesthetics', 'preferred_fits', 'occasions', 'disliked_items'] as const;

/** Refuse incomplete responses so a failed load cannot erase saved preferences. */
export function readStylePreferences(value: unknown): StylePreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Your saved preferences could not be read. Please retry before saving.');
  }
  const source = value as Record<string, unknown>;
  const result = {} as StylePreferences;
  for (const field of PREFERENCE_FIELDS) {
    const values = source[field];
    if (!Array.isArray(values) || !values.every(entry => typeof entry === 'string')) {
      throw new Error('Your saved preferences are incomplete. Please retry before saving.');
    }
    result[field] = [...values];
  }
  return result;
}

const normalized = (value: string) => value.trim().toLowerCase();

/** Keep stored spellings and custom values visible alongside the suggested choices. */
export function preferenceChoices(defaults: readonly string[], saved: readonly string[]): string[] {
  const choices = defaults.map(value => saved.find(entry => normalized(entry) === normalized(value)) ?? value);
  const seen = new Set(choices.map(normalized));
  for (const value of saved) {
    if (!seen.has(normalized(value))) {
      choices.push(value);
      seen.add(normalized(value));
    }
  }
  return choices;
}

export function togglePreferenceValue(values: readonly string[], value: string): string[] {
  const key = normalized(value);
  if (!key) return [...values];
  return values.some(entry => normalized(entry) === key)
    ? values.filter(entry => normalized(entry) !== key)
    : [...values, value];
}

export function addPreferenceValue(values: readonly string[], value: string): string[] {
  const trimmed = value.trim();
  return !trimmed || values.some(entry => normalized(entry) === normalized(trimmed))
    ? [...values]
    : [...values, trimmed];
}

export function sizeStorageKey(userId: string): string {
  if (!userId) throw new Error('A signed-in account is required to save clothing size.');
  return `virtual-stylist:account:${encodeURIComponent(userId)}:clothing-size`;
}
