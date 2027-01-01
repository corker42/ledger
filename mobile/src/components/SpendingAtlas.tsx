import { t, label } from '../i18n';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useApp } from '../store/AppContext';
import { Icon } from './ui';

type Marker = { name: string; amount: number; count: number };

// Fixed positions describe spend ranks. Coordinates are deliberately not inferred from a place label.
const layouts = [
  [], [[50,47]], [[26,56],[73,36]],
  [[24,57],[56,25],[78,67]], [[24,26],[74,26],[24,73],[74,73]],
];
const blocks = Array.from({length: 27},(_,i) => ({
  x: (i%9)*48 - 38, y: Math.floor(i/9)*76 - 21,
  height: 37 + ((i*11)%15), width: 23 + ((i*7)%18),
}));

export default function SpendingAtlas({pins, select, money, demo}: {
  demo: boolean;
  pins: Marker[]; select: (name:string)=>void; money:(amount:number)=>string;
}) {
  const {palette:p, hideAmount}=useApp();
  const coords = layouts[pins.length];
  const max = Math.max(1,...pins.map(v=>v.amount));
  return <View style={{gap:8}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
      <Icon name="layers-outline" color={p.primary} size={17}/>
      <Text style={{color:p.text,fontSize:16,fontWeight:'700',flex:1}}>{t('消费热区','Top places')}</Text>
      <Text style={{color:p.textSecondary,fontSize:12}}>{t('按金额排列 · 非地理位置','Ranked by spend · Schematic')}</Text>
    </View>
    <View style={{height:216,overflow:'hidden',borderRadius:22,backgroundColor:p.card,
      borderWidth:1,borderColor:p.border}}>
      <Svg width="100%" height="100%" viewBox="0 0 360 216" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="glow">
            <Stop offset="0" stopColor={p.primary} stopOpacity={0.50}/>
            <Stop offset="1" stopColor={p.primary} stopOpacity={0}/>
          </RadialGradient>
        </Defs>
        <G rotation={-16} origin="180,108">
          {blocks.map((box,i)=><Rect key={i} {...box} rx={4} fill={p.textSecondary} opacity={0.075}/>)}
          {[0,1,2,3,4,5,6,7].map(i=><Path key={i} d={'M'+(i*52-34)+' -60v320'}
            stroke={p.textSecondary} opacity={0.13} strokeWidth={1.2}/>)}
          {[0,1,2,3,4,5].map(i=><Path key={i} d={'M-80 '+(i*54-40)+'h520'}
            stroke={p.textSecondary} opacity={0.13} strokeWidth={1.2}/>)}
        </G>
        <Path d="M-24 119 C51 194 126 50 203 100 S307 164 390 96" stroke={p.transfer} strokeWidth={25} opacity={0.17} fill="none"/>
        <Path d="M-24 119 C51 194 126 50 203 100 S307 164 390 96" stroke={p.textSecondary} strokeWidth={1.4} strokeDasharray="3 6" opacity={0.48} fill="none"/>
        {pins.map((item,i)=>{
          const [x,y]=coords[i];
          const size=hideAmount?29:21+28*Math.sqrt(item.amount/max);
          return <G key={i} x={x*3.6} y={y*2.16-20}>
            <Circle r={size*1.5} fill="url(#glow)"/>
            <Circle r={size} stroke={p.primary} opacity={0.38} strokeDasharray="2 4" fill="none"/>
            <Circle r={size*0.68} stroke={p.primary} opacity={0.2} fill={p.primary}/>
          </G>;
        })}
      </Svg>
      {pins.map((item,i)=>{
        const [x,y]=coords[i];
        const displayName=demo?label(item.name):item.name;
        return <Pressable key={item.name} accessibilityRole="button"
          accessibilityLabel={t('回看'+item.name+item.count+'笔支出','Review '+displayName+', '+item.count+' entries')} onPress={()=>select(item.name)}
          style={({pressed})=>({position:'absolute',left:(x-22)+'%' as `${number}%`,width:'44%',height:94,
            top:y*2.16-47,alignItems:'center',justifyContent:'center',opacity:pressed?0.65:1})}>
          <View style={{borderRadius:24,backgroundColor:p.primary,padding:5,borderWidth:2,borderColor:p.card}}>
            <Icon name={i===0?'location':'pin'} size={17} color={p.onPrimary}/>
          </View>
          <View style={{paddingHorizontal:10,paddingVertical:5,marginTop:3,maxWidth:'100%',
            backgroundColor:p.bg,borderWidth:1,borderColor:p.border,borderRadius:13,alignItems:'center'}}>
            <Text numberOfLines={1} style={{fontWeight:'600',fontSize:12,color:p.text}}>{displayName}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{color:p.primary,fontSize:13,fontWeight:'700'}}>{money(item.amount)}</Text>
          </View>
        </Pressable>;
      })}
    </View>
  </View>;
}
