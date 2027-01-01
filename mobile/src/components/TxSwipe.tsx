import { t as tr } from '../i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { illustration } from '../theme/illustrations';
import { worldIndex } from '../theme/tokens';
import { Animated, PanResponder, Pressable, Text, View } from 'react-native';
import type { TxView } from '../db/types';
import { useApp } from '../store/AppContext';
import { Icon } from './ui';
import { useTxActions } from './TxActions';
import { shouldDragTray, shouldOpenTray, TRAY_WIDTH } from './txActionsModel';

type Props = {
  tx: TxView;
  onPress: () => void;
  background?: string;
  children: React.ReactNode;
};

// 手指在操作区内时一比一跟随。超过左边界后，额外位移渐近 12 点。
function dragOffset(x: number, motion: boolean) {
  if (x >= 0) return 0;
  if (x >= -TRAY_WIDTH) return x;
  const extra = -x - TRAY_WIDTH;
  return -TRAY_WIDTH - (motion ? 12 * extra / (extra + 36) : 0);
}

function ActionIcon({ icon, x, motion, pressed, index }: {
  icon: ReturnType<typeof illustration>;
  x: Animated.Value;
  motion: boolean;
  pressed: boolean;
  index: number;
}) {
  const pressure = useRef(new Animated.Value(1)).current;
  const wasPressed = useRef(false);
  useEffect(() => {
    if (!motion) {
      wasPressed.current = false;
      pressure.setValue(1);
      return;
    }
    if (!pressed && !wasPressed.current) return;
    wasPressed.current = pressed;
    const anim = pressed
      ? Animated.timing(pressure, { toValue: 0.89, duration: 75, useNativeDriver: true, isInteraction: false })
      : Animated.spring(pressure, { toValue: 1, damping: 15, stiffness: 330, mass: 0.6, useNativeDriver: true, isInteraction: false });
    anim.start();
    return () => anim.stop();
  }, [motion, pressed, pressure]);

  const reveal = useMemo(() => {
    // 右侧「更多」最先露出。透明度和缩放直接由位移决定，反向拖动时同步收起。
    const edge = (2 - index) * 62;
    const opacity = x.interpolate({
      inputRange: [-edge - 54, -edge - 6], outputRange: [1, 0], extrapolate: 'clamp',
    });
    const scale = opacity.interpolate({ inputRange: [0, 1], outputRange: [0.76, 1] });
    const translateY = opacity.interpolate({ inputRange: [0, 1], outputRange: [5, 0] });
    return { opacity, transform: [{ translateY }, { scale: Animated.multiply(scale, pressure) }] };
  }, [index, pressure, x]);

  return <Animated.Image accessible={false} source={icon} fadeDuration={0} resizeMode="contain"
    style={[{ width: 29, height: 29 }, motion && reveal]} />;
}

export function TxSwipe({ tx, onPress, children, background }: Props) {
  const { palette: p, themeId } = useApp();
  const actions = useTxActions();
  const translateX = useRef(new Animated.Value(0)).current;
  const open = useRef(false);
  const outside = useRef(false);
  const capturedX = useRef(0);
  const [tray, showTray] = useState(false);

  const settle = useCallback((expanded: boolean) => {
    open.current = expanded;
    const toValue = expanded ? -TRAY_WIDTH : 0;
    if (!actions?.animate()) {
      translateX.setValue(toValue);
      showTray(expanded);
      return;
    }
    Animated.spring(translateX, {
      toValue, damping: expanded ? 22 : 26, stiffness: 310, mass: 0.8,
      overshootClamping: !expanded, useNativeDriver: true, isInteraction: false,
    }).start(({ finished }) => { if (finished && !expanded) showTray(false); });
  }, [actions, translateX]);
  const close = useCallback(() => settle(false), [settle]);
  useEffect(() => () => {
    actions?.forget(close);
    translateX.stopAnimation();
  }, [actions, close, translateX]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => {
      if (g.numberActiveTouches !== 1) return false;
      if (open.current && Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx)) actions?.dismiss();
      if (!shouldDragTray(g.dx, g.dy, open.current)) return false;
      capturedX.current = g.dx;
      return true;
    },
    onPanResponderGrant: () => {
      translateX.stopAnimation();
      actions?.claim(close);
      showTray(true);
      const x = (open.current ? -TRAY_WIDTH : 0) + capturedX.current;
      translateX.setValue(dragOffset(x, !!actions?.animate()));
    },
    onPanResponderMove: (_, g) => {
      const x = (open.current ? -TRAY_WIDTH : 0) + capturedX.current + g.dx;
      translateX.setValue(dragOffset(x, !!actions?.animate()));
    },
    onPanResponderRelease: (_, g) => {
      const expanded = shouldOpenTray(capturedX.current + g.dx, g.vx, open.current);
      if (!expanded) actions?.forget(close);
      settle(expanded);
    },
    onPanResponderTerminate: () => {
      actions?.forget(close);
      close();
    },
  }), [actions, close, settle, translateX]);

  if (!actions) return <Pressable onPress={onPress}>{children}</Pressable>;

  return (
    <View {...pan.panHandlers} style={{ overflow: 'hidden' }} onTouchStart={e => {
      e.stopPropagation();
      outside.current = actions.dismiss(close);
    }}>
      {tray && (
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: TRAY_WIDTH, flexDirection: 'row', gap: 5, paddingVertical: 4, paddingHorizontal: 4 }}>
          {([
            ['amount', tr("修改金额", "Amount"), 'coins', p.primarySoft, p.primary],
            ['edit', tr("编辑", "Edit"), 'list', p.cardAlt, p.text],
            ['more', tr("更多", "More"), 'wallet', p.cardAlt, p.textSecondary],
          ] as const).map(([mode, label, icon, color, ink], index) => (
            <Pressable key={mode} accessibilityRole="button" accessibilityLabel={label}
              onPress={() => actions.show(mode, tx)}
              style={({ pressed }) => ({
                flex: mode === 'amount' ? 1.32 : 1, alignItems: 'center', justifyContent: 'center',
                backgroundColor: color, gap: 2, borderRadius: themeId === 'arcade' ? 6 : 13 * p.radiusScale,
                borderWidth: 1, borderColor: mode === 'amount' ? p.primary : p.border, opacity: pressed ? 0.7 : 1,
              })}>
              {({ pressed }) => <>
                <ActionIcon icon={illustration(worldIndex(themeId), icon)} x={translateX}
                  motion={actions.animate()} index={index} pressed={pressed} />
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: ink, fontSize: 13, fontWeight: '600' }}>{label}</Text>
              </>}
            </Pressable>
          ))}
        </View>
      )}
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: background ?? p.card, transform: [{ translateX }] }}>
        <Pressable accessibilityRole="button" accessibilityHint={tr("点按查看详情，左滑修改金额或编辑", "Tap for details or swipe left to edit")}
          style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.65 : 1 })}
          onPress={() => { if (!outside.current && !actions.dismiss()) onPress(); }}>
          {children}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("账单操作", "Entry actions")} accessibilityHint={tr("修改金额、编辑、复制或删除", "Change amount, edit, copy or delete")}
          onPress={() => actions.show('more', tx)}
          style={({ pressed }) => ({ width: 44, minHeight: 52, justifyContent: 'center', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Icon name="ellipsis-horizontal" size={18} color={p.textTertiary} />
        </Pressable>
      </Animated.View>
    </View>
  );
}
