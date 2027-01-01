import React, { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View, type TextStyle, type StyleProp } from 'react-native';
import { useMotion } from '../hooks/useMotion';
import { useApp } from '../store/AppContext';
import { themeMotion } from '../theme/motion';
import { changedPlaces } from '../utils/numberMotion';

interface AmountProps {
  value: string;
  style: StyleProp<TextStyle>;
  prefix?: string;
  prefixSize?: number;
  accessibilityLabel?: string;
}

/** Two identically measured copies of the NEW number. No stale prices or invented intermediate values. */
export function MotionAmount({ value, style, prefix, prefixSize, accessibilityLabel }: AmountProps) {
  const { themeId, hideAmount } = useApp();
  const spec = themeMotion[themeId];
  const motion = useMotion() && !hideAmount;
  const previous = useRef(value);
  const [transition, setTransition] = useState<{ target: string; mask: boolean[] } | null>(null);
  const [progress] = useState(() => new Animated.Value(1));

  useLayoutEffect(() => {
    const mask = motion ? changedPlaces(previous.current, value) : [];
    previous.current = value;
    if (!mask.some(Boolean)) {
      setTransition(null);
      return;
    }
    progress.setValue(0);
    const next = { target: value, mask };
    setTransition(next);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: spec.digits, easing: spec.easing,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) setTransition(active => active === next ? null : active);
    });
    return () => animation.stop();
  }, [value, progress, motion, spec]);

  const mask = motion && transition?.target === value ? transition.mask : null;
  const size = StyleSheet.flatten(style)?.fontSize ?? 16;
  const slide = (distance: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [distance * size, 0] });
  // Digits share one text run. A vertical pop keeps the decimal columns aligned.
  const entrance = () => {
    switch (spec.shift) {
      case 'up': return { translateY: slide(.22) };
      case 'down': return { translateY: slide(-.18) };
      case 'left': return { translateX: slide(.12) };
      case 'right': return { translateX: slide(-.12) };
      case 'pop': return { scaleY: progress.interpolate({
        inputRange: [0, .68, 1], outputRange: [.8, 1.08, 1], extrapolate: 'clamp',
      }) };
      case 'fade': return { scaleY: 1 };
    }
  };
  // Keeping masked characters in the same text run preserves kerning and auto-fit on small screens.
  const render = (moving: boolean) => (
    <Text numberOfLines={1} adjustsFontSizeToFit style={style} accessible={!moving}
      accessibilityLabel={moving ? undefined : accessibilityLabel}
      accessibilityLiveRegion={!moving && accessibilityLabel ? 'polite' : 'none'}>
      {prefix && <Text style={{ fontSize: prefixSize ?? size, ...(moving && styles.hidden) }}>{prefix}</Text>}
      {mask ? Array.from(value, (char, i) => mask[i] === moving ? char :
        <Text key={i} style={styles.hidden}>{char}</Text>) : value}
    </Text>
  );

  return <View>
    {render(false)}
    {mask && <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden style={[StyleSheet.absoluteFill, {
        opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [.55, 1], extrapolate: 'clamp' }),
        transform: [entrance()],
      }]}>
      {render(true)}
    </Animated.View>}
  </View>;
}

const styles = StyleSheet.create({ hidden: { color: 'transparent' } });
