// UI 基础组件。所有颜色走 usePalette()，不写死色值。
import { t } from '../i18n';
import { FruitMark } from './FruitMark';
import React from 'react';
import {
  Image,
  ActivityIndicator,
  Keyboard,
  useWindowDimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { usePalette } from '../store/AppContext';
import { useSheetAnimation } from '../hooks/useMotion';
import { radius, spacing, typography, r as scaleRadius, cardShadow } from '../theme/tokens';
import { formatMoney } from '../utils/format';
import { illustration } from '../theme/illustrations';
import { worldIndex } from '../theme/tokens';
import { useApp } from '../store/AppContext';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/* ---------------- 布局 ---------------- */

export function Screen({
  children,
  edges = ['top'],
  style,
}: {
  children: React.ReactNode;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: p.bg }, style]}>
      {children}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  onPress,
  padded = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  padded?: boolean;
}) {
  const p = usePalette();
  const body = (
    <View
      style={[
        {
          backgroundColor: p.card,
          // 圆角随主题缩放（石墨更硬朗，樱粉更圆润）
          borderRadius: scaleRadius(p, radius.lg),
          padding: padded ? spacing.lg : 0,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: p.border,
          // 主题阴影：扁平主题的 shadowOpacity 接近 0，会退化成纯边框分层
          ...cardShadow(p, 1),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {body}
    </Pressable>
  );
}

export function SectionHeader({
  title,
  action,
  onAction,
  style,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        style,
      ]}
    >
      <Text style={{ ...typography.heading, color: p.text }}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={{ ...typography.caption, color: p.primary }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return (
    <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: p.divider }, style]} />
  );
}

/* ---------------- 图标 ---------------- */

export function Icon({
  name,
  size = 20,
  color,
  style,
}: {
  name: IconName | string;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  const p = usePalette();
  if (name.startsWith('tz-fruit-')) return <IconCircle name={name} color={p.primary} size={size} />;
  return (
    <Ionicons name={name as IconName} size={size} color={color ?? p.textSecondary} style={style} />
  );
}

const categoryArt: Partial<Record<string, Parameters<typeof illustration>[1]>> = {
  'tz-fruit-apple':'apple',pizza:'pizza','ice-cream':'ice',nutrition:'apple',beer:'boba',bicycle:'bike',
  'car-sport':'car',car:'car',airplane:'plane',shirt:'shirt','phone-portrait':'phone',bed:'bed',
  'game-controller':'game',film:'film',medkit:'kit',gift:'gift',paw:'paw',school:'cap',
  laptop:'laptop',wallet:'wallet',cash:'coins',camera:'camera',
  pricetag:'book', book:'book', notebook:'book', restaurant:'meal', 'fast-food':'meal',
  cafe:'coffee', bus:'train', subway:'train', train:'train', cart:'bag',
  basket:'bag', bag:'bag', home:'home', receipt:'list', 'pie-chart':'stats', person:'mine'
};

export function IconCircle({
  name,
  size = 40,
  iconSize,
  color,
  bg,
  style,
}: {
  name: IconName | string;
  size?: number;
  iconSize?: number;
  color: string;
  bg?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const {themeId,palette:p} = useApp();
  const i = worldIndex(themeId);
  const baseName = name.replace(/-outline$/, '');
  const key = themeId === 'christmas' && baseName === 'ellipsis-horizontal-circle'
    ? 'wallet' : categoryArt[baseName];
  const fruit = baseName.startsWith('tz-fruit-');
  if (key || fruit) {
    return <View style={[{width:size,height:size,justifyContent:'center',alignItems:'center',borderRadius:size*0.32,backgroundColor:bg?p.primarySoft:'transparent',borderWidth:bg?1.5:0,borderColor:p.primary},style]}>
      {key ? <Image fadeDuration={0} resizeMode="contain" style={{width:bg?size-7:size,height:bg?size-7:size}} source={illustration(i,key)}/>
        : <FruitMark name={baseName} size={bg ? size-7 : size} />}
    </View>;
  }
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * [0.34,0.5,0.16,0.3,0.36][i],
          backgroundColor: bg ?? p.primarySoft,
          borderWidth: i===2 ? 1.4 : 0.8,
          borderColor: p.primary + (i===2?'66':'36'),
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Ionicons name={(name==='parking'?'car':name) as IconName} size={iconSize ?? Math.round(size * 0.53)} color={bg ? color : p.primary} />
    </View>
  );
}

/* ---------------- 文本 ---------------- */

export function Money({
  cents,
  type = 'expense',
  style,
  size,
  showSign = false,
  symbol = false,
}: {
  cents: number;
  type?: 'expense' | 'income' | 'transfer' | 'plain';
  style?: StyleProp<TextStyle>;
  size?: number;
  showSign?: boolean;
  symbol?: boolean;
}) {
  const p = usePalette();
  const { hideAmount } = useApp();
  const color =
    type === 'plain'
      ? p.text
      : type === 'expense'
        ? p.text
        : type === 'income'
          ? p.income
          : p.transfer;
  const prefix = type === 'expense' && showSign ? '-' : type === 'income' && showSign ? '+' : '';
  const text = hideAmount ? '****' : `${prefix}${formatMoney(cents, { symbol })}`;
  return (
    <Text style={[{ ...typography.bodyStrong, color, fontVariant: ['tabular-nums'] }, size ? { fontSize: size } : null, style]}>
      {text}
    </Text>
  );
}

/* ---------------- 交互 ---------------- */

export function Chip({
  label,
  active,
  onPress,
  icon,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: radius.pill,
          backgroundColor: active ? p.primary : p.cardAlt,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: active ? p.primary : p.border,
          opacity: pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {icon && (categoryArt[icon] || icon.startsWith('tz-fruit-')) ? <IconCircle name={icon} size={18} color={p.primary}/> :
        icon ? <Icon name={icon} size={14} color={active ? p.onPrimary : p.textSecondary} /> : null}
      <Text
        style={{
          ...typography.caption,
          color: active ? p.onPrimary : p.textSecondary,
          fontWeight: active ? '600' : '400',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        {
          flexDirection: 'row',
          backgroundColor: p.cardAlt,
          borderRadius: radius.md,
          padding: 3,
        },
        style,
      ]}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              aria-selected={active}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              paddingVertical: 7,
              borderRadius: radius.sm,
              backgroundColor: active ? p.card : 'transparent',
              alignItems: 'center',
              borderWidth: active ? StyleSheet.hairlineWidth : 0,
              borderColor: p.border,
            }}
          >
            <Text
              style={{
                ...typography.caption,
                fontWeight: active ? '600' : '400',
                color: active ? p.text : p.textSecondary,
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  danger,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'soft' | 'ghost';
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  danger?: boolean;
}) {
  const p = usePalette();
  const accent = danger ? p.danger : p.primary;
  const bg =
    variant === 'primary' ? accent : variant === 'soft' ? `${accent}1A` : 'transparent';
  const fg = variant === 'primary' ? p.onPrimary : accent;
  return (
    <Pressable
      onPress={disabled || loading ? undefined : onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          height: 46,
          borderRadius: radius.md,
          backgroundColor: bg,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : null}
      {icon && !loading ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text style={{ ...typography.bodyStrong, color: fg }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  size = 22,
  color,
  style,
}: {
  name: string;
  onPress?: () => void;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [
        { padding: 6, borderRadius: radius.sm, opacity: pressed ? 0.6 : 1 },
        style,
      ]}
    >
      <Icon name={name} size={size} color={color ?? p.text} />
    </Pressable>
  );
}

/* ---------------- 列表行 ---------------- */

export function Row({
  title,
  subtitle,
  left,
  right,
  onPress,
  chevron = false,
  danger,
  style,
}: {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingVertical: 13,
          paddingHorizontal: spacing.lg,
          opacity: pressed && onPress ? 0.6 : 1,
        },
        style,
      ]}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Text style={{ ...typography.body, color: danger ? p.danger : p.text }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ ...typography.caption, color: p.textTertiary, marginTop: 2 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon name="chevron-forward" size={16} color={p.textTertiary} /> : null}
    </Pressable>
  );
}

/* ---------------- 状态 ---------------- */

export function EmptyState({
  icon = 'document-outline',
  title,
  desc,
  action,
  onAction,
}: {
  icon?: string;
  title: string;
  desc?: string;
  action?: string;
  onAction?: () => void;
}) {
  const p = usePalette();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32 }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: p.cardAlt,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: spacing.md,
        }}
      >
        <Icon name={icon} size={28} color={p.textTertiary} />
      </View>
      <Text style={{ ...typography.bodyStrong, color: p.textSecondary }}>{title}</Text>
      {desc ? (
        <Text
          style={{
            ...typography.caption,
            color: p.textTertiary,
            marginTop: 6,
            textAlign: 'center',
            lineHeight: 19,
          }}
        >
          {desc}
        </Text>
      ) : null}
      {action ? (
        <Button title={action} onPress={onAction} variant="soft" style={{ marginTop: 18, paddingHorizontal: 20 }} />
      ) : null}
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', style }: { height?: number; width?: any; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return (
    <View
      style={[{ height, width, borderRadius: radius.sm, backgroundColor: p.skeleton }, style]}
    />
  );
}

export function Loading({ label = t('加载中','Loading') }: { label?: string }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <ActivityIndicator color={p.primary} />
      <Text style={{ ...typography.caption, color: p.textTertiary }}>{label}</Text>
    </View>
  );
}

/* ---------------- 表单 ---------------- */

export function Field({
  label,
  children,
  style,
}: {
  label: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <View style={[{ gap: 6 }, style]}>
      <Text style={{ ...typography.caption, color: p.textSecondary }}>{label}</Text>
      {children}
    </View>
  );
}

export function Input({
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  style,
  autoFocus,
  onSubmitEditing,
  returnKeyType,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'email-address';
  style?: StyleProp<TextStyle>;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
  returnKeyType?: 'done' | 'next' | 'search';
}) {
  const p = usePalette();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={p.textTertiary}
      multiline={multiline}
      keyboardType={keyboardType}
      autoFocus={autoFocus}
      onSubmitEditing={onSubmitEditing}
      returnKeyType={returnKeyType}
      style={[
        {
          backgroundColor: p.cardAlt,
          borderRadius: radius.md,
          paddingHorizontal: 14,
          paddingVertical: multiline ? 12 : 12,
          minHeight: multiline ? 80 : 46,
          color: p.text,
          ...typography.body,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: p.border,
          textAlignVertical: multiline ? 'top' : 'center',
        },
        style,
      ]}
    />
  );
}

/* ---------------- 底部面板 ---------------- */

export function Sheet({
  closeLabel = t('取消','Cancel'),
  visible,
  onClose,
  title,
  children,
  height,
  fixedHeight,
  right,
  header,
}: {
  closeLabel?: string;
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  height?: number | string;
  fixedHeight?: number;
  right?: React.ReactNode;
  header?: React.ReactNode;
}) {
  const p = usePalette();
  const {height: screen} = useWindowDimensions();
  const animation = useSheetAnimation(visible);
  const [inset, setInset] = React.useState(0);
  React.useEffect(()=>{
    if (!visible) return;
    const current=Keyboard.metrics();
    setInset(current ? Math.max(0,screen-current.screenY) : 0);
    const show=Keyboard.addListener('keyboardDidShow', ev=>setInset(Math.max(0, screen - ev.endCoordinates.screenY)));
    const hide=Keyboard.addListener('keyboardDidHide', ()=>setInset(0));
    return ()=>{show.remove();hide.remove();};
  },[visible,screen]);
  return (
    <Modal visible={visible} transparent animationType={animation} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: p.overlay, justifyContent: 'flex-end', paddingBottom:inset }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View
          style={{
            backgroundColor: p.bgElevated,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            maxHeight: height ?? '88%',
            height: fixedHeight,
            paddingBottom: 26,
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: 8 }}>
            <View
              style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: p.border }}
            />
          </View>
          {title ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: spacing.lg,
                paddingTop: 12,
                paddingBottom: 8,
              }}
            >
              <Pressable onPress={onClose} hitSlop={10} style={{ width: 48 }}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...typography.body, color: p.textSecondary }}>{closeLabel}</Text>
              </Pressable>
              <Text numberOfLines={2} adjustsFontSizeToFit style={{ ...typography.heading, color: p.text, flex:1, textAlign:'center' }}>{title}</Text>
              <View style={{ width: 48, alignItems: 'flex-end' }}>{right}</View>
            </View>
          ) : null}
          {header}
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* ---------------- 进度条 ---------------- */

export function ProgressBar({
  value,
  color,
  height = 8,
  track,
}: {
  value: number; // 0..1
  color: string;
  height?: number;
  track?: string;
}) {
  const p = usePalette();
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: track ?? p.cardAlt,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${pct * 100}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}
