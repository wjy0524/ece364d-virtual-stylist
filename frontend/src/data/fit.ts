import type { Category, FitIssueKind, OverallFit } from '../lib/api';

export const OVERALL_FIT: { value: OverallFit; label: string }[] = [
  { value: 'too_small', label: 'Too small' },
  { value: 'slightly_tight', label: 'A bit tight' },
  { value: 'fits_well', label: 'Fits well' },
  { value: 'slightly_loose', label: 'A bit loose' },
  { value: 'too_large', label: 'Too big' },
];

export function fitLabel(v: OverallFit) {
  if (v === 'fits_as_desired') return 'Fits well';
  return OVERALL_FIT.find(o => o.value === v)?.label || v;
}

// Areas that make sense for each kind of garment; names match the backend's labels.
export const FIT_AREAS: Record<Category, string[]> = {
  top: ['shoulders', 'chest', 'waist', 'sleeves', 'length'],
  layer: ['shoulders', 'chest', 'waist', 'sleeves', 'length'],
  dress: ['shoulders', 'chest', 'waist', 'hips', 'length'],
  bottom: ['waist', 'hips', 'thighs', 'rise', 'inseam'],
  shoes: ['width', 'toe_box', 'heel', 'length'],
  accessory: ['strap', 'width', 'length'],
};

// Lengths can be short or long; everything else tight or loose.
const LENGTHS = new Set(['sleeves', 'length', 'inseam', 'rise', 'strap']);
export const issuesFor = (area: string): FitIssueKind[] => (LENGTHS.has(area) ? ['short', 'long'] : ['tight', 'loose']);

export const areaLabel = (area: string) => {
  const t = area.replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};
