import React,{useCallback,useState} from 'react';
import {ActivityIndicator,Image,Text,View} from 'react-native';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {Button,COLORS,goToTab,Heading,Label,Page,s} from '../components/ui';
import {ClosetItem,getItem} from '../lib/api';
import {categoryEmoji} from '../data/sample';
import {useAuth} from '../lib/auth-context';
export default function ItemDetails(){const {id}=useLocalSearchParams<{id:string}>();const {session}=useAuth();const[item,setItem]=useState<ClosetItem|null>(null);const[error,setError]=useState('');const[loading,setLoading]=useState(true);
  useFocusEffect(useCallback(()=>{if(!id||!session){setLoading(false);return;}let alive=true;setLoading(true);getItem(id).then(i=>{if(alive)setItem(i)}).catch(e=>{if(alive)setError(String(e))}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[id,session?.access_token]));
  if(!session)return <Page><Heading title="Sign in to view items"/><Button label="Log In" onPress={()=>router.replace('/auth')}/></Page>;
  if(loading)return <Page><ActivityIndicator/></Page>;
  if(!item)return <Page><Heading title="Item not found" sub={error||'No saved item matches this link.'}/><Button label="Back to closet" onPress={()=>router.back()}/></Page>;
  const url=item.signed_image_url||item.image_signed_url||item.image_url;
  return <Page><View style={{aspectRatio:3/4,backgroundColor:COLORS.surface,borderRadius:6,overflow:'hidden',alignItems:'center',justifyContent:'center',marginBottom:20}}>{url?<Image source={{uri:url}} style={{position:'absolute',top:0,left:0,right:0,bottom:0}} resizeMode="cover"/>:<Text style={{fontSize:90}}>{categoryEmoji[item.category]||'👚'}</Text>}</View><Label>{item.category}</Label><Text style={[s.title,{marginTop:6,marginBottom:10,textTransform:'capitalize'}]}>{item.subcategory||item.category}</Text>
    {([['Category',item.category],['Color',item.color],['Brand',item.brand],['Size',item.size_label||item.tag_size||item.size]] as const).map(([label,v])=><View key={label} style={{paddingVertical:14,borderBottomWidth:0.5,borderBottomColor:COLORS.border,flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:COLORS.muted}}>{label}</Text><Text style={{color:v?COLORS.ink:COLORS.faint,textTransform:'capitalize'}}>{v||'—'}</Text></View>)}
    <Button label="Style this piece" onPress={()=>goToTab('/recommendations')}/>
  </Page>
}
