import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, Chip, COLORS, Field, Heading, Label, Page, s } from '../components/ui';
import {
  Category, deleteProduct, formatPrice, getProduct, getSizeRecommendation, Product,
  reimportProduct, SizeRecommendation, updateProduct,
} from '../lib/api';
import { categoryEmoji } from '../data/sample';
import { useAuth } from '../lib/auth-context';

const CATEGORIES: Category[] = ['top', 'bottom', 'layer', 'dress', 'shoes', 'accessory'];
const CONFIDENCE: Record<SizeRecommendation['confidence'], string> = {
  high: 'Strong match', medium: 'Good match', low: 'Best guess', none: '',
};
type ProductForm = { name: string; brand: string; price: string; sizes: string; category: Category | null };
type RecommendationState =
  | { status: 'idle' | 'loading' }
  | { status: 'success'; value: SizeRecommendation }
  | { status: 'error'; message: string };

function productForm(product: Product): ProductForm {
  return {
    name: product.name || '', brand: product.brand || '',
    price: product.price != null ? String(product.price) : '',
    sizes: (product.available_sizes || []).join(', '), category: product.category || null,
  };
}

export default function ProductScreen() {
  const { session, loading } = useAuth();
  const { id: routeId } = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(routeId) ? routeId[0] : routeId;
  if (loading) return <Page><ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /></Page>;
  if (!session) return (
    <Page>
      <Heading title="Your shopping link" sub="Sign in to view this product and your size recommendation." />
      <Button label="Log in" onPress={() => router.push('/auth')} />
    </Page>
  );
  if (!id) return <Page><Heading title="Link not found" sub="No product was selected." /><Button label="Back" onPress={() => router.back()} /></Page>;
  return <ProductContent key={`${session.user.id}:${id}`} id={id} userId={session.user.id} />;
}

function ProductContent({ id, userId }: { id: string; userId: string }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [recommendation, setRecommendation] = useState<RecommendationState>({ status: 'idle' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<ProductForm>({ name: '', brand: '', price: '', sizes: '', category: null });
  const focused = useRef(false);
  const productRequest = useRef(0);
  const recommendationRequest = useRef(0);
  const actionRequest = useRef(0);
  const busyNow = useRef(false);

  // Invalidate before passive focus cleanup when an account or product unmounts.
  useLayoutEffect(() => () => {
    focused.current = false;
    productRequest.current += 1;
    recommendationRequest.current += 1;
    actionRequest.current += 1;
  }, []);

  const loadRec = useCallback(async (pid: string) => {
    if (!focused.current) return;
    const request = ++recommendationRequest.current;
    setRecommendation({ status: 'loading' });
    try {
      const result = await getSizeRecommendation(pid, userId);
      if (!focused.current || request !== recommendationRequest.current) return;
      setRecommendation({ status: 'success', value: result });
    } catch (e) {
      if (!focused.current || request !== recommendationRequest.current) return;
      setRecommendation({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, [userId]);

  const load = useCallback(async () => {
    if (!focused.current) return;
    const request = ++productRequest.current;
    recommendationRequest.current += 1;
    setLoading(true);
    setError('');
    setProduct(null);
    setRecommendation({ status: 'idle' });
    try {
      const p = await getProduct(id, userId);
      if (!focused.current || request !== productRequest.current) return;
      setProduct(p);
      setEditing(p.import_status === 'failed');
      setForm(productForm(p));
      void loadRec(p.id);
    } catch (e) {
      if (!focused.current || request !== productRequest.current) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (focused.current && request === productRequest.current) setLoading(false);
    }
  }, [id, userId, loadRec]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    busyNow.current = false;
    setBusy(false);
    // Refetch after returning from the measurements screen as well.
    void load();
    return () => {
      focused.current = false;
      productRequest.current += 1;
      recommendationRequest.current += 1;
      actionRequest.current += 1;
      busyNow.current = false;
    };
  }, [load]));

  function changeForm<K extends keyof ProductForm>(key: K, value: ProductForm[K]) {
    if (!busyNow.current) setForm(current => ({ ...current, [key]: value }));
  }

  function beginAction() {
    if (!focused.current || busyNow.current) return null;
    busyNow.current = true;
    setBusy(true);
    return ++actionRequest.current;
  }

  function currentAction(request: number) {
    return focused.current && request === actionRequest.current;
  }

  function finishAction(request: number) {
    if (currentAction(request)) {
      busyNow.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (!product) return;
    const request = beginAction();
    if (request === null) return;
    try {
      const price = form.price.trim() ? Number(form.price.replace(/[^0-9.]/g, '')) : undefined;
      const updated = await updateProduct(product.id, {
        name: form.name.trim() || undefined,
        brand: form.brand.trim() || undefined,
        category: form.category || undefined,
        price: Number.isFinite(price) ? price : undefined,
        available_sizes: form.sizes.split(',').map(x => x.trim()).filter(Boolean),
      }, userId);
      if (!currentAction(request)) return;
      setProduct(updated);
      setForm(productForm(updated));
      setEditing(false);
      void loadRec(updated.id);
    } catch (e) {
      if (currentAction(request)) Alert.alert('Could not save', e instanceof Error ? e.message : String(e));
    } finally { finishAction(request); }
  }

  async function retry() {
    if (!product) return;
    const request = beginAction();
    if (request === null) return;
    try {
      const p = await reimportProduct(product.id, userId);
      if (!currentAction(request)) return;
      setProduct(p);
      if (p.import_error) {
        // Keep any manual draft when the store still cannot be imported.
        Alert.alert('Still no details', p.import_error);
      } else {
        setForm(productForm(p));
        setEditing(p.import_status === 'failed');
      }
      void loadRec(p.id);
    } catch (e) {
      if (currentAction(request)) Alert.alert('Import failed', e instanceof Error ? e.message : String(e));
    } finally { finishAction(request); }
  }

  function remove() {
    if (!product || busyNow.current || !focused.current) return;
    const confirmation = actionRequest.current;
    Alert.alert('Remove this link?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        if (!focused.current || confirmation !== actionRequest.current) return;
        const request = beginAction();
        if (request === null) return;
        try {
          await deleteProduct(product.id, userId);
          if (currentAction(request)) router.back();
        } catch (e) {
          if (currentAction(request)) Alert.alert('Could not remove', e instanceof Error ? e.message : String(e));
        } finally { finishAction(request); }
      } },
    ]);
  }

  if (loading && !product) return <Page><ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /></Page>;
  if (!product) return (
    <Page>
      <Heading title="Could not load this link" sub={error} />
      <Button label="Retry" onPress={() => void load()} />
      <Button label="Back" secondary onPress={() => router.back()} />
    </Page>
  );

  const price = formatPrice(product);
  const rec = recommendation.status === 'success' ? recommendation.value : null;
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
        {recommendation.status === 'error' ? (
          <>
            <Text accessibilityRole="alert" style={{ color: COLORS.danger, marginTop: 8, lineHeight: 20 }}>Could not load your size recommendation. {recommendation.message}</Text>
            <Button label="Retry size recommendation" secondary disabled={busy} onPress={() => void loadRec(product.id)} />
          </>
        ) : recommendation.status === 'loading' || recommendation.status === 'idle' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <ActivityIndicator color={COLORS.ink} />
            <Text style={{ color: COLORS.muted, lineHeight: 20 }}>Working it out…</Text>
          </View>
        ) : rec?.recommended_size ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 8 }}>
              <Text style={{ fontSize: 34, fontWeight: '600', color: COLORS.ink, letterSpacing: -0.5 }}>{rec.recommended_size}</Text>
              <Text style={{ fontSize: 13, color: COLORS.brand, fontWeight: '600' }}>{CONFIDENCE[rec.confidence]}</Text>
            </View>
            <Text style={{ color: COLORS.muted, marginTop: 6, lineHeight: 20 }}>{rec.reason}</Text>
          </>
        ) : (
          <Text style={{ color: COLORS.muted, marginTop: 8, lineHeight: 20 }}>{rec?.reason || 'No size recommendation is available for this product yet.'}</Text>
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
          <Pressable disabled={busy} onPress={() => router.push('/measurements')} style={{ marginTop: 14 }}>
            <Text style={{ color: COLORS.ink, textDecorationLine: 'underline', fontSize: 13 }}>Add your measurements for a better match</Text>
          </Pressable>
        ) : null}
      </View>

      <Button label="Open in store" disabled={busy} onPress={() => void Linking.openURL(product.url)} />

      {/* Details: shown automatically when the import failed */}
      {editing ? (
        <View style={{ marginTop: 28 }}>
          {product.import_status === 'failed' ? (
            <Text style={{ color: COLORS.muted, marginBottom: 16, lineHeight: 20 }}>
              This store didn't share its product details. Fill in what you know, or try the import again.
            </Text>
          ) : null}
          <Field label="Name" value={form.name} onChangeText={v => changeForm('name', v)} />
          <Field label="Brand" value={form.brand} onChangeText={v => changeForm('brand', v)} />
          <Text style={s.fieldLabel}>Category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
            {CATEGORIES.map(c => <Chip key={c} label={c} active={form.category === c} onPress={() => changeForm('category', c)} />)}
          </View>
          <Field label="Sizes offered (comma separated)" value={form.sizes} onChangeText={v => changeForm('sizes', v)} placeholder="S, M, L, XL" />
          <Field label="Price" value={form.price} onChangeText={v => changeForm('price', v)} keyboardType="decimal-pad" placeholder="49.00" />
          <Button label="Save details" onPress={() => void save()} loading={busy} />
          {product.import_status === 'failed' ? <Button label="Try import again" secondary onPress={() => void retry()} disabled={busy} /> : null}
        </View>
      ) : (
        <Button label="Edit details" secondary disabled={busy} onPress={() => setEditing(true)} />
      )}

      <Pressable disabled={busy} onPress={remove} style={{ marginTop: 28, alignItems: 'center' }}>
        <Text style={{ color: COLORS.danger, fontSize: 14 }}>Remove link</Text>
      </Pressable>
    </Page>
  );
}
