import React from 'react';
import { ColorValue, Text } from 'react-native';
import { Tabs } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { COLORS } from '../../components/ui';

// SF Symbols on iOS; a short text glyph elsewhere (Android / web).
function icon(name: SymbolViewProps['name'], fallback: string) {
  return ({ color }: { color: ColorValue }) => (
    <SymbolView name={name} tintColor={color} size={22} fallback={<Text style={{ color, fontSize: 18 }}>{fallback}</Text>} />
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.ink,
        tabBarInactiveTintColor: COLORS.faint,
        tabBarStyle: { backgroundColor: COLORS.bg, borderTopColor: COLORS.border },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600', letterSpacing: 0.4 },
        sceneStyle: { backgroundColor: COLORS.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('house', '⌂') }} />
      <Tabs.Screen name="closet" options={{ title: 'Closet', tabBarIcon: icon('hanger', '▦') }} />
      <Tabs.Screen name="recommendations" options={{ title: 'Outfits', tabBarIcon: icon('sparkles', '✦') }} />
      <Tabs.Screen name="shopping" options={{ title: 'Shop', tabBarIcon: icon('bag', '◇') }} />
    </Tabs>
  );
}
