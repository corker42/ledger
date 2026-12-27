import { t, label } from '../i18n';
import { companionLabel } from '../utils/companionLabels';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useApp } from '../store/AppContext';
import { useMotion } from '../hooks/useMotion';
import { WORLDS, worldIndex } from '../theme/tokens';
import { petImage } from '../theme/illustrations';
import { Icon, IconCircle } from './ui';
import { useQuery } from '../hooks/useQuery';
import { readMemento, type Memento } from '../repo/companionBook';
import { classifyMove, reply, takeGoal, type Reaction, type TouchState } from './pet/behavior';
import { rigs } from './pet/rigs';
import { createMotion } from './pet/motion';
import { Puppet } from './pet/Puppet';

/** 当前主题的原画纪念章。只在佩戴时轻弹一次，之后保持静止。 */
export function Keepsake({item, size, animate=false}: {item:Memento; size:number; animate?:boolean}) {
  const {palette:p} = useApp();
  const [scale] = useState(() => new Animated.Value(animate ? 0.72 : 1));
  useEffect(()=>{
    if (!animate) {
      scale.setValue(1);
      return;
    }
    const spring = Animated.spring(scale,{toValue:1,stiffness:280,damping:15,mass:0.6,useNativeDriver:true});
    spring.start();
    return ()=>spring.stop();
  },[scale,animate]);
  return <Animated.View pointerEvents="none" style={{width:size,height:size,borderRadius:size/2,
    alignItems:'center',justifyContent:'center',backgroundColor:p.card,borderWidth:1.5,borderColor:p.primary,
    transform:[{scale}]}}>
    <View style={{width:size-6,height:size-6,borderRadius:size/2,backgroundColor:p.primarySoft,
      alignItems:'center',justifyContent:'center'}}>
      <IconCircle name={item.icon} color={p.primary} size={size-8}/>
    </View>
    <Icon name="sparkles" size={Math.round(size*0.32)} color={p.primary}
      style={{position:'absolute',right:-2,top:-3}}/>
  </Animated.View>;
}

type CompanionProps = {
  size: number;
  saved: number;
  suspended?: boolean;
  budgetMet?: boolean;
};

export function Companion({ size, saved, suspended, budgetMet }: CompanionProps) {
  const { pet, themeId, palette: p, ledgerId } = useApp();
  const index = worldIndex(pet === 'off' ? themeId : pet);
  const { id, pet: name } = WORLDS[index];
  const motion = useMemo(() => createMotion(rigs[id]), [id]);
  const visible = useIsFocused() && !suspended && pet !== 'off';
  const animate = useMotion() && visible;
  const pin = useQuery(async () => ({
    ledgerId, item:ledgerId ? await readMemento(ledgerId) : null,
  }),[ledgerId],pet!=='off');
  const badge = !pin.error && pin.data?.ledgerId===ledgerId ? pin.data.item : null;
  const [message, setMessage] = useState<{ text: string; action: Reaction } | null>(null);
  const hideAt = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const touch = useRef<{ x: number; y: number; state: TouchState }>({ x: 0, y: 0, state: 'waiting' });
  const lastTap = useRef(0);
  const lastSave = useRef(saved);
  const acknowledged = useRef(false);

  useEffect(() => {
    if (animate) return motion.start();
  }, [motion, animate]);

  useEffect(() => {
    setMessage(null);
    lastTap.current = 0;
    return () => clearTimeout(hideAt.current);
  }, [id, visible]);

  const respond = useCallback((action: Reaction) => {
    clearTimeout(hideAt.current);
    setMessage({ action, text: reply(id, action, new Date().getHours()) });
    if (animate) motion.play(action);
    hideAt.current = setTimeout(() => setMessage(null), 2100);
  }, [id, animate, motion]);

  useEffect(() => {
    if (pet === 'off') {
      lastSave.current = saved;
      takeGoal();
      return;
    }
    if (!visible) return;
    const added = saved > lastSave.current;
    lastSave.current = saved;
    if (takeGoal()) respond('goal');
    else if (added) respond('saved');
  }, [pet, saved, visible, respond]);

  if (pet === 'off') return null;

  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={badge ? label(name)+' · '+companionLabel(badge.title) : label(name)}
    accessibilityHint={t('点一下打招呼，横向抚摸或长按抱一抱','Tap to say hello, swipe sideways to pet, or hold to hug.')}
    accessibilityActions={[{ name: 'stroke', label: t('摸一摸','Pet') }, { name: 'hold', label: t('抱一抱','Hug') }]}
    onAccessibilityAction={({ nativeEvent }) => {
      if (nativeEvent.actionName === 'stroke' || nativeEvent.actionName === 'hold') respond(nativeEvent.actionName);
    }}
    style={{ width: size, height: size }}
    disabled={!visible}
    delayLongPress={540}
    onPressIn={({ nativeEvent: e }) => {
      touch.current = { x: e.pageX, y: e.pageY, state: 'waiting' };
    }}
    onPressMove={({ nativeEvent: e }) => {
      const start = touch.current;
      if (start.state !== 'waiting') return;
      start.state = classifyMove(e.pageX - start.x, e.pageY - start.y);
      if (start.state === 'stroke') respond('stroke');
    }}
    onLongPress={() => {
      if (touch.current.state !== 'waiting') return;
      touch.current.state = 'hold';
      respond('hold');
    }}
    onPress={() => {
      if (touch.current.state !== 'waiting') return;
      const now = Date.now();
      if (budgetMet && !acknowledged.current) {
        respond('budget');
        acknowledged.current = true;
      } else respond(now - lastTap.current < 1500 ? 'again' : 'tap');
      lastTap.current = now;
    }}>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {badge && !message && <View style={{position:'absolute',top:-7,right:-4}}>
        <Keepsake key={badge.id} item={badge} size={Math.min(34,Math.round(size*0.22))} animate={animate}/>
      </View>}
      {animate ? <Puppet id={id} size={size} pose={motion.pose}/> :
        <Image source={petImage(index)} fadeDuration={0} style={{ width: size, height: size }}/>}
      {message && <View accessibilityLiveRegion="polite" style={{
        position: 'absolute', bottom: size + 1, alignSelf: 'center', maxWidth: size,
        backgroundColor: p.card, borderColor: p.border, borderWidth: 1, borderRadius: 15,
        paddingVertical: 5, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 4,
      }}>
        <Icon size={14} color={p.primary} name={message.action === 'saved' ? 'checkmark-circle' :
          message.action === 'hold' || message.action === 'stroke' ? 'heart' : 'sparkles'}/>
        <Text style={{ flexShrink: 1, color: p.text, fontSize: 12, fontWeight: '600' }}
          numberOfLines={1} adjustsFontSizeToFit>{companionLabel(message.text)}</Text>
      </View>}
    </View>
  </Pressable>;
}
