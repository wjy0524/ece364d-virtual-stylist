import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Chip, COLORS, Field, Heading, Page, s } from '../components/ui';
import { addManualProduct, Category } from '../lib/api';

const CATEGORIES: Category[] = ['top', 'bottom', 'layer', 'dress', 'shoes', 'accessory'];

// Opened from the Shop tab when a store didn't share its product details.
// Nothing is saved until the user fills this in.
export default function AddProduct() {
  const { url } = useLocalSearchParams<{ url: string }>();
  const [form, setForm] = useState({ name: '', brand: '', price: '', sizes: '', category: null as Category | null });
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!url) return;
    if (!form.name.trim()) { Alert.alert('Add a name', 'Give the product a name so you can find it later.'); return; }
    const price = form.price.trim() ? Number(form.price.replace(/[^0-9.]/g, '')) : undefined;
    setBusy(true);
    try {
      const saved = await addManualProduct(url, {
        name: form.name.trim(),
        brand: form.brand.trim() || undefined,
        category: form.category || undefined,
        price: Number.isFinite(price) ? price : undefined,
        available_sizes: form.sizes.split(',').map(x => x.trim()).filter(Boolean),
      });
      router.dismiss();
      router.push({ pathname: '/product', params: { id: saved.id } });
    } catch (e) { Alert.alert('Could not save', e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Page>
      <Heading title="Add the details" sub="This store didn't share them. Add a category and the sizes it comes in to get a size recommendation." />
      <Text style={{ color: COLORS.faint, fontSize: 12, marginBottom: 20 }} numberOfLines={1}>{url}</Text>
      <Field label="Name" value={form.name} onChangeText={v => setForm({ ...form, name: v })} placeholder="501 Original Jeans" />
      <Field label="Brand" value={form.brand} onChangeText={v => setForm({ ...form, brand: v })} />
      <Text style={s.fieldLabel}>Category</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {CATEGORIES.map(c => <Chip key={c} label={c} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
      </View>
      <Field label="Sizes offered (comma separated)" value={form.sizes} onChangeText={v => setForm({ ...form, sizes: v })} placeholder="S, M, L, XL" />
      <Field label="Price" value={form.price} onChangeText={v => setForm({ ...form, price: v })} keyboardType="decimal-pad" placeholder="49.00" />
      <Button label="Save" onPress={() => void save()} loading={busy} />
    </Page>
  );
}
