import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { themeMotion } from '../theme/motion';
import { useApp, usePalette } from '../store/AppContext';
import { t } from '../i18n';
import { formatMoney } from '../utils/format';
import { budgetLevel } from '../utils/lightLevel';
import { spacing, typography, type Palette } from '../theme/tokens';
import { LightTube } from './LightTube';
import { Icon } from './ui';

interface Display {
  hidden: boolean;
  motion: boolean;
}

interface Totals {
  spent: number;
  available: number;
}

interface Category extends Totals {
  id: number;
  title: string;
  color: string;
  icon: string;
}

const money = (cents: number, hidden: boolean) => hidden ? '••••' : formatMoney(cents, { symbol: true });
function signal(p: Palette, tone: ReturnType<typeof budgetLevel>['tone'], base: string) {
  if (tone === 'neutral') return p.textSecondary;
  if (tone === 'over') return p.danger;
  if (tone === 'near' || tone === 'full') return p.warning;
  return base;
}

function remainingLabel(tone: ReturnType<typeof budgetLevel>['tone']) {
  if (tone === 'over') return t('已超支', 'Over budget');
  if (tone === 'full') return t('已用完', 'Fully used');
  return t('剩余可花', 'Left to spend');
}

export function BudgetSummary({ spent, available, dailyAllowance, hidden, motion }: Display & Totals & { dailyAllowance: number }) {
  const p = usePalette();
  const { ratio, percent, tone } = budgetLevel(spent, available, hidden);
  const color = signal(p, tone, p.primary);
  const caption = { ...typography.caption, color: p.textSecondary };
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
    <LightTube width={62} height={112} icon={tone === 'over' ? 'alert-circle-outline' : 'wallet-outline'}
      ratio={ratio} color={color} motion={motion}/>
    <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 5, flexWrap: 'wrap' }}>
        <Text style={{ ...caption, color: tone === 'over' ? p.danger : p.textSecondary }}>
          {remainingLabel(tone)}
        </Text>
        {!hidden && <Text style={caption}>{t('已用 ', 'Used ')}{percent}</Text>}
      </View>
      <Text style={{ ...typography.title, color: tone === 'over' ? p.danger : p.text, fontVariant: ['tabular-nums'] }}>
        {money(Math.abs(available-spent), hidden)}
      </Text>
      <Text style={caption}>{t('已花 ', 'Spent ')}{money(spent, hidden)} / {money(available, hidden)}</Text>
      <Text style={caption}>{t('日均可用 ', 'Per day ')}{money(dailyAllowance, hidden)}</Text>
    </View>
  </View>;
}

type LightsProps = Display & {
  items: Category[];
  onEdit?: (id: number) => void;
  onDelete?: (id: number) => void;
};

export function BudgetLights({ items, hidden, motion, onEdit, onDelete }: LightsProps) {
  const { stagger } = themeMotion[useApp().themeId];
  const p = usePalette();
  const [picked, pick] = useState<number>();
  const [width, measure] = useState(0);
  const current = items.find(item => item.id === picked) ?? items[0];
  if (!current) return null;
  const { tone } = budgetLevel(current.spent, current.available, hidden);
  const gap = 8;
  const cell = Math.min(76, Math.max(49, Math.floor(((width || 312) + gap) / Math.min(5, items.length)) - gap));
  const label = { ...typography.caption, color: p.textSecondary };
  return <View onLayout={e => measure(e.nativeEvent.layout.width)} style={{ gap: spacing.md }}>
    <ScrollView horizontal showsHorizontalScrollIndicator={items.length * (cell+gap)-gap > width}
      contentContainerStyle={{ gap, flexGrow: 1, justifyContent: 'center', paddingBottom: 5 }}>
      {items.map((item, index) => {
        const state = budgetLevel(item.spent, item.available, hidden);
        const active = current.id === item.id;
        const color = signal(p, state.tone, item.color);
        const status = hidden ? '' : (state.tone === 'over' ? t('，已超支，', ', over budget, ') : t('，已用 ', ', used ')) + state.percent;
        return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: active }}
          accessibilityLabel={item.title + status} onPress={() => pick(item.id)}
          onLongPress={onDelete ? () => onDelete(item.id) : undefined}
          style={({ pressed }) => ({ width: cell, gap: 5, alignItems: 'center', opacity: pressed ? .76 : 1 })}>
          <LightTube width={cell} height={134} ratio={state.ratio} color={color}
            icon={item.icon} motion={motion} selected={active} delay={Math.min(index, 5)*stagger}/>
          <Text numberOfLines={1} style={{...label, maxWidth: '100%', fontWeight: active ? '700' : '500',
            color: active ? p.text : p.textSecondary}}>{item.title.split(' › ').pop()}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{...label, maxWidth:'100%',
            fontVariant:['tabular-nums'], color: state.tone === 'over' ? p.danger : p.textSecondary}}>
            {state.percent}
          </Text>
          <View style={{ height: 3, width: 21, borderRadius: 2, backgroundColor: active ? p.primary : 'transparent' }}/>
        </Pressable>;
      })}
    </ScrollView>
    <View style={{ borderTopWidth: 1, borderColor: p.divider, paddingTop: 10, gap: 5 }}>
      <View style={{ flexDirection:'row', alignItems:'center', gap:8 }}>
        <Text style={{ ...typography.bodyStrong, flex:1, color:p.text }}>{current.title}</Text>
        {onEdit && <Pressable accessibilityRole="button" hitSlop={7} style={{ flexDirection:'row', alignItems:'center', gap:4, minHeight:32 }}
          onPress={() => onEdit(current.id)}>
          <Icon name="create-outline" size={16} color={p.primary}/>
          <Text style={{ ...label, color:p.primary }}>{t('修改预算', 'Edit budget')}</Text>
        </Pressable>}
      </View>
      <Text style={label}>{t('已花 ', 'Spent ')}{money(current.spent, hidden)} / {money(current.available, hidden)}</Text>
      <Text accessibilityLiveRegion="polite" style={{ ...typography.bodyStrong, color: tone === 'over' ? p.danger : p.text }}>
        {remainingLabel(tone)} {money(Math.abs(current.available-current.spent), hidden)}
      </Text>
    </View>
  </View>;
}
