import React from 'react';
import { Stack } from 'expo-router';
import { View } from 'react-native';
import { AuthProvider, useAuth } from '../lib/auth-context';
import { Intro } from '../components/intro';
import { COLORS } from '../components/ui';

// Tabs are the base layer; the screens below open on top of them and close with router.back().
export default function RootLayout() {
  return <AuthProvider><App /></AuthProvider>;
}

// The app renders underneath the intro so it is ready the moment the logo fades out.
function App() {
  const { loading } = useAuth();
  return <View style={{flex:1}}><Stack screenOptions={{headerStyle:{backgroundColor:COLORS.bg},headerTintColor:COLORS.ink,headerTitleStyle:{fontWeight:'600',fontSize:16},headerShadowVisible:false,headerBackButtonDisplayMode:'minimal',contentStyle:{backgroundColor:COLORS.bg}}}>
    <Stack.Screen name="(tabs)" options={{headerShown:false}} />
    <Stack.Screen name="auth" options={{title:'Account',presentation:'modal'}} />
    <Stack.Screen name="onboarding" options={{title:'Your Style'}} />
    <Stack.Screen name="add-item" options={{title:'Add Item',presentation:'modal'}} />
    <Stack.Screen name="item-details" options={{title:''}} />
    <Stack.Screen name="edit-item" options={{title:'Edit Item',presentation:'modal'}} />
    <Stack.Screen name="fit-feedback" options={{title:'Fit',presentation:'modal'}} />
    <Stack.Screen name="product" options={{title:''}} />
    <Stack.Screen name="add-product" options={{title:'Add Product',presentation:'modal'}} />
    <Stack.Screen name="measurements" options={{title:'Measurements',presentation:'modal'}} />
  </Stack><Intro ready={!loading} /></View>;
}
