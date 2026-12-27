import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useApp } from '../store/AppContext';
import { WORLDS, worldIndex } from '../theme/tokens';
import { illustration } from '../theme/illustrations';

const tabs = ['home','list','stats','mine'] as const;

export function TabStrip({state, navigation}: BottomTabBarProps) {
  const {themeId, palette:p}=useApp();
  const i=worldIndex(themeId);
  return <View style={{backgroundColor:p.bg,paddingHorizontal:12,paddingVertical:6}}>
    <View style={{flexDirection:'row',borderRadius:WORLDS[i].radius,backgroundColor:p.card,borderColor:p.border,borderWidth:1,padding:4}}>
      {state.routes.map((route,k)=>{
        const active=state.index===k;
        return <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{selected:active}}
          onPress={()=>{
            const e=navigation.emit({type:'tabPress',target:route.key,canPreventDefault:true});
            if(!active&&!e.defaultPrevented) navigation.navigate(route.name);
          }}
          onLongPress={()=>navigation.emit({type:'tabLongPress',target:route.key})}
          style={({pressed})=>({flex:1,alignItems:'center',paddingVertical:5,borderRadius:Math.max(6,WORLDS[i].radius-4),backgroundColor:active||pressed?p.primarySoft:'transparent'})}>
          <Image fadeDuration={0} source={illustration(i,tabs[k])} style={{width:28,height:28,opacity:active?1:0.8}}/>
          <Text style={{fontSize:11,marginTop:2,color:active?p.primary:p.textSecondary,fontWeight:active?'700':'500'}}>{['首页','账单','报表','我的'][k]}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}
