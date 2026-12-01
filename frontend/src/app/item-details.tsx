import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, COLORS, goToTab, Heading, Label, Page, s } from '../components/ui';
import { ClosetItem, deleteItem, FitFeedback, getFitFeedback, getItem } from '../lib/api';
import { categoryEmoji } from '../data/sample';
import { areaLabel, fitLabel } from '../data/fit';
import { useAuth } from '../lib/auth-context';

export default function ItemDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [item, setItem] = useState<ClosetItem | null>(null);
  const [fits, setFits] = useState<FitFeedback[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Reload whenever the screen comes back into view (after editing or adding fit feedback).
  useFocusEffect(useCallback(() => {
    if (!id || !session) { setLoading(false); return; }
    let alive = true;
    setLoading(true);
    Promise.all([getItem(id), getFitFeedback(id).catch(() => [] as FitFeedback[])])
      .then(([i, f]) => { if (alive) { setItem(i); setFits(f); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id, session?.access_token]));

  function remove() {
    if (!item) return;
    Alert.alert('Delete this item?', 'Its photo and fit history are deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try { await deleteItem(item.id); router.back(); }
        catch (e) { Alert.alert('Could not delete', e instanceof Error ? e.message : String(e)); }
      } },
    ]);
  }

  if (!session) return <Page><Heading title="Sign in to view items" /><Button label="Log In" onPress={() => router.replace('/auth')} /></Page>;
  if (loading && !item) return <Page><ActivityIndicator /></Page>;
  if (!item) return <Page><Heading title="Item not found" sub={error || 'No saved item matches this link.'} /><Button label="Back to closet" onPress={() => router.back()} /></Page>;

  const url = item.signed_image_url || item.image_signed_url || item.image_url;
  const details = [
    ['Category', item.category], ['Color', item.color], ['Brand', item.brand],
    ['Size', item.size_label || item.tag_size || item.size],
  ] as const;
  const latest = fits[0];

  return (
    <Page>
      <View style={{ aspectRatio: 3 / 4, backgroundColor: COLORS.surface, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
        {url
          ? <Image source={{ uri: url }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" />
          : <Text style={{ fontSize: 90 }}>{categoryEmoji[item.category] || '👚'}</Text>}
      </View>
      <Label>{item.category}</Label>
      <Text style={[s.title, { marginTop: 6, marginBottom: 10, textTransform: 'capitalize' }]}>{item.subcategory || item.category}</Text>
      {details.map(([label, v]) => (
        <View key={label} style={{ paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: COLORS.border, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: COLORS.muted }}>{label}</Text>
          <Text style={{ color: v ? COLORS.ink : COLORS.faint, textTransform: 'capitalize' }}>{v || '—'}</Text>
        </View>
      ))}

      {/* Fit */}
      <View style={{ marginTop: 24, padding: 18, backgroundColor: COLORS.surface, borderRadius: 10 }}>
        <Label>Fit</Label>
        {latest ? (
          <>
            <Text style={{ fontSize: 20, fontWeight: '600', color: COLORS.ink, marginTop: 8 }}>{fitLabel(latest.overall_fit)}</Text>
            {latest.issues?.length ? (
              <Text style={{ color: COLORS.muted, marginTop: 4 }}>
                {latest.issues.map(i => `${i.issue} at ${areaLabel(i.area).toLowerCase()}`).join(' · ')}
              </Text>
            ) : null}
            {latest.notes ? <Text style={{ color: COLORS.muted, marginTop: 4 }}>“{latest.notes}”</Text> : null}
            {fits.length > 1 ? <Text style={{ color: COLORS.faint, fontSize: 12, marginTop: 6 }}>{fits.length} fit notes saved</Text> : null}
          </>
        ) : (
          <Text style={{ color: COLORS.muted, marginTop: 8, lineHeight: 20 }}>
            Tell us how this fits and we'll use it to pick your size when you shop.
          </Text>
        )}
        <Pressable onPress={() => router.push({ pathname: '/fit-feedback', params: { id: item.id, category: item.category } })} style={{ marginTop: 12 }}>
          <Text style={{ color: COLORS.ink, textDecorationLine: 'underline', fontSize: 14 }}>{latest ? 'Update fit' : 'How does it fit?'}</Text>
        </Pressable>
      </View>

      <Button label="Style this piece" onPress={() => goToTab('/recommendations')} />
      <Button label="Edit details" secondary onPress={() => router.push({ pathname: '/edit-item', params: { id: item.id } })} />
      <Pressable onPress={remove} style={{ marginTop: 28, alignItems: 'center' }}>
        <Text style={{ color: COLORS.danger, fontSize: 14 }}>Delete item</Text>
      </Pressable>
    </Page>
  );
}
