import React, { useMemo } from 'react';
import { Image, Platform, StyleSheet, View, useWindowDimensions, type ViewProps } from 'react-native';
import { Icon, IconCircle } from '../components/ui';
import { useApp, usePalette } from '../store/AppContext';
import { illustration, petImage, village } from '../theme/illustrations';
import { scenery } from '../theme/scenery';
import { r, WORLDS, worldIndex } from '../theme/tokens';
import { LinearGradient, SvgXml } from './ThemeLayers';
import type { DayEntry } from './types';

export function SymbolIcon({name,size=20,color}:{name:string;size?:number;color?:string}) {
  return <Icon name={name} color={color} size={size}/>;
}

type Art = Parameters<typeof illustration>[1];
// Real entries use the same category component as TxRow, including custom fruit icons.
export function DayIcon({row,name,size=34}:{
  row?:DayEntry;name?:Art;size?:number;
}) {
  const {themeId,palette:p}=useApp();
  if(row) return <IconCircle name={row.categoryIcon||'ellipsis-horizontal-circle'}
    color={row.categoryColor||p.primary} size={size}/>;
  return <Image accessible={false} resizeMode="contain" fadeDuration={0}
    source={illustration(worldIndex(themeId),name??'list')}
    style={{width:size,height:size}}/>;
}

// Match WorldHeader's scene and the user's independently selected companion.
// No companion or ledger queries run here, including when trying the fictional dates.
export function WorldBackdrop() {
  const {themeId,palette:p}=useApp();
  const index=worldIndex(themeId);
  const xml=useMemo(()=>scenery(index),[index]);
  if(WORLDS[index].id!==themeId) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill,{overflow:'hidden'}]}>
    {themeId==='christmas'?<>
      <Image source={village} resizeMode="cover" fadeDuration={0} accessible={false}
        style={{width:'100%',height:'100%'}}/>
      <LinearGradient colors={[p.bg,p.bg+'00',p.bg+'00',p.bg]} locations={[0,.25,.70,1]}
        style={StyleSheet.absoluteFill}/>
      <LinearGradient colors={[p.bg+'CC',p.bg+'00']} start={{x:0,y:0}} end={{x:.74,y:0}}
        style={StyleSheet.absoluteFill}/>
    </>:xml?<View style={[StyleSheet.absoluteFill,{bottom:'-19%'}]}>
      <SvgXml xml={xml} width="100%" height="100%"/>
    </View>:null}
  </View>;
}

export function DayPet({size}:{size:number}) {
  const {pet}=useApp();
  return pet==='off'?null:<Image source={petImage(worldIndex(pet))}
    accessible={false} fadeDuration={0} resizeMode="contain" style={{width:size,height:size}}/>;
}

export function WorldBanner({height=146,petSize=118,children}:{
  height?:number;petSize?:number;children:React.ReactNode;
}) {
  const {themeId,pet,palette:p}=useApp();
  const {width,fontScale}=useWindowDimensions();
  const visible=pet!=='off';
  const size=Math.min(petSize,Math.floor(width*(fontScale>1.18 ? 0.26 : 0.33)));
  const top=themeId==='butter'?24:8;
  return <View style={{backgroundColor:p.bg,overflow:'hidden',justifyContent:'center',
    minHeight:visible?Math.max(height,top+size+3):Math.min(height,106)}}>
    <WorldBackdrop/>
    {visible&&<View pointerEvents="none" style={{position:'absolute',right:17,bottom:5}}>
      <DayPet size={size}/>
    </View>}
    <View style={{paddingLeft:width<360?16:21,paddingRight:visible?size+24:22,
      paddingTop:top,paddingBottom:10}}>{children}</View>
  </View>;
}

export function useButtonStyle() {
  const {themeId,accent}=useApp();
  const p=usePalette();
  const w=WORLDS[worldIndex(themeId)];
  const original=w.id===themeId&&accent==='default';
  return {radius:w.id===themeId?w.radius:r(p,15),ink:original?w.ink:p.onPrimary,
    colors:!original?[p.primary,p.primary] as const:
      w.id==='moon'?[w.end,w.accent] as const:[w.start,w.end] as const};
}

export function ButtonFill() {
  const {colors}=useButtonStyle();
  return <LinearGradient pointerEvents="none" colors={colors} start={{x:0,y:0}} end={{x:1,y:1}}
    style={StyleSheet.absoluteFill}/>;
}

// React Native Web does not turn native increment/decrement actions into arrow keys.
export function webSlider(min:number,max:number,now:number,text:string,step:(direction:1|-1)=>void):ViewProps {
  if(Platform.OS!=='web') return {};
  return {
    role:'slider' as const,tabIndex:0 as const,
    'aria-valuemin':min,'aria-valuemax':max,'aria-valuenow':now,'aria-valuetext':text,
    onKeyDown:e=>{
      const key=e.nativeEvent.key;
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))return;
      e.preventDefault();
      step(key==='ArrowLeft'||key==='ArrowDown'?-1:1);
    },
  };
}
