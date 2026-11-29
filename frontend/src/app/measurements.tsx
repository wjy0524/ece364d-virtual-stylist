import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Chip, COLORS, Field, Heading, Page } from '../components/ui';
import { getMe, Measurements, saveMeasurements } from '../lib/api';

type Area = keyof Measurements;
const AREAS: { key: Area; label: string; hint: string }[] = [
  { key: 'chest', label: 'Chest', hint: 'Around the fullest part' },
  { key: 'waist', label: 'Waist', hint: 'Where your pants sit' },
  { key: 'hips', label: 'Hips', hint: 'Around the fullest part' },
  { key: 'inseam', label: 'Inseam', hint: 'Crotch to ankle' },
  { key: 'shoulders', label: 'Shoulders', hint: 'Shoulder point to shoulder point' },
  { key: 'height', label: 'Height', hint: '' },
];
const CM = 2.54;

export default function MeasurementsScreen() {
  const [unit, setUnit] = useState<'in' | 'cm'>('in');
  const [values, setValues] = useState<Partial<Record<Area, string>>>({});
  const [stored, setStored] = useState<Measurements>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // The backend stores centimeters; the form shows whichever unit is picked.
  function show(m: Measurements, u: 'in' | 'cm') {
    const out: Partial<Record<Area, string>> = {};
    for (const { key } of AREAS) {
      const v = m[key];
      if (typeof v === 'number') out[key] = String(Math.round((u === 'in' ? v / CM : v) * 10) / 10);
    }
    setValues(out);
  }

  useEffect(() => {
    getMe()
      .then(me => { const m = me.profile?.measurements || {}; setStored(m); show(m, unit); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function toCm(): Measurements | null {
    const out: Measurements = {};
    for (const { key, label } of AREAS) {
      const raw = (values[key] || '').trim();
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) { Alert.alert('Check your numbers', `${label} should be a number.`); return null; }
      out[key] = Math.round((unit === 'in' ? n * CM : n) * 10) / 10;
    }
    return out;
  }

  function switchUnit(u: 'in' | 'cm') {
    if (u === unit) return;
    const current = toCm();
    setUnit(u);
    show(current || stored, u);
  }

  async function save() {
    const m = toCm();
    if (!m) return;
    setSaving(true);
    try { await saveMeasurements(m); setStored(m); router.back(); }
    catch (e) { Alert.alert('Could not save', e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  }

  if (loading) return <Page><ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /></Page>;
  return (
    <Page>
      <Heading title="Your measurements" sub="Used only to pick sizes. Fill in what you know; you can skip any." />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 24 }}>
        <Chip label="inches" active={unit === 'in'} onPress={() => switchUnit('in')} />
        <Chip label="centimeters" active={unit === 'cm'} onPress={() => switchUnit('cm')} />
      </View>
      {AREAS.map(a => (
        <View key={a.key}>
          <Field
            label={`${a.label} (${unit})`}
            value={values[a.key] || ''}
            onChangeText={v => setValues({ ...values, [a.key]: v })}
            keyboardType="decimal-pad"
            placeholder={a.hint}
          />
        </View>
      ))}
      <Button label="Save" onPress={() => void save()} loading={saving} />
      <Text style={{ color: COLORS.faint, fontSize: 12, textAlign: 'center', marginTop: 16 }}>Private to your account.</Text>
    </Page>
  );
}
