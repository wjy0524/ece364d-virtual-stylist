import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Chip, COLORS, Field, Page, s } from '../components/ui';
import { Category, getItem, updateItem } from '../lib/api';

const CATEGORIES: Category[] = ['top', 'bottom', 'layer', 'dress', 'shoes', 'accessory'];

export default function EditItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [form, setForm] = useState({ category: 'top' as Category, subcategory: '', color: '', brand: '', size: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    getItem(id)
      .then(i => setForm({
        category: i.category, subcategory: i.subcategory || '', color: i.color || '',
        brand: i.brand || '', size: i.size_label || i.tag_size || i.size || '',
      }))
      .catch(e => Alert.alert('Could not load item', e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [id]);

  async function save() {
    if (!id) return;
    setBusy(true);
    try {
      // Empty fields are left as they were.
      await updateItem(id, {
        category: form.category,
        subcategory: form.subcategory.trim() || undefined,
        color: form.color.trim() || undefined,
        brand: form.brand.trim() || undefined,
        size_label: form.size.trim() || undefined,
      });
      router.back();
    } catch (e) { Alert.alert('Could not save', e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  if (loading) return <Page><ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /></Page>;
  return (
    <Page>
      <Text style={s.fieldLabel}>Category</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {CATEGORIES.map(c => <Chip key={c} label={c} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
      </View>
      <Field label="Type" value={form.subcategory} onChangeText={v => setForm({ ...form, subcategory: v })} placeholder="e.g. t-shirt, jeans" />
      <Field label="Color" value={form.color} onChangeText={v => setForm({ ...form, color: v })} />
      <Field label="Brand" value={form.brand} onChangeText={v => setForm({ ...form, brand: v })} />
      <Field label="Size on the tag" value={form.size} onChangeText={v => setForm({ ...form, size: v })} placeholder="M, 32, 9.5…" />
      <Button label="Save" onPress={() => void save()} loading={busy} />
    </Page>
  );
}
