import type { Measurements } from './api';

export type MeasurementUnit = 'in' | 'cm';
export type MeasurementArea = keyof Measurements;
export type MeasurementValues = Partial<Record<MeasurementArea, string>>;

export const MEASUREMENT_FIELDS: { key: MeasurementArea; label: string; hint: string }[] = [
  { key: 'chest', label: 'Chest', hint: 'Around the fullest part' },
  { key: 'waist', label: 'Waist', hint: 'Where your pants sit' },
  { key: 'hips', label: 'Hips', hint: 'Around the fullest part' },
  { key: 'inseam', label: 'Inseam', hint: 'Crotch to ankle' },
  { key: 'shoulders', label: 'Shoulders', hint: 'Shoulder point to shoulder point' },
  { key: 'height', label: 'Height', hint: '' },
];

const CM_PER_INCH = 2.54;

export class MeasurementInputError extends Error {
  readonly area: MeasurementArea;

  constructor(area: MeasurementArea, message: string) {
    super(message);
    this.name = 'MeasurementInputError';
    this.area = area;
  }
}

/** Display rounded values without changing the canonical centimeter values. */
export function formatMeasurementValues(measurements: Measurements, unit: MeasurementUnit): MeasurementValues {
  const values: MeasurementValues = {};
  for (const { key } of MEASUREMENT_FIELDS) {
    const value = measurements[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      values[key] = String(Math.round((unit === 'in' ? value / CM_PER_INCH : value) * 100) / 100);
    }
  }
  return values;
}

/** Merge only edited fields, retaining hidden measurements and original precision. */
export function mergeMeasurementValues(base: Measurements, values: MeasurementValues, unit: MeasurementUnit): Measurements {
  const result = { ...base };
  const original = formatMeasurementValues(base, unit);

  for (const { key, label } of MEASUREMENT_FIELDS) {
    const raw = (values[key] ?? '').trim();
    if (raw === (original[key] ?? '')) continue;
    if (!raw) {
      delete result[key];
      continue;
    }
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) {
      throw new MeasurementInputError(key, `${label} should be a positive number.`);
    }
    const number = Number(raw);
    const centimeters = unit === 'in' ? number * CM_PER_INCH : number;
    if (!Number.isFinite(centimeters) || centimeters <= 0 || centimeters >= 300) {
      throw new MeasurementInputError(key, `${label} must be greater than zero and less than 300 cm.`);
    }
    result[key] = centimeters;
  }
  return result;
}
