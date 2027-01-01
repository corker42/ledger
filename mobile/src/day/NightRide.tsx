import React, { useEffect, useState } from 'react';
import { Animated, Platform, View } from 'react-native';
import { useApp } from '../store/AppContext';
import { r } from '../theme/tokens';
import type { DayEntry } from './types';
import { DayIcon, DayPet, WorldBackdrop } from './Look';

// The stop centres share the same 15%–85% range as Itinerary's touch area.
export default function NightRide({rows,position,motion,tall=false}:{
  rows:readonly DayEntry[];position:number;motion:boolean;tall?:boolean;
}) {
  const {palette:p,pet}=useApp();
  const [width,measure]=useState(0);
  const [progress]=useState(()=>new Animated.Value(position));
  const n=rows.length;
  const index=Math.round(position*Math.max(0,n-1));
  const many=(n-1)*42>width*.7;
  const size=pet==='off'?42:55;
  useEffect(()=>{
    if(!motion){ progress.setValue(position);return; }
    const slide=Animated.timing(progress,{toValue:position,duration:150,useNativeDriver:Platform.OS!=='web'});
    slide.start();
    return ()=>slide.stop();
  },[progress,position,motion]);
  if(!n)return null;
  const distance=width*.7;
  const stops=many?[0,n-1]:rows.map((_,i)=>i);
  const x=(i:number)=>n===1?distance/2:distance*i/(n-1);
  const shift=progress.interpolate({inputRange:[0,1],outputRange:[0,distance]});
  return <View pointerEvents="none" onLayout={e=>measure(e.nativeEvent.layout.width)}
      style={{height:tall?103:88,borderRadius:r(p,15),backgroundColor:p.cardAlt,overflow:'hidden'}}>
    <WorldBackdrop/>
    {width>0&&<View style={{position:'absolute',bottom:15,left:'15%',right:'15%',height:4}}>
      <View style={{height:3,borderRadius:2,backgroundColor:p.textSecondary,opacity:0.44}}/>
      <View style={{position:'absolute',height:3,borderRadius:2,width:distance*position,backgroundColor:p.primary}}/>
      {stops.map(i=><View key={i} style={{position:'absolute',left:x(i),bottom:0}}>
        <View style={{position:'absolute',bottom:-3,left:-5,width:10,height:10,borderRadius:5,
          backgroundColor:i<=index?p.primary:p.card,borderWidth:1.5,borderColor:i<=index?p.primary:p.textSecondary}}/>
        {i!==index&&(!many||Math.abs(x(i)-x(index))>52)&&
          <View style={{position:'absolute',bottom:14,left:-15,opacity:i<index?1:0.8}}><DayIcon size={30} row={rows[i]}/></View>}
      </View>)}
      <Animated.View style={{position:'absolute',left:-size/2,bottom:12,transform:[{translateX:shift}]}}>
        {pet==='off'?<DayIcon row={rows[index]} size={size}/>:<DayPet size={size}/>}
      </Animated.View>
    </View>}
  </View>;
}
