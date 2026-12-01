import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Button, COLORS, Label, Page, s } from '../../components/ui';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';

const SECTIONS: { title: string; sub: string; to: Href }[] = [
  { title: 'Closet', sub: 'Everything you own, in one place', to: '/closet' },
  { title: 'Outfits', sub: 'Looks built from your closet', to: '/recommendations' },
  { title: 'Shop', sub: 'Paste a link, get your size', to: '/shopping' },
];

export default function Home() {
  const { session, loading } = useAuth();
  const name = session?.user.email?.split('@')[0];
  return (
    <Page safeTop>
      <Label style={{ color: COLORS.brand, letterSpacing: 3 }}>Virtual Stylist</Label>
      <Text style={[s.title, { fontSize: 34, marginTop: 28, lineHeight: 40 }]}>
        {session ? `Hi, ${name}.` : 'Dress from\nwhat you own.'}
      </Text>
      <Text style={[s.sub, { marginBottom: 28 }]}>
        {session ? 'What are we wearing today?' : 'Photograph your clothes, get outfits from your own closet, and buy the right size.'}
      </Text>

      {loading ? null : session ? (
        <Button label="Get today's outfits" onPress={() => router.navigate('/recommendations')} />
      ) : (
        <Button label="Create account or log in" onPress={() => router.push('/auth')} />
      )}

      <View style={{ marginTop: 36 }}>
        {SECTIONS.map(x => (
          <Pressable key={x.title} onPress={() => router.navigate(x.to)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
            <View>
              <Text style={{ fontSize: 17, fontWeight: '500', color: COLORS.ink }}>{x.title}</Text>
              <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 3 }}>{x.sub}</Text>
            </View>
            <Text style={{ fontSize: 18, color: COLORS.faint }}>›</Text>
          </Pressable>
        ))}
        {session ? (
          <>
            <Pressable onPress={() => router.push('/onboarding')} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
              <Text style={{ fontSize: 17, fontWeight: '500', color: COLORS.ink }}>Style preferences</Text>
              <Text style={{ fontSize: 18, color: COLORS.faint }}>›</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/measurements')} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
              <Text style={{ fontSize: 17, fontWeight: '500', color: COLORS.ink }}>Measurements</Text>
              <Text style={{ fontSize: 18, color: COLORS.faint }}>›</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                // signOut() also revokes the session on Supabase; if that request fails
                // (offline, expired token) still clear the session on this device.
                const { error } = await supabase.auth.signOut();
                if (!error) return;
                const local = await supabase.auth.signOut({ scope: 'local' });
                if (local.error) Alert.alert('Logout failed', local.error.message);
              }}
              style={({ pressed }) => [s.row, { borderBottomWidth: 0 }, pressed && { opacity: 0.6 }]}>
              <Text style={{ fontSize: 15, color: COLORS.muted }}>Log out</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      <Text style={{ color: COLORS.faint, fontSize: 12, textAlign: 'center', marginTop: 32 }}>Virtual try-on coming soon</Text>
    </Page>
  );
}
