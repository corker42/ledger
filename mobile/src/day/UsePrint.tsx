import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { usePalette } from '../store/AppContext';
import { DayIcon, SymbolIcon } from './Look';
import type { illustration } from './usage';

type Kind = ReturnType<typeof illustration>;

export function PurchaseArt({kind, size}: {kind: Kind; size: number}) {
  const p = usePalette();
  // The original icon sets have no headphones asset.
  if (kind === 'headphones') return <View style={{
    width:size, height:size, borderRadius:size / 2, backgroundColor:p.primarySoft,
    justifyContent:'center', alignItems:'center',
  }}>
    <SymbolIcon name="headset" size={Math.round(size*0.62)} color={p.primary}/>
  </View>;
  return <DayIcon name={kind} size={size}/>;
}

// Keep a completed set visible until the eleventh use. Values always come from actual usage days.
const visible = (n: number) => n > 0 ? (n - 1) % 10 + 1 : 0;

export default function UsePrint({kind, count, motion}: {kind:Kind; count:number; motion:boolean}) {
  const p = usePalette();
  const previous = useRef({kind, count});
  const start = count - visible(count) + 1;
  const [changed, setChanged] = useState(-1);
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const prev = previous.current;
    previous.current = {kind, count};
    if (!motion || prev.kind !== kind || Math.abs(count - prev.count) !== 1) {
      scale.setValue(1);
      return;
    }
    const adding = count > prev.count;
    setChanged(visible(Math.max(prev.count, count)) - 1);
    scale.setValue(adding ? 0.52 : 1.18);
    const punch = Animated.timing(scale, {
      toValue:1, duration:adding ? 235 : 170, easing:Easing.out(Easing.back(1.5)),
      useNativeDriver:Platform.OS !== 'web', isInteraction:false,
    });
    punch.start();
    return () => punch.stop();
  }, [count, kind, motion, scale]);

  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    accessibilityElementsHidden style={{flexDirection:'row', alignItems:'center', paddingVertical:4, gap:3}}>
    {count > 10 && <Text style={{fontVariant:['tabular-nums'],fontSize:12,color:p.textSecondary,marginRight:4}}>
      {start}–{start + 9}
    </Text>}
    {Array.from({length:10}, (_,i) => {
      const punched = i < visible(count);
      return <View key={i} style={{flex:1, alignItems:'center', marginLeft:i === 5 ? 6 : 0}}>
        <Animated.View style={{
          width:'100%', maxWidth:20, aspectRatio:1, borderRadius:20, alignItems:'center', justifyContent:'center',
          backgroundColor:punched ? p.primary : p.bg, borderWidth:1.5, borderColor:punched ? p.primary : p.border,
          transform:motion && changed === i ? [{scale}] : undefined,
        }}>
          {punched && <View style={{width:'36%', aspectRatio:1, borderRadius:10, backgroundColor:p.card}}/>}
        </Animated.View>
      </View>;
    })}
  </View>;
}
