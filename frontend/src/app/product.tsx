import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, Chip, COLORS, Field, Heading, Label, Page, s } from '../components/ui';
import {
  Category, deleteProduct, formatPrice, getProduct, getSizeRecommendation, Product,
  reimportProduct, SizeRecommendation, updateProduct,
} from '../lib/api';
import { categoryEmoji } from '../data/sample';

const CATEGORIES: Category[] = ['top', 'bottom', 'layer', 'dress', 'shoes', 'accessory'];
const CONFIDENCE: Record<SizeRecommendation['confidence'], string> = {
  high: 'Strong match', medium: 'Good match', low: 'Best guess', none: '',
};

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [rec, setRec] = useState<SizeRecommendation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', brand: '', price: '', sizes: '', category: null as Category | null });

  const loadRec = useCallback(async (pid: string) => {
    try { setRec(await getSizeRecommendation(pid)); } catch { setRec(null); }
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const p = await getProduct(id);
      setProduct(p);
      setEditing(p.import_status === 'failed');
      setForm({
        name: p.name || '', brand: p.brand || '', price: p.price != null ? String(p.price) : '',
        sizes: (p.available_sizes || []).join(', '), category: p.category || null,
      });
      void loadRec(p.id);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [id, loadRec]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function save() {
    if (!product) return;
    setBusy(true);
    try {
      const price = form.price.trim() ? Number(form.price.replace(/[^0-9.]/g, '')) : undefined;
      const updated = await updateProduct(product.id, {
        name: form.name.trim() || undefined,
        brand: form.brand.trim() || undefined,
        category: form.category || undefined,
        price: Number.isFinite(price) ? price : undefined,
        available_sizes: form.sizes.split(',').map(x => x.trim()).filter(Boolean),
      });
      setProduct(updated); setEditing(false);
      void loadRec(updated.id);
    } catch (e) { Alert.alert('Could not save', e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function retry() {
    if (!product) return;
    setBusy(true);
    try {
      const p = await reimportProduct(product.id);
      if (p.import_error) Alert.alert('Still no details', p.import_error);
      else await load();
    } catch (e) { Alert.alert('Import failed', e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  function remove() {
    if (!product) return;
    Alert.alert('Remove this link?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        try { await deleteProduct(product.id); router.back(); }
        catch (e) { Alert.alert('Could not remove', e instanceof Error ? e.message : String(e)); }
      } },
    ]);
  }

  if (loading && !product) return <Page><ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /></Page>;
  if (!product) return <Page><Heading title="Link not found" sub={error} /><Button label="Back" onPress={() => router.back()} /></Page>;

  const price = formatPrice(product);
  return (
    <Page>
      <View style={{ aspectRatio: 3 / 4, backgroundColor: COLORS.surface, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
        {product.image_url
          ? <Image source={{ uri: product.image_url }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" />
          : <Text style={{ fontSize: 80 }}>{(product.category && categoryEmoji[product.category]) || '🛍️'}</Text>}
      </View>
      <Label>{product.brand || product.retailer || 'Product'}</Label>
      <Text style={[s.title, { marginTop: 6, fontSize: 24 }]}>{product.name || 'Untitled product'}</Text>
      {price ? <Text style={{ fontSize: 17, color: COLORS.ink, marginTop: 8 }}>{price}</Text> : null}

      {/* Size recommendation */}
      <View style={{ marginTop: 24, padding: 18, backgroundColor: COLORS.surface, borderRadius: 10 }}>
        <Label>Your size</Label>
        {rec?.recommended_size ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 8 }}>
              <Text style={{ fontSize: 34, fontWeight: '600', color: COLORS.ink, letterSpacing: -0.5 }}>{rec.recommended_size}</Text>
              <Text style={{ fontSize: 13, color: COLORS.brand, fontWeight: '600' }}>{CONFIDENCE[rec.confidence]}</Text>
            </View>
            <Text style={{ color: COLORS.muted, marginTop: 6, lineHeight: 20 }}>{rec.reason}</Text>
          </>
        ) : (
          <Text style={{ color: COLORS.muted, marginTop: 8, lineHeight: 20 }}>{rec ? rec.reason : 'Working it out…'}</Text>
        )}
        {product.available_sizes?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={{ gap: 6 }}>
            {product.available_sizes.map(sz => (
              <View key={sz} style={[s.chip, { paddingHorizontal: 12, paddingVertical: 6 }, sz === rec?.recommended_size && s.chipActive]}>
                <Text style={[{ fontSize: 13, color: COLORS.ink }, sz === rec?.recommended_size && { color: COLORS.white }]}>{sz}</Text>
              </View>
            ))}
          </ScrollView>
        ) : null}
        {rec && rec.method !== 'size_chart' ? (
          <Pressable onPress={() => router.push('/measurements')} style={{ marginTop: 14 }}>
            <Text style={{ color: COLORS.ink, textDecorationLine: 'underline', fontSize: 13 }}>Add your measurements for a better match</Text>
          </Pressable>
        ) : null}
      </View>

      <Button label="Open in store" onPress={() => void Linking.openURL(product.url)} />

      {/* Details: shown automatically when the import failed */}
      {editing ? (
        <View style={{ marginTop: 28 }}>
          {product.import_status === 'failed' ? (
            <Text style={{ color: COLORS.muted, marginBottom: 16, lineHeight: 20 }}>
              This store didn't share its product details. Fill in what you know, or try the import again.
            </Text>
          ) : null}
          <Field label="Name" value={form.name} onChangeText={v => setForm({ ...form, name: v })} />
          <Field label="Brand" value={form.brand} onChangeText={v => setForm({ ...form, brand: v })} />
          <Text style={s.fieldLabel}>Category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
            {CATEGORIES.map(c => <Chip key={c} label={c} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
          </View>
          <Field label="Sizes offered (comma separated)" value={form.sizes} onChangeText={v => setForm({ ...form, sizes: v })} placeholder="S, M, L, XL" />
          <Field label="Price" value={form.price} onChangeText={v => setForm({ ...form, price: v })} keyboardType="decimal-pad" placeholder="49.00" />
          <Button label="Save details" onPress={() => void save()} loading={busy} />
          {product.import_status === 'failed' ? <Button label="Try import again" secondary onPress={() => void retry()} disabled={busy} /> : null}
        </View>
      ) : (
        <Button label="Edit details" secondary onPress={() => setEditing(true)} />
      )}

      <Pressable onPress={remove} style={{ marginTop: 28, alignItems: 'center' }}>
        <Text style={{ color: COLORS.danger, fontSize: 14 }}>Remove link</Text>
      </Pressable>
    </Page>
  );
}
