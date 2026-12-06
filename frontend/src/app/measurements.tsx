import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Chip, COLORS, Field, Heading, Page } from '../components/ui';
import { getMe, type Measurements, saveMeasurements } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { useScreenRequests } from '../lib/use-screen-requests';
import {
  formatMeasurementValues, MEASUREMENT_FIELDS, mergeMeasurementValues,
  type MeasurementUnit, type MeasurementValues,
} from '../lib/measurements';

export default function MeasurementsScreen() {
  const { session, loading } = useAuth();
  if (loading) return <Page><ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /></Page>;
  if (!session) return (
    <Page>
      <Heading title="Your measurements" sub="Sign in to view or change your measurements." />
      <Button label="Log in" onPress={() => router.push('/auth')} />
    </Page>
  );

  // Remount immediately on account changes, before displaying or editing data.
  return <MeasurementsForm key={session.user.id} userId={session.user.id} />;
}

function MeasurementsForm({ userId }: { userId: string }) {
  const requests = useScreenRequests();
  const [unit, setUnit] = useState<MeasurementUnit>('in');
  const [values, setValues] = useState<MeasurementValues>({});
  const [stored, setStored] = useState<Measurements>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const active = useRef(false);
  const loadRequest = useRef(0);
  const saveRequest = useRef(0);
  const savingNow = useRef(false);

  const load = useCallback(async () => {
    const request = ++loadRequest.current;
    setStatus('loading');
    setError('');
    try {
      const me = await getMe(userId);
      if (!active.current || request !== loadRequest.current) return;
      if (!me.profile) throw new Error('Your account profile is unavailable. Please retry loading your measurements.');
      const measurements = me.profile.measurements ?? {};
      setStored(measurements);
      setUnit('in');
      setValues(formatMeasurementValues(measurements, 'in'));
      setStatus('ready');
    } catch (e) {
      if (!active.current || request !== loadRequest.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, [userId]);

  useLayoutEffect(() => {
    active.current = true;
    void load();
    return () => {
      active.current = false;
      loadRequest.current += 1;
      saveRequest.current += 1;
    };
  }, [load]);

  function switchUnit(next: MeasurementUnit) {
    if (next === unit || status !== 'ready' || savingNow.current) return;
    try {
      const current = mergeMeasurementValues(stored, values, unit);
      setStored(current);
      setValues(formatMeasurementValues(current, next));
      setUnit(next);
    } catch (e) {
      // Keep both the unit and text untouched so the invalid field can be fixed.
      Alert.alert('Check your numbers', e instanceof Error ? e.message : String(e));
    }
  }

  async function save() {
    if (status !== 'ready' || savingNow.current || !active.current || !requests.isFocused()) return;
    let measurements: Measurements;
    try {
      measurements = mergeMeasurementValues(stored, values, unit);
    } catch (e) {
      Alert.alert('Check your numbers', e instanceof Error ? e.message : String(e));
      return;
    }
    savingNow.current = true;
    setSaving(true);
    const request = ++saveRequest.current;
    const saveVisit = requests.begin('save');
    try {
      await saveMeasurements(measurements, userId);
      if (!active.current || request !== saveRequest.current) return;
      setStored(measurements);
      if (saveVisit.isFocused()) router.back();
    } catch (e) {
      if (!active.current || request !== saveRequest.current) return;
      if (saveVisit.isFocused()) Alert.alert('Could not save', e instanceof Error ? e.message : String(e));
    } finally {
      if (active.current && request === saveRequest.current) {
        savingNow.current = false;
        setSaving(false);
      }
    }
  }

  if (status === 'loading') return (
    <Page>
      <ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} />
      <Text style={{ color: COLORS.muted, textAlign: 'center', marginTop: 12 }}>Loading your measurements…</Text>
    </Page>
  );
  if (status === 'error') return (
    <Page>
      <Heading title="Could not load measurements" sub="Your saved measurements could not be loaded. Try again before making changes." />
      <Text accessibilityRole="alert" style={{ color: COLORS.danger, lineHeight: 20 }}>{error}</Text>
      <Button label="Retry" onPress={() => void load()} />
      <Button label="Back" secondary onPress={() => router.back()} />
    </Page>
  );
  return (
    <Page>
      <Heading title="Your measurements" sub="Used only to pick sizes. Fill in what you know; you can skip any." />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 24 }}>
        <Chip label="inches" active={unit === 'in'} onPress={() => switchUnit('in')} />
        <Chip label="centimeters" active={unit === 'cm'} onPress={() => switchUnit('cm')} />
      </View>
      {MEASUREMENT_FIELDS.map(area => (
        <Field
          key={area.key}
          label={`${area.label} (${unit})`}
          value={values[area.key] ?? ''}
          onChangeText={value => {
            if (!savingNow.current) setValues(current => ({ ...current, [area.key]: value }));
          }}
          keyboardType="decimal-pad"
          placeholder={area.hint}
        />
      ))}
      <Button label="Save" onPress={() => void save()} loading={saving} />
      <Text style={{ color: COLORS.faint, fontSize: 12, textAlign: 'center', marginTop: 16 }}>Private to your account.</Text>
    </Page>
  );
}
