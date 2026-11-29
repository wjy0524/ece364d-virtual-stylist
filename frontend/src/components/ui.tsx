import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Quiet, photo-first palette: white page, near-black type, one warm accent used sparingly.
export const COLORS = {
  bg: '#FFFFFF',
  surface: '#F4F3F1', // photo tiles and soft panels
  ink: '#141414',
  muted: '#76726D',
  faint: '#A9A5A0',
  border: '#E7E5E2',
  accent: '#141414', // primary actions are black
  brand: '#9A4F2A', // small brand moments only
  cream: '#F4F3F1', // kept for older screens
  danger: '#A32929',
  white: '#FFFFFF',
};

/** Leave any stacked screens and switch to a tab, so history never piles up. */
export function goToTab(path: Href) {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(path);
}

/** Scrollable page. Tab screens pass `safeTop` because they have no header above them. */
export function Page({children,safeTop=false}: {children:React.ReactNode,safeTop?:boolean}) {
  const insets = useSafeAreaInsets();
  return <ScrollView style={{flex:1,backgroundColor:COLORS.bg}} contentContainerStyle={{paddingHorizontal:20,paddingTop:safeTop?insets.top+16:8,paddingBottom:48}} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}
export function Label({children,style}: {children:React.ReactNode,style?:object}) { return <Text style={[s.label,style]}>{children}</Text> }
export function Heading({title,sub,eyebrow}: {title:string,sub?:string,eyebrow?:string}) { return <View style={{marginBottom:24,marginTop:4}}>{eyebrow?<Label style={{marginBottom:8}}>{eyebrow}</Label>:null}<Text style={s.title}>{title}</Text>{sub?<Text style={s.sub}>{sub}</Text>:null}</View> }
export function Button({label,onPress,disabled=false,loading=false,secondary=false}: {label:string,onPress:()=>void,disabled?:boolean,loading?:boolean,secondary?:boolean}) { return <Pressable accessibilityRole="button" disabled={disabled||loading} onPress={onPress} style={({pressed})=>[s.button,secondary&&s.secondary,(disabled||loading)&&{opacity:.45},pressed&&{opacity:.7}]}>{loading?<ActivityIndicator color={secondary?COLORS.ink:COLORS.white}/>:<Text style={[s.buttonText,secondary&&{color:COLORS.ink}]}>{label}</Text>}</Pressable> }
export function Chip({label,active,onPress}: {label:string,active:boolean,onPress:()=>void}) { return <Pressable onPress={onPress} style={[s.chip,active&&s.chipActive]}><Text style={[s.chipText,active&&{color:COLORS.white}]}>{label}</Text></Pressable> }
export function Field({label,value,onChangeText,placeholder,secureTextEntry,keyboardType}: {label:string,value:string,onChangeText:(v:string)=>void,placeholder?:string,secureTextEntry?:boolean,keyboardType?:'email-address'|'default'|'decimal-pad'|'url'}) {return <View style={{marginBottom:18}}><Text style={s.fieldLabel}>{label}</Text><TextInput style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={COLORS.faint} secureTextEntry={secureTextEntry} autoCapitalize="none" keyboardType={keyboardType||'default'}/></View>}
export const s=StyleSheet.create({
  title:{fontSize:28,fontWeight:'600',color:COLORS.ink,letterSpacing:-0.6},
  sub:{fontSize:14,color:COLORS.muted,marginTop:8,lineHeight:20},
  label:{fontSize:11,fontWeight:'600',color:COLORS.muted,letterSpacing:1.4,textTransform:'uppercase'},
  button:{backgroundColor:COLORS.accent,paddingVertical:15,paddingHorizontal:18,borderRadius:8,alignItems:'center',marginTop:12,justifyContent:'center',minHeight:50},
  buttonText:{color:COLORS.white,fontSize:15,fontWeight:'600',letterSpacing:0.2},
  secondary:{backgroundColor:COLORS.white,borderWidth:1,borderColor:COLORS.border},
  card:{padding:16,backgroundColor:COLORS.white,borderRadius:12,marginBottom:14,borderWidth:1,borderColor:COLORS.border},
  chip:{paddingHorizontal:14,paddingVertical:8,borderRadius:999,borderWidth:1,borderColor:COLORS.border,backgroundColor:COLORS.white},
  chipActive:{backgroundColor:COLORS.ink,borderColor:COLORS.ink},
  chipText:{fontSize:13,color:COLORS.ink,textTransform:'capitalize'},
  fieldLabel:{fontSize:12,fontWeight:'600',color:COLORS.muted,marginBottom:6,letterSpacing:0.3},
  input:{backgroundColor:COLORS.white,borderBottomWidth:1,borderColor:COLORS.border,paddingVertical:12,fontSize:16,color:COLORS.ink},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:16,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:COLORS.border},
});
