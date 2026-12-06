import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Chip, COLORS, Heading, Label, Page, s } from '../../components/ui';
import { categoryEmoji } from '../../data/sample';
import {
  getRecommendations, getSavedOutfits, Outfit, rateOutfit, RecommendationResult, saveOutfit, unsaveOutfit,
} from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useScreenRequests } from '../../lib/use-screen-requests';

const OCCASIONS = ['All', 'Everyday', 'Work', 'Formal', 'Weekend', 'Going out'];
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function OutfitCard({ outfit, saved, rating, busy, onSave, onRate }: {
  outfit: Outfit; saved: boolean; rating?: boolean | null; busy: boolean;
  onSave: () => void; onRate: (helpful: boolean) => void;
}) {
  return (
    <View style={s.card}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {outfit.items.map(item => (
          <View key={item.id} style={{ width: '31%' }}>
            <View style={{ aspectRatio: 3 / 4, backgroundColor: COLORS.surface, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              {item.image_url
                ? <Image source={{ uri: item.image_url }} style={{position:'absolute',top:0,left:0,right:0,bottom:0}} resizeMode="cover" />
                : <Text style={{ fontSize: 34 }}>{categoryEmoji[item.category] || '👚'}</Text>}
            </View>
            <Text numberOfLines={1} style={{ marginTop: 6, fontSize: 12, color: COLORS.muted, textTransform: 'capitalize' }}>
              {String(item.name || item.subcategory || item.category)}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
        <Label>{outfit.occasion}</Label>
        <Text style={{ color: COLORS.muted, fontSize: 12 }}>{Number(outfit.ranking_score).toFixed(0)}% match</Text>
      </View>
      <Text style={{ color: COLORS.ink, marginTop: 8, lineHeight: 20 }}>{outfit.explanation}</Text>
      {outfit.score_breakdown ? (
        <Text style={{ color: COLORS.muted, marginTop: 6, fontSize: 12 }}>
          Occasion {outfit.score_breakdown.occasion}% · Style {outfit.score_breakdown.style}% · Color {outfit.score_breakdown.color}% · Variety {outfit.score_breakdown.diversity}%
        </Text>
      ) : null}
      <Button label={saved ? 'Saved ✓' : 'Save look'} secondary={saved} loading={busy} onPress={onSave} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button label="Helpful" secondary={rating !== true} disabled={busy} onPress={() => onRate(true)} /></View>
        <View style={{ flex: 1 }}><Button label="Not for me" secondary={rating !== false} disabled={busy} onPress={() => onRate(false)} /></View>
      </View>
    </View>
  );
}

export default function Recommendations() {
  const { session, loading: authLoading } = useAuth();
  if (authLoading) return <Page safeTop><ActivityIndicator /></Page>;
  if (!session) {
    return (
      <Page safeTop>
        <Heading eyebrow="Outfits" title="Looks from your closet" sub="Sign in to get outfits built from what you own." />
        <Button label="Create Account / Log In" onPress={() => router.push('/auth')} />
      </Page>
    );
  }
  return <AccountRecommendations key={session.user.id} userId={session.user.id} />;
}

function AccountRecommendations({ userId }: { userId: string }) {
  const requests = useScreenRequests();
  const pendingIds = useRef(new Set<string>());
  const savedRevision = useRef(0);
  const ratingsRevision = useRef(0);
  const [occasion, setOccasion] = useState('All');
  const [data, setData] = useState<RecommendationResult | null>(null);
  const [saved, setSaved] = useState<Outfit[]>([]);
  const [ratings, setRatings] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!requests.isFocused()) return;
    const request = requests.begin('load');
    const savedAtStart = savedRevision.current;
    const ratingsAtStart = ratingsRevision.current;
    setLoading(true);
    setError('');
    try {
      const [result, savedLooks] = await Promise.all([
        getRecommendations(occasion === 'All' ? undefined : occasion, userId),
        getSavedOutfits(userId),
      ]);
      if (!request.isFocused()) return;
      setData(result);
      // Older reads must not undo a save or rating completed while loading.
      if (savedRevision.current === savedAtStart) setSaved(savedLooks);
      if (ratingsRevision.current === ratingsAtStart) {
        setRatings(prev => ({
          ...prev,
          ...Object.fromEntries(result.recommendations.filter(o => o.feedback != null).map(o => [o.id, o.feedback as boolean])),
        }));
      }
    } catch (e) {
      if (request.isFocused()) setError(message(e));
    } finally {
      if (request.isFocused()) setLoading(false);
    }
  }, [requests, userId, occasion]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => requests.invalidate('load');
  }, [load, requests]));

  const isSaved = (o: Outfit) => saved.some(x => x.id === o.id);

  function changeOccasion(next: string) {
    if (!requests.isFocused() || next === occasion) return;
    requests.invalidate('load');
    setData(null);
    setError('');
    setLoading(true);
    setOccasion(next);
  }

  function beginMutation(id: string) {
    if (!requests.isFocused() || pendingIds.current.has(id)) return null;
    pendingIds.current.add(id);
    setBusyIds(previous => new Set(previous).add(id));
    setError('');
    return requests.begin(`outfit:${id}`);
  }

  function finishMutation(id: string) {
    pendingIds.current.delete(id);
    setBusyIds(previous => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  }

  async function toggleSave(o: Outfit) {
    const request = beginMutation(o.id);
    if (!request) return;
    try {
      if (isSaved(o)) {
        await unsaveOutfit(o.id, userId);
        if (!request.isCurrent()) return;
        savedRevision.current += 1;
        setSaved(list => list.filter(x => x.id !== o.id));
      } else {
        await saveOutfit(o, userId);
        if (!request.isCurrent()) return;
        savedRevision.current += 1;
        setSaved(list => [o, ...list.filter(item => item.id !== o.id)]);
      }
    } catch (e) {
      if (request.isCurrent()) setError(message(e));
    } finally {
      if (request.isCurrent()) finishMutation(o.id);
    }
  }

  async function rate(o: Outfit, helpful: boolean) {
    const request = beginMutation(o.id);
    if (!request) return;
    try {
      await rateOutfit(o, helpful, userId);
      if (!request.isCurrent()) return;
      ratingsRevision.current += 1;
      setRatings(prev => ({ ...prev, [o.id]: helpful }));
    } catch (e) {
      if (request.isCurrent()) setError(message(e));
    } finally {
      if (request.isCurrent()) finishMutation(o.id);
    }
  }

  const outfits = data?.recommendations ?? [];
  const card = (o: Outfit, key: string) => (
    <OutfitCard key={key} outfit={o} saved={isSaved(o)} rating={ratings[o.id]} busy={busyIds.has(o.id)}
      onSave={() => void toggleSave(o)} onRate={helpful => void rate(o, helpful)} />
  );

  return (
    <Page safeTop>
      <Heading eyebrow="Outfits" title="Looks for you" sub="Built from pieces you actually own." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        {OCCASIONS.map(o => <Chip key={o} label={o} active={occasion === o} onPress={() => changeOccasion(o)} />)}
      </View>

      {loading ? <ActivityIndicator color={COLORS.ink} /> : null}
      {error ? (
        <View style={s.card}>
          <Text style={{ color: COLORS.danger, fontWeight: '600' }}>Something went wrong</Text>
          <Text style={{ marginTop: 8, color: COLORS.muted }}>{error}</Text>
          <Button label="Retry" onPress={() => void load()} />
        </View>
      ) : null}

      {!loading && data?.metadata_missing.length ? (
        <View style={[s.card, { backgroundColor: COLORS.surface, borderWidth: 0 }]}>
          <Text style={{ fontWeight: '600', color: COLORS.ink, marginBottom: 6 }}>Some wardrobe details are missing</Text>
          {data.metadata_missing.map(note => <Text key={note} style={{ color: COLORS.muted, marginTop: 3 }}>• {note}</Text>)}
        </View>
      ) : null}

      {!loading && data?.message && outfits.length ? <Text style={{ color: COLORS.muted, marginBottom: 10 }}>{data.message}</Text> : null}
      {!loading ? outfits.map(o => card(o, o.id)) : null}

      {!loading && !error && data && outfits.length === 0 ? (
        <View style={s.card}>
          <Text style={{ fontSize: 17, fontWeight: '500', color: COLORS.ink }}>No complete looks yet</Text>
          <Text style={{ color: COLORS.muted, marginTop: 8 }}>{data.message || 'Add clothing to your closet to get outfit recommendations.'}</Text>
          <Button label="+ Upload Clothing" onPress={() => { if (requests.isFocused()) router.push('/add-item'); }} />
        </View>
      ) : null}

      {!loading && saved.length ? (
        <>
          <Label style={{ marginTop: 22, marginBottom: 12 }}>Saved looks</Label>
          {saved.map(o => card(o, `saved-${o.id}`))}
        </>
      ) : null}

    </Page>
  );
}
