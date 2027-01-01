import React, { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, type TextStyle, type StyleProp } from 'react-native';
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

/** Animate one text run. Android can paint both copies of a transparent nested text mask. */
export function MotionAmount({ value, style, prefix, prefixSize, accessibilityLabel }: AmountProps) {
  const { themeId, hideAmount } = useApp();
  const spec = themeMotion[themeId];
  const motion = useMotion() && !hideAmount;
  const previous = useRef(value);
  const [progress] = useState(() => new Animated.Value(1));

  useLayoutEffect(() => {
    const mask = motion ? changedPlaces(previous.current, value) : [];
    previous.current = value;
    if (!mask.some(Boolean)) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: spec.digits, easing: spec.easing,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [value, progress, motion, spec]);

  const size = StyleSheet.flatten(style)?.fontSize ?? 16;
  const slide = (distance: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [distance * size, 0] });
  // Digits share one text run. A vertical pop keeps the decimal columns aligned.
  const entrance = () => {
    switch (spec.shift) {
      case 'up': return { translateY: slide(.12) };
      case 'down': return { translateY: slide(-.1) };
      case 'left': return { translateX: slide(.08) };
      case 'right': return { translateX: slide(-.08) };
      case 'pop': return { scaleY: progress.interpolate({
        inputRange: [0, .68, 1], outputRange: [.9, 1.05, 1], extrapolate: 'clamp',
      }) };
      case 'fade': return { scaleY: 1 };
    }
  };
  return <Animated.View style={motion && {
    opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [.76, 1], extrapolate: 'clamp' }),
    transform: [entrance()],
  }}>
    <Text numberOfLines={1} adjustsFontSizeToFit style={style} accessible
      accessibilityLabel={accessibilityLabel} accessibilityLiveRegion={accessibilityLabel ? 'polite' : 'none'}>
      {prefix && <Text style={{ fontSize: prefixSize ?? size }}>{prefix}</Text>}
      {value}
    </Text>
  </Animated.View>;
}
