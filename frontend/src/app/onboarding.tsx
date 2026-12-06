import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Button, Chip, COLORS, Field, goToTab, Heading, Page } from '../components/ui';
import { getMe, savePreferences, type StylePreferences } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { useScreenRequests } from '../lib/use-screen-requests';
import {
  addPreferenceValue,
  preferenceChoices,
  readStylePreferences,
  sizeStorageKey,
  togglePreferenceValue,
} from '../lib/preferences';

const AESTHETICS = ['casual', 'streetwear', 'formal', 'minimalist', 'athletic'];
const FITS = ['fitted', 'slim', 'regular', 'relaxed', 'oversized'];
const OCCASIONS = ['everyday', 'work', 'formal', 'weekend', 'going out'];
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Please try again.';
}

function Choices({ title, hint, options, selected, onToggle }: {
  title: string;
  hint?: string;
  options: readonly string[];
  selected: readonly string[];
  onToggle: (value: string) => void;
}) {
  return <View style={s.section}>
    <Text style={s.label}>{title}</Text>
    {hint ? <Text style={s.hint}>{hint}</Text> : null}
    <View style={s.choices}>
      {preferenceChoices(options, selected).map(value => <Chip
        key={value}
        label={value.replace(/[_-]/g, ' ')}
        active={selected.includes(value)}
        onPress={() => onToggle(value)}
      />)}
    </View>
  </View>;
}

export default function Onboarding() {
  const { session, loading } = useAuth();
  if (loading) return <Page><ActivityIndicator color={COLORS.ink} /></Page>;
  if (!session) return <Page>
    <Heading title="Your style" sub="Sign in to save preferences to your own account." />
    <Button label="Create Account / Log In" onPress={() => router.replace('/auth')} />
  </Page>;
  // Reset immediately when accounts change, before the next async load finishes.
  return <PreferencesForm key={session.user.id} userId={session.user.id} />;
}

function PreferencesForm({ userId }: { userId: string }) {
  const requests = useScreenRequests();
  const [preferences, setPreferences] = useState<StylePreferences | null>(null);
  const [size, setSize] = useState('');
  const [dislikedItem, setDislikedItem] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const operation = useRef(0);
  const submitting = useRef(false);

  const load = useCallback(async () => {
    if (!mounted.current) return;
    const request = ++operation.current;
    setLoading(true);
    setLoadError('');
    setSaveError('');
    setPreferences(null);
    try {
      const [me, savedSize] = await Promise.all([
        getMe(userId),
        AsyncStorage.getItem(sizeStorageKey(userId)),
      ]);
      if (!mounted.current || request !== operation.current) return;
      setPreferences(readStylePreferences(me.style_preferences));
      setSize(savedSize ?? '');
    } catch (error) {
      if (mounted.current && request === operation.current) setLoadError(message(error));
    } finally {
      if (mounted.current && request === operation.current) setLoading(false);
    }
  }, [userId]);

  useLayoutEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
      operation.current += 1;
    };
  }, [load]);

  function toggle(field: keyof StylePreferences, value: string) {
    if (submitting.current) return;
    setPreferences(previous => previous && {
      ...previous,
      [field]: togglePreferenceValue(previous[field], value),
    });
  }

  function addDislikedItem() {
    if (submitting.current || !dislikedItem.trim()) return;
    setPreferences(previous => previous && {
      ...previous,
      disliked_items: addPreferenceValue(previous.disliked_items, dislikedItem),
    });
    setDislikedItem('');
  }

  async function finish() {
    if (!preferences || loading || loadError || submitting.current || !mounted.current) return;
    submitting.current = true;
    setBusy(true);
    setSaveError('');
    const request = ++operation.current;
    const saveVisit = requests.begin('save');
    const current = () => mounted.current && operation.current === request;
    const updated = {
      ...preferences,
      // Include text still in the field, even if the user didn't press Add first.
      disliked_items: addPreferenceValue(preferences.disliked_items, dislikedItem),
    };
    try {
      // The API checks this account ID before sending the update.
      await savePreferences(updated, userId);
      if (!current()) return;
      setPreferences(updated);
      setDislikedItem('');
      try {
        if (size) await AsyncStorage.setItem(sizeStorageKey(userId), size);
        else await AsyncStorage.removeItem(sizeStorageKey(userId));
      } catch {
        if (current()) setSaveError('Your style preferences were saved, but your size could not be saved on this device. Please retry.');
        return;
      }
      if (current() && saveVisit.isFocused()) goToTab('/closet');
    } catch (error) {
      if (current()) setSaveError(message(error));
    } finally {
      if (current()) {
        submitting.current = false;
        setBusy(false);
      }
    }
  }

  return <Page>
    <Heading title="Your style" sub="Choose any preferences that fit you. Your existing choices are kept unless you change them." />
    {loading ? <View style={s.loading}>
      <ActivityIndicator color={COLORS.ink} />
      <Text style={s.hint}>Loading your saved preferences...</Text>
    </View> : loadError || !preferences ? <View>
      <Text style={s.error}>{loadError || 'Your saved preferences could not be loaded.'}</Text>
      <Button label="Retry loading preferences" onPress={() => { void load(); }} />
    </View> : <>
      <View pointerEvents={busy ? 'none' : 'auto'} style={busy ? s.disabled : undefined}>
        <Choices title="Preferred styles" hint="Select as many as you like." options={AESTHETICS} selected={preferences.aesthetics} onToggle={value => toggle('aesthetics', value)} />
        <Choices title="Preferred fits" options={FITS} selected={preferences.preferred_fits} onToggle={value => toggle('preferred_fits', value)} />
        <Choices title="Occasions" options={OCCASIONS} selected={preferences.occasions} onToggle={value => toggle('occasions', value)} />
        <Choices title="Items you avoid" hint="Tap an existing choice to remove it." options={[]} selected={preferences.disliked_items} onToggle={value => toggle('disliked_items', value)} />
        <Field label="Add an item you avoid (optional)" value={dislikedItem} onChangeText={value => { if (!submitting.current) setDislikedItem(value); }} placeholder="For example, skinny jeans" />
        <Button label="Add to items I avoid" secondary disabled={!dislikedItem.trim() || busy} onPress={addDislikedItem} />
        <View style={s.sizeSection}>
          <Choices title="Clothing size (optional)" hint="Saved on this device for your account. Retailer size suggestions also use your measurements and fit feedback." options={SIZES} selected={size ? [size] : []} onToggle={value => { if (!submitting.current) setSize(previous => previous === value ? '' : value); }} />
        </View>
      </View>
      {saveError ? <Text style={s.error}>{saveError}</Text> : null}
      <Button label="Save and Continue" loading={busy} onPress={() => { void finish(); }} />
    </>}
  </Page>;
}

const s = StyleSheet.create({
  section: { marginBottom: 24 },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.muted, letterSpacing: 0.3, marginBottom: 10 },
  hint: { fontSize: 13, color: COLORS.muted, lineHeight: 19, marginBottom: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sizeSection: { marginTop: 28 },
  loading: { alignItems: 'center', gap: 16, paddingVertical: 20 },
  error: { color: COLORS.danger, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  disabled: { opacity: 0.6 },
});
