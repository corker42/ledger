import { t as tr, isEnglish } from '../i18n';
import { monthAbbr } from '../utils/monthAbbr';
// 月历网格：既是日期选择器，也是「日历视图」账目面板
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { useMotion } from '../hooks/useMotion';
import { themeMotion } from '../theme/motion';
import { useApp, usePalette } from '../store/AppContext';
import { radius, spacing, typography } from '../theme/tokens';
import {
  daysInMonth,
  formatMoneyCompact,
  pad2,
  parseDate,
  todayStr,
} from '../utils/format';

const WEEK_HEAD = ['一', '二', '三', '四', '五', '六', '日'];

// 有符号的位移进度。月份和格子先替换，入场只动新内容，连续切月不保留旧层。
const SLIDE_RANGE = 240;
function useMonthSlide(month: string) {
  const motion = useMotion();
  const spec = themeMotion[useApp().themeId];
  const previous = useRef(month);
  const clock = useRef(new Animated.Value(0)).current;
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = month;
    if (!motion || from === month) {
      clock.setValue(0);
      return;
    }
    clock.setValue(month > from ? SLIDE_RANGE : -SLIDE_RANGE);
    const slide = Animated.timing(clock, {
      toValue: 0, duration: spec.digits + 60, easing: spec.easing, useNativeDriver: true, isInteraction: false,
    });
    slide.start();
    return () => slide.stop();
  }, [clock, month, motion, spec]);
  return { motion, clock, spec };
}

function slideStyle(clock: Animated.Value, distance: number) {
  const start = SLIDE_RANGE - distance * 16;
  const middle = start - 80;
  const end = start - 156;
  const inputRange = [-start, -middle, -end, end, middle, start];
  return {
    opacity: clock.interpolate({ inputRange, outputRange: [0.6, 0.94, 1, 1, 0.94, 0.6], extrapolate: 'clamp' }),
    transform: [{ translateX: clock.interpolate({ inputRange, outputRange: [-9, -2, 0, 0, 2, 9], extrapolate: 'clamp' }) }],
  };
}

export interface CalendarProps {
  month: string; // YYYY-MM
  selected?: string | null;
  onSelect?: (date: string) => void;
  /** 每日金额，用于在格子下方显示 */
  amounts?: Record<string, { expense: number; income: number }>;
  showAmounts?: boolean;
}

export function CalendarGrid({
  month,
  selected,
  onSelect,
  amounts,
  showAmounts = true,
}: CalendarProps) {
  const p = usePalette();
  const today = todayStr();
  const { motion, clock, spec } = useMonthSlide(month);
  const pulse = useRef(new Animated.Value(1)).current;
  const lastSelected = useRef(selected);
  useLayoutEffect(() => {
    const changed = lastSelected.current !== selected;
    lastSelected.current = selected;
    if (!motion || !changed || !selected) {
      pulse.setValue(1);
      return;
    }
    pulse.setValue(1 - spec.press * 2);
    const pop = Animated.timing(pulse, {
      toValue: 1, duration: spec.digits, easing: spec.easing, useNativeDriver: true, isInteraction: false,
    });
    pop.start();
    return () => pop.stop();
  }, [motion, selected, pulse, spec]);

  const cells = useMemo(() => {
    const total = daysInMonth(month);
    const first = parseDate(`${month}-01`);
    const lead = (first.getDay() + 6) % 7; // 周一 = 0
    const out: ({ day: number; date: string } | null)[] = [];
    for (let i = 0; i < lead; i++) out.push(null);
    for (let d = 1; d <= total; d++) {
      out.push({ day: d, date: `${month}-${pad2(d)}` });
    }
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [month]);

  const anchor = Math.max(0, Math.floor(cells.findIndex(c => c?.date === (selected ?? today)) / 7));
  const rows = useMemo(() => Array.from({ length: cells.length / 7 }, (_, row) => ({
    days: cells.slice(row * 7, row * 7 + 7),
    slide: slideStyle(clock, Math.abs(row - anchor)),
  })), [cells, clock, anchor]);

  return (
    <View>
      <View style={{ flexDirection: 'row', marginBottom: 6 }}>
        {(isEnglish() ? ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'] : WEEK_HEAD).map((w) => (
          <View key={w} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ ...typography.micro, color: p.textTertiary }}>{w}</Text>
          </View>
        ))}
      </View>
      {rows.map(({ days, slide }, row) => (
        <Animated.View key={row} style={[{ flexDirection: 'row' }, motion && slide]}>
          {days.map((c, i) => {
            if (!c) {
              return <View key={`empty-${i}`} style={{ width: `${100 / 7}%`, height: 54 }} />;
            }
            const isSelected = selected === c.date;
            const isToday = today === c.date;
            const amt = amounts?.[c.date];
            const hasExpense = (amt?.expense ?? 0) > 0;
            const hasIncome = (amt?.income ?? 0) > 0;
            return (
              <Pressable
                key={c.date}
                onPress={() => onSelect?.(c.date)}
                style={({ pressed }) => ({
                  width: `${100 / 7}%`,
                  height: 54,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Animated.View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isSelected ? p.primary : 'transparent',
                    transform: isSelected && motion ? [{ scale: pulse }] : undefined,
                  }}
                >
                  <Text
                    style={{
                      ...typography.body,
                      fontWeight: isToday || isSelected ? '700' : '400',
                      color: isSelected ? p.onPrimary : isToday ? p.primary : p.text,
                    }}
                  >
                    {c.day}
                  </Text>
                </Animated.View>
                {showAmounts && (hasExpense || hasIncome) ? (
                  <Text
                    numberOfLines={1}
                    style={{
                      ...typography.micro,
                      fontSize: 9,
                      marginTop: 1,
                      color: hasExpense ? p.expense : p.income,
                    }}
                  >
                    {formatMoneyCompact(hasExpense ? -amt!.expense : amt!.income)}
                  </Text>
                ) : (
                  <View style={{ height: 12 }} />
                )}
              </Pressable>
            );
          })}
        </Animated.View>
      ))}
    </View>
  );
}

/** 月份切换头 */
export function MonthHeader({
  month,
  onPrev,
  onNext,
  onToday,
  right,
}: {
  month: string;
  onPrev: () => void;
  onNext: () => void;
  onToday?: () => void;
  right?: React.ReactNode;
}) {
  const p = usePalette();
  const [y, m] = month.split('-');
  const { motion, clock } = useMonthSlide(month);
  const slide = useMemo(() => slideStyle(clock, 0), [clock]);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Pressable onPress={onPrev} hitSlop={10} style={{ padding: 4 }}>
          <Text style={{ ...typography.title, color: p.textTertiary }}>‹</Text>
        </Pressable>
        <Animated.Text style={[{ ...typography.title, color: p.text }, motion && slide]}>
          {tr(`${Number(y)}年${Number(m)}月`,monthAbbr(Number(m))+' '+y)}
        </Animated.Text>
        <Pressable onPress={onNext} hitSlop={10} style={{ padding: 4 }}>
          <Text style={{ ...typography.title, color: p.textTertiary }}>›</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {onToday ? (
          <Pressable
            onPress={onToday}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: radius.pill,
              backgroundColor: p.cardAlt,
            }}
          >
            <Text style={{ ...typography.caption, color: p.textSecondary }}>{tr("本月", "This month")}</Text>
          </Pressable>
        ) : null}
        {right}
      </View>
    </View>
  );
}
