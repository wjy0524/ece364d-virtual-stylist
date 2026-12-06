import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { Button, Chip, COLORS, Heading, Label, Page, s } from '../../components/ui';
import { apiBase, ClosetItem, getItems } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useScreenRequests } from '../../lib/use-screen-requests';
import { categoryEmoji, samples } from '../../data/sample';

const filters = ['all', 'top', 'bottom', 'layer', 'dress', 'shoes', 'accessory'];

export default function Closet() {
  const { session, loading: authLoading } = useAuth();
  if (authLoading) return <Page safeTop><ActivityIndicator /></Page>;
  if (!session) return <GuestCloset />;
  return <AccountCloset key={session.user.id} userId={session.user.id} />;
}

function GuestCloset() {
  const [showDemo, setShowDemo] = useState(false);
  return (
    <Page safeTop>
      <Heading eyebrow="Closet" title="Your closet, private to you" sub="Sign in to save photos of your clothes." />
      <Button label="Create account or log in" onPress={() => router.push('/auth')} />
      <Pressable onPress={() => setShowDemo(!showDemo)} style={{ marginTop: 18 }}>
        <Text style={{ color: COLORS.muted, textAlign: 'center', textDecorationLine: 'underline' }}>{showDemo ? 'Hide sample closet' : 'Preview a sample closet'}</Text>
      </Pressable>
      {showDemo ? samples.map(x => <Text key={x.id} style={s.row}>{x.emoji}  {x.name}</Text>) : null}
    </Page>
  );
}

function AccountCloset({ userId }: { userId: string }) {
  const requests = useScreenRequests();
  const [items, setItems] = useState<ClosetItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    if (!requests.isFocused()) return;
    const request = requests.begin('load');
    setLoading(true); setError('');
    try {
      const result = await getItems(userId);
      if (request.isFocused()) setItems(result);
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

  const visible = items.filter(i => filter === 'all' || i.category === filter);
  return (
    <Page safeTop>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 18 }}>
        <View>
          <Label>{items.length} {items.length === 1 ? 'piece' : 'pieces'}</Label>
          <Text style={[s.title, { marginTop: 6 }]}>Closet</Text>
        </View>
        <Pressable onPress={() => { if (requests.isFocused()) router.push('/add-item'); }} style={({ pressed }) => [{ backgroundColor: COLORS.ink, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 }, pressed && { opacity: 0.7 }]}>
          <Text style={{ color: COLORS.white, fontWeight: '600', fontSize: 14 }}>+ Add</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, marginBottom: 20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {filters.map(f => <Chip key={f} label={f} active={filter === f} onPress={() => setFilter(f)} />)}
      </ScrollView>

      {loading && !items.length ? <ActivityIndicator color={COLORS.ink} style={{ marginTop: 40 }} /> : null}
      {error ? (
        <View style={s.card}>
          <Text style={{ color: COLORS.danger, fontWeight: '600' }}>Couldn't load your closet</Text>
          <Text style={{ marginTop: 8, color: COLORS.muted }}>{error}</Text>
          <Text style={{ marginTop: 8, color: COLORS.faint, fontSize: 12 }}>Backend: {apiBase}</Text>
          <Button label="Retry" onPress={() => void load()} />
        </View>
      ) : null}
      {!loading && !error && visible.length === 0 ? (
        <View style={{ alignItems: 'center', paddingVertical: 48 }}>
          <Text style={{ fontSize: 17, fontWeight: '500', color: COLORS.ink }}>{filter === 'all' ? 'Your closet is empty' : `No ${filter} pieces yet`}</Text>
          <Text style={{ color: COLORS.muted, marginTop: 8, textAlign: 'center' }}>Add a photo of something you own to get started.</Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 22 }}>
        {visible.map(item => {
          const url = item.signed_image_url || item.image_signed_url || item.image_url;
          return (
            <Pressable key={item.id} onPress={() => { if (requests.isFocused()) router.push({ pathname: '/item-details', params: { id: item.id } }); }} style={({ pressed }) => [{ width: '48%' }, pressed && { opacity: 0.75 }]}>
              <View style={{ aspectRatio: 3 / 4, backgroundColor: COLORS.surface, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                {url ? <Image source={{ uri: url }} style={{position:'absolute',top:0,left:0,right:0,bottom:0}} resizeMode="cover" /> : <Text style={{ fontSize: 44 }}>{categoryEmoji[item.category] || '👚'}</Text>}
              </View>
              <Text numberOfLines={1} style={{ marginTop: 8, fontSize: 14, fontWeight: '500', color: COLORS.ink, textTransform: 'capitalize' }}>{item.subcategory || item.category}</Text>
              <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 12, color: COLORS.muted, textTransform: 'capitalize' }}>{[item.brand, item.color].filter(Boolean).join(' · ') || item.category}</Text>
            </Pressable>
          );
        })}
      </View>
    </Page>
  );
}
