import React, {useState} from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Chip, COLORS, goToTab, Heading, Page } from '../components/ui';
import { useAuth } from '../lib/auth-context';
import { savePreferences } from '../lib/api';
import AsyncStorage from '@react-native-async-storage/async-storage';
const styles=['Casual','Streetwear','Formal','Minimalist','Athletic'];
const sizes=['XS','S','M','L','XL','XXL'];
export default function Onboarding(){
  const {session}=useAuth(); const [style,setStyle]=useState(''); const [size,setSize]=useState('');const [busy,setBusy]=useState(false);
  async function finish(){
    if(!style||!size){Alert.alert('Choose preferences','Select a style and clothing size.');return;}
    setBusy(true);
    try{
      await AsyncStorage.setItem('vs_style',style);
      await AsyncStorage.setItem('vs_size',size);
      if(session) await savePreferences({aesthetics:[style.toLowerCase()],preferred_fits:[],occasions:[],disliked_items:[]});
      if(session)goToTab('/closet');else router.replace('/auth');
    }catch(e){Alert.alert('Could not save to backend',`${e instanceof Error?e.message:String(e)}\nYour selections were saved locally. You can retry after the backend is ready.`)}
    finally{setBusy(false)}
  }
  function choices(values:string[],chosen:string,set:(v:string)=>void){return <View style={{flexDirection:'row',flexWrap:'wrap',gap:10,marginBottom:25}}>{values.map(v=><Chip key={v} label={v} active={chosen===v} onPress={()=>set(v)}/>)}</View>}
  return <Page><Heading title="Your style" sub="We use this to tailor your outfits."/><Text style={{fontSize:12,fontWeight:'600',color:COLORS.muted,letterSpacing:0.3,marginBottom:10}}>Preferred style</Text>{choices(styles,style,setStyle)}<Text style={{fontSize:12,fontWeight:'600',color:COLORS.muted,letterSpacing:0.3,marginBottom:10}}>Clothing size</Text>{choices(sizes,size,setSize)}<Button label="Continue" onPress={finish} loading={busy} disabled={!style||!size}/></Page>
}
