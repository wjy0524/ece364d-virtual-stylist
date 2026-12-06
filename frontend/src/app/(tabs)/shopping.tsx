import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, COLORS, Heading, Label, Page, s } from '../../components/ui';
import { addProduct, formatPrice, getProducts, importFailure, Product } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useScreenRequests } from '../../lib/use-screen-requests';
import { categoryEmoji } from '../../data/sample';

export default function Shopping() {
  const { session, loading: authLoading } = useAuth();
  if (authLoading) return <Page safeTop><ActivityIndicator /></Page>;
  if (!session) {
    return (
      <Page safeTop>
        <Heading eyebrow="Shop" title="Find your size before you buy" sub="Paste a product link from any store. We'll pull the details and suggest a size from your closet and measurements." />
        <Button label="Create account or log in" onPress={() => router.push('/auth')} />
      </Page>
    );
  }
  return <AccountShopping key={session.user.id} userId={session.user.id} />;
}

function AccountShopping({ userId }: { userId: string }) {
  const requests = useScreenRequests();
  const addPending = useRef(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!requests.isFocused()) return;
    const request = requests.begin('load');
    setLoading(true);
    try {
      const result = await getProducts(userId);
      if (request.isFocused()) { setProducts(result); setError(''); }
    } catch (e) {
      if (request.isFocused()) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (request.isFocused()) setLoading(false);
    }
  }, [requests, userId]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => requests.invalidate('load');
  }, [load, requests]));

  async function add() {
    if (!requests.isFocused() || addPending.current) return;
    let link = url.trim();
    if (!link) return;
    if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
    addPending.current = true;
    const request = requests.begin('add');
    Keyboard.dismiss();
    setAdding(true); setError('');
    try {
      const saved = await addProduct(link, userId);
      if (!request.isCurrent()) return;
      // A list requested before this import completed must not remove the new item.
      requests.invalidate('load');
      setLoading(false);
      setUrl('');
      setProducts(prev => [saved, ...prev.filter(product => product.id !== saved.id)]);
      if (request.isFocused()) router.push({ pathname: '/product', params: { id: saved.id } });
    } catch (e) {
      if (!request.isCurrent()) return;
      const failed = importFailure(e);
      if (failed) {
        if (request.isFocused()) {
          Alert.alert("Couldn't get details from this store", `${failed}\n\nAdd them yourself?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Add manually', onPress: () => {
              if (!request.isFocused()) return;
              setUrl('');
              router.push({ pathname: '/add-product', params: { url: link } });
            } },
          ]);
        } else {
          setError(failed);
        }
        return;
      }
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg.includes('422') ? "That doesn't look like a web link." : msg);
    } finally {
      addPending.current = false;
      if (request.isCurrent()) setAdding(false);
    }
  }

  return (
    <Page safeTop>
      <Heading eyebrow="Shop" title="Find your size" sub="Paste a product link from any store." />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://store.com/products/…"
          placeholderTextColor={COLORS.faint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={() => void add()}
          style={{ flex: 1, backgroundColor: COLORS.surface, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: COLORS.ink }}
        />
        <Pressable
          onPress={() => void add()}
          disabled={adding || !url.trim()}
          style={({ pressed }) => [{ backgroundColor: COLORS.ink, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 13, minWidth: 64, alignItems: 'center' }, (adding || !url.trim()) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}>
          {adding ? <ActivityIndicator color={COLORS.white} /> : <Text style={{ color: COLORS.white, fontWeight: '600' }}>Add</Text>}
        </Pressable>
      </View>
      {adding ? <Text style={{ color: COLORS.muted, fontSize: 13 }}>Reading the product page…</Text> : null}
      {error ? <Text style={{ color: COLORS.danger, fontSize: 13 }}>{error}</Text> : null}

      <View style={{ marginTop: 28 }}>
        {products.length ? <Label style={{ marginBottom: 4 }}>Saved links</Label> : null}
        {loading && !products.length ? <ActivityIndicator color={COLORS.ink} style={{ marginTop: 24 }} /> : null}
        {!loading && !products.length && !error ? (
          <View style={{ alignItems: 'center', paddingVertical: 40 }}>
            <Text style={{ fontSize: 17, fontWeight: '500', color: COLORS.ink }}>No links yet</Text>
            <Text style={{ color: COLORS.muted, marginTop: 8, textAlign: 'center' }}>Shopify stores like Everlane, Allbirds and Kotn import best.</Text>
          </View>
        ) : null}
        {products.map(p => (
          <Pressable key={p.id} onPress={() => { if (requests.isFocused()) router.push({ pathname: '/product', params: { id: p.id } }); }} style={({ pressed }) => [s.row, { justifyContent: 'flex-start', gap: 14 }, pressed && { opacity: 0.6 }]}>
            <View style={{ width: 64, aspectRatio: 3 / 4, backgroundColor: COLORS.surface, borderRadius: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              {p.image_url
                ? <Image source={{ uri: p.image_url }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" />
                : <Text style={{ fontSize: 24 }}>{(p.category && categoryEmoji[p.category]) || '🛍️'}</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, color: COLORS.muted, letterSpacing: 1, textTransform: 'uppercase' }} numberOfLines={1}>{p.brand || p.retailer}</Text>
              <Text style={{ fontSize: 15, fontWeight: '500', color: COLORS.ink, marginTop: 3 }} numberOfLines={2}>{p.name || p.url}</Text>
              <Text style={{ fontSize: 13, color: p.import_status === 'failed' ? COLORS.danger : COLORS.muted, marginTop: 4 }}>
                {p.import_status === 'failed' ? 'Needs details' : formatPrice(p) || ' '}
              </Text>
            </View>
            <Text style={{ fontSize: 18, color: COLORS.faint }}>›</Text>
          </Pressable>
        ))}
      </View>
    </Page>
  );
}
