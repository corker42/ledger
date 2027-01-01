import { label as displayLabel } from '../i18n';
// 自绘图表（react-native-svg）。不依赖第三方图表库，样式完全可控。
import React from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Stop,
  Line as SvgLine,
} from 'react-native-svg';
import { themeMotion } from '../theme/motion';
import { useApp, usePalette } from '../store/AppContext';
import { useMotion } from '../hooks/useMotion';
import { radius, typography } from '../theme/tokens';
import { formatMoney } from '../utils/format';

/* ---------------- 环形图 ---------------- */

export interface DonutSlice {
  key: string;
  value: number;
  color: string;
}

export function DonutChart({
  slices,
  size = 180,
  thickness = 26,
  center,
  onBack,
  onSelect,
  selectedKey,
  transitionKey,
  direction = 'in',
}: {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
  center?: React.ReactNode;
  onBack?: () => void;
  onSelect?: (key: string) => void;
  selectedKey?: string | null;
  transitionKey?: string;
  direction?: 'in' | 'out';
}) {
  const p = usePalette();
  const motion = useMotion();
  const spec = themeMotion[useApp().themeId];
  const reveal = React.useRef(new Animated.Value(1)).current;
  React.useEffect(() => {
    if (!motion || !transitionKey) {
      reveal.setValue(1);
      return;
    }
    reveal.setValue(0);
    const entry = Animated.timing(reveal, {
      toValue: 1, duration: spec.digits, easing: spec.easing, useNativeDriver: true,
    });
    entry.start();
    return () => entry.stop();
  }, [transitionKey, motion, reveal, spec]);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = (size - thickness) / 2 - (onSelect ? 3 : 0);
  const c = 2 * Math.PI * r;

  let offset = 0;
  const arcs = slices.map((s) => {
    const len = total > 0 ? (s.value / total) * c : 0;
    const arc = { ...s, len, offset };
    offset += len;
    return arc;
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={{
        opacity: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1], extrapolate: 'clamp' }),
        transform: [
          { translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [direction === 'in' ? 12 : -12, 0] }) },
          { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [direction === 'in' ? 0.92 : 1.06, 1] }) },
        ],
      }}>
      <Svg width={size} height={size}>
        <G>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={p.cardAlt}
            strokeWidth={thickness}
            fill="none"
          />
          {arcs.map((a) => {
            if (a.len <= 0) return null;
            const selected = selectedKey === a.key;
            const gap = onSelect && arcs.length > 1 ? Math.min(2, a.len * 0.12) : 0;
            return (
              <Circle
                key={a.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                stroke={a.color}
                strokeWidth={selected ? thickness + 6 : thickness}
                opacity={selectedKey && !selected ? 0.48 : 1}
                strokeDasharray={a.len < c ? [a.len - gap, c - a.len + gap] : undefined}
                strokeDashoffset={-a.offset - gap / 2}
                fill="none"
                strokeLinecap="butt"
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
          })}
        </G>
      </Svg>
      </Animated.View>
      {/* 透明触摸层和绘制共用弧长。从正上方顺时针计算，避免多个 SVG 圆的矩形热区互相遮挡。 */}
      {onSelect && (
        <Pressable accessible={false} style={{ position: 'absolute', width: size, height: size }}
          onPress={({ nativeEvent: { locationX, locationY } }) => {
            const x = locationX - size / 2;
            const y = locationY - size / 2;
            const distance = Math.hypot(x, y);
            if (distance < r - thickness / 2 - 4) {
              onBack?.();
              return;
            }
            if (distance > size / 2 || total <= 0) return;
            const angle = Math.atan2(x, -y);
            const position = (angle < 0 ? angle + 2 * Math.PI : angle) * r;
            const arc = arcs.find(a => position < a.offset + a.len);
            if (arc) onSelect(arc.key);
          }}
        />
      )}
      <View pointerEvents="none" style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }}>
        {center}
      </View>
    </View>
  );
}

/* ---------------- 柱状图（每日/每月） ---------------- */

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  secondary?: number;
}

export function BarChart({
  data,
  color,
  secondaryColor,
  height = 160,
  selectedKey,
  onSelect,
  showLabels = true,
  labelEvery = 5,
}: {
  data: BarDatum[];
  color: string;
  secondaryColor?: string;
  height?: number;
  selectedKey?: string | null;
  onSelect?: (key: string) => void;
  showLabels?: boolean;
  labelEvery?: number;
}) {
  const p = usePalette();
  const motion = useMotion();
  const spec = themeMotion[useApp().themeId];
  const glow = React.useRef(new Animated.Value(1)).current;
  React.useEffect(() => {
    if (!motion || !selectedKey) { glow.setValue(1); return; }
    glow.setValue(0);
    const focus = Animated.timing(glow, {
      toValue: 1, duration: spec.digits, easing: spec.easing, useNativeDriver: true, isInteraction: false,
    });
    focus.start();
    return () => focus.stop();
  }, [selectedKey, motion, glow, spec]);
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.secondary ?? 0)));
  const plotH = height - (showLabels ? 22 : 0);

  return (
    <View style={{ height }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: plotH, gap: 2 }}>
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 3 : 0, (d.value / max) * plotH);
          const h2 = d.secondary != null ? Math.max(d.secondary > 0 ? 3 : 0, (d.secondary / max) * plotH) : 0;
          const selected = selectedKey === d.key;
          return (
            <Pressable
              key={d.key}
              accessibilityRole="button" accessibilityLabel={d.key} accessibilityState={{ selected }}
              onPress={() => onSelect?.(d.key)}
              style={{ flex: 1, height: plotH, justifyContent: 'flex-end', alignItems: 'center' }}
            >
              {selected && (
                <Animated.View pointerEvents="none" style={{ position: 'absolute', width: '100%', height: plotH,
                  borderRadius: 3, backgroundColor: color,
                  opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.13] }) }} />
              )}
              <Animated.View
                style={{
                  opacity: selected ? glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1], extrapolate: 'clamp' }) : selectedKey ? 0.52 : 1,
                  width: '100%',
                  flexDirection: 'row',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  gap: 1,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    height: h,
                    borderTopLeftRadius: 3,
                    borderTopRightRadius: 3,
                    backgroundColor: selected ? color : `${color}CC`,
                  }}
                />
                {secondaryColor && d.secondary != null ? (
                  <View
                    style={{
                      flex: 1,
                      height: h2,
                      borderTopLeftRadius: 3,
                      borderTopRightRadius: 3,
                      backgroundColor: `${secondaryColor}99`,
                    }}
                  />
                ) : null}
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
      {showLabels ? (
        <View style={{ height: 22, justifyContent: 'center' }}>
          {data.map((d, i) => (
            i % labelEvery === 0 && (
              <Text key={d.key} numberOfLines={1} adjustsFontSizeToFit style={{
                ...typography.micro, color: p.textTertiary, position: 'absolute', textAlign: 'center',
                width: labelEvery === 1 ? `${100 / data.length}%` : 24,
                left: `${100 * (i + (labelEvery === 1 ? 0 : 0.5)) / data.length}%`,
                marginLeft: labelEvery === 1 ? 0 : -12,
              }}>{d.label}</Text>
            )
          ))}
        </View>
      ) : null}
    </View>
  );
}

/* ---------------- 折线/面积图 ---------------- */

export interface LinePoint {
  key: string;
  label: string;
  value: number;
}

export function AreaChart({
  points,
  color,
  height = 160,
  width,
  onSelect,
  selectedKey,
}: {
  points: LinePoint[];
  color: string;
  height?: number;
  width: number;
  onSelect?: (key: string) => void;
  selectedKey?: string | null;
}) {
  const p = usePalette();
  const padTop = 10;
  const padBottom = 22;
  const plotH = height - padTop - padBottom;
  const max = Math.max(1, ...points.map((pt) => pt.value));
  const n = points.length;
  const stepX = n > 1 ? width / (n - 1) : width;

  const coords = points.map((pt, i) => ({
    x: n > 1 ? i * stepX : width / 2,
    y: padTop + plotH - (pt.value / max) * plotH,
  }));

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(2)},${c.y.toFixed(2)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(2)},${(padTop + plotH).toFixed(2)} L${coords[0].x.toFixed(2)},${(padTop + plotH).toFixed(2)} Z`
      : '';

  const selectedIndex = selectedKey ? points.findIndex((pt) => pt.key === selectedKey) : -1;

  return (
    <View style={{ height }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color} stopOpacity={0.0} />
          </LinearGradient>
        </Defs>
        {[0, 0.5, 1].map((t) => (
          <SvgLine
            key={t}
            x1={0}
            x2={width}
            y1={padTop + plotH * t}
            y2={padTop + plotH * t}
            stroke={p.divider}
            strokeWidth={1}
          />
        ))}
        {areaPath ? <Path d={areaPath} fill="url(#areaGrad)" /> : null}
        {linePath ? (
          <Path d={linePath} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
        ) : null}
        {selectedIndex >= 0 && coords[selectedIndex] ? (
          <>
            <SvgLine
              x1={coords[selectedIndex].x}
              x2={coords[selectedIndex].x}
              y1={padTop}
              y2={padTop + plotH}
              stroke={p.border}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <Circle
              cx={coords[selectedIndex].x}
              cy={coords[selectedIndex].y}
              r={5}
              fill={p.card}
              stroke={color}
              strokeWidth={2.5}
            />
          </>
        ) : null}
      </Svg>
      {/* 透明触摸层：按 x 位置选择最近的点 */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height - padBottom, flexDirection: 'row' }}>
        {points.map((pt) => (
          <Pressable key={pt.key} style={{ flex: 1 }} onPress={() => onSelect?.(pt.key)} />
        ))}
      </View>
      {points.length > 1 ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            flexDirection: 'row',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ ...typography.micro, color: p.textTertiary }}>{points[0].label}</Text>
          <Text style={{ ...typography.micro, color: p.textTertiary }}>
            {points[points.length - 1].label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/* ---------------- 迷你趋势线 ---------------- */

export function Sparkline({
  values,
  color,
  width = 90,
  height = 28,
}: {
  values: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  if (values.length < 2) return <View style={{ width, height }} />;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const range = Math.max(1, max - min);
  const stepX = width / (values.length - 1);
  const path = values
    .map((v, i) => {
      const x = i * stepX;
      const y = height - 2 - ((v - min) / range) * (height - 4);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <Svg width={width} height={height}>
      <Path d={path} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" />
    </Svg>
  );
}

/* ---------------- 排行条 ---------------- */

export function RankBar({
  items,
  onPress,
}: {
  items: {
    key: string;
    name: string;
    amount: number;
    ratio: number;
    color: string;
    icon?: string;
    hint?: string;
  }[];
  onPress?: (key: string) => void;
}) {
  const { palette: p, hideAmount } = useApp();
  return (
    <View style={{ gap: onPress ? 3 : 14 }}>
      {items.map((it) => (
        <Pressable
          key={it.key}
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityHint={it.hint}
          onPress={() => onPress?.(it.key)}
          style={({ pressed }) => ({
            opacity: pressed ? 0.7 : 1, gap: 6, minHeight: onPress ? 48 : undefined, justifyContent: 'center',
          })}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: it.color,
              }}
            />
            <Text style={{ ...typography.body, color: p.text, flex: 1 }} numberOfLines={1}>
              {displayLabel(it.name)}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...typography.bodyStrong, color: p.text, maxWidth: '44%', fontVariant: ['tabular-nums'] }}>
              {hideAmount ? '****' : formatMoney(it.amount)}
            </Text>
            <Text
              style={{
                ...typography.caption,
                color: p.textTertiary,
                width: 52,
                textAlign: 'right',
              }}
            >
              {(it.ratio * 100).toFixed(1)}%
            </Text>
            {onPress && <Text style={{ fontSize: 20, color: p.textSecondary }}>›</Text>}
          </View>
          <View
            style={{
              height: 6,
              borderRadius: radius.sm,
              backgroundColor: p.cardAlt,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${Math.min(100, it.ratio * 100)}%`,
                height: '100%',
                borderRadius: radius.sm,
                backgroundColor: it.color,
              }}
            />
          </View>
        </Pressable>
      ))}
    </View>
  );
}
