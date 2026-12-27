import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../store/AppContext';
import { t } from '../i18n';
import { useMotion } from '../hooks/useMotion';
import { useQuery } from '../hooks/useQuery';
import { dailyStats } from '../repo/transactions';
import { getSetting, setSetting } from '../repo/settings';
import { monthStart, monthEnd, todayStr } from '../utils/format';
import { litDates } from '../utils/holiday';
import { village } from '../theme/illustrations';
import { Button, Icon, Sheet } from './ui';

const snow = Array.from({ length: 24 }, (_, i) => ({
  x: (i * 37 + 14) % 100, y: (i * 71) % 156, size: i % 3 + 1.2,
}));

/** Two copies spaced by one complete travel distance make the loop seamless. */
function Snowfall() {
  const { palette: p } = useApp();
  const shift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(shift, {
      toValue: 156, duration: 9200, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    loop.start();
    return () => loop.stop();
  }, [shift]);
  return <Animated.View style={{ ...StyleSheet.absoluteFill, transform: [{ translateY: shift }] }}>
    {[-156, 0, 156].map(offset => snow.map(({ x, y, size }, i) =>
      <View key={offset + i} style={{ position: 'absolute', top: offset + y, left: `${x}%`, width: size, height: size,
        borderRadius: 3, backgroundColor: p.text, opacity: x < 50 ? 0.22 : 0.63 }} />
    ))}
  </Animated.View>;
}

export function WinterSky() {
  const { palette: p, pet } = useApp();
  const animate = useMotion();
  const focused = useIsFocused();
  return <View pointerEvents="none" style={{ ...StyleSheet.absoluteFill, overflow: 'hidden' }}>
    <Image source={village} resizeMode="stretch" fadeDuration={0}
      style={{ width: '100%', height: '100%', position: 'absolute' }} />
    {animate && focused && pet !== 'off' && <Snowfall />}
    <LinearGradient colors={[p.bg, p.bg + '00', p.bg + '00', p.bg]}
      locations={[0, 0.22, 0.85, 1]} style={StyleSheet.absoluteFill} />
  </View>;
}

const goal = 7;
function Lights({ count, large = false }: { count: number; large?: boolean }) {
  const { palette: p } = useApp();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: large ? 10 : 5 }}>
    {Array.from({ length: goal }, (_, i) => (
      <Icon key={i} name={i < count ? 'star' : 'star-outline'} size={large ? 26 : 14}
        color={i < count ? p.primary : p.textTertiary} />
    ))}
  </View>;
}

export function WinterLights() {
  const { ledgerId, month, palette: p, refresh } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = todayStr();
  const key = `review:${ledgerId ?? 0}:${month}` as const;
  const q = useQuery(async () => {
    const [daily, reviewed] = await Promise.all([
      dailyStats({ ledgerId, start: monthStart(month), end: monthEnd(month) }),
      getSetting(key),
    ]);
    return { key, reviewed, dates: litDates(daily.map(d => d.date), reviewed, month, today) };
  }, [key, today], ledgerId !== null);
  const data = q.data?.key === key ? q.data : undefined;
  const count = data?.dates.length ?? 0;
  const lit = data?.dates.includes(today);
  const complete = count >= goal;
  async function review() {
    if (!data || busy || lit || !today.startsWith(month) || todayStr() !== today) return;
    setBusy(true);
    try {
      await setSetting(key, [data.reviewed, today].filter(Boolean).join(','));
      refresh();
      setOpen(false);
    } catch {
      Alert.alert(t('未能保存打卡','Could not save check-in'), t('请稍后再试。','Try again later.'));
    } finally { setBusy(false); }
  }
  return <>
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t(`圣诞集星，已点亮${count}天`,`Christmas stars, ${count} days logged`)}
      style={{ flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 7, minHeight: 36 }}>
      <Lights count={count} />
      <Text style={{ fontSize: 12, color: p.primary }}>{!data ? '…' : complete ? t('集满啦','All lit!') : count + ' / 7'}</Text>
      <Icon name="chevron-forward" size={12} color={p.primary} />
    </Pressable>
    <Sheet title={t('圣诞集星','Christmas stars')} visible={open} onClose={() => setOpen(false)} closeLabel={t('关闭','Close')}>
      <View style={{ padding: 22, alignItems: 'center', gap: 18 }}>
        <Lights count={count} large />
        <Text style={{ fontSize: 20, color: p.text, fontWeight: '700' }}>
          {complete ? t('七颗星都亮了！','All seven stars are lit!') : t(`这个月已点亮 ${count} 天`,`Days logged this month · ${count}`)}
        </Text>
        <Text style={{ fontSize: 14, color: p.textSecondary, lineHeight: 23 }}>
          {t('每个有已入账流水的日期点亮一颗星，每天最多一颗。没有花钱也可以核对账本打卡，打卡不会新增流水。每月重新集星。','Light one star for each day with a posted entry. On days with no spending, check in by reviewing your ledger. This adds no entry. Stars reset monthly.')}
        </Text>
        {q.error ? <Button title={t('重新加载','Reload')} onPress={q.reload} /> :
          today.startsWith(month) && <Button title={lit ? t('今天的星星已点亮','Checked in today') : t('今天已核对，点亮一颗星','Mark today as reviewed')}
            icon="star" disabled={!data || lit || busy} onPress={review} style={{ width: '100%' }} />}
      </View>
    </Sheet>
  </>;
}
