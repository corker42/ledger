import React, { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type TextStyle, type StyleProp } from 'react-native';
import { useMotion } from '../hooks/useMotion';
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
  const motion = useMotion();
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
    setTransition({ target: value, mask });
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start(({ finished }) => { if (finished) setTransition(null); });
    return () => animation.stop();
  }, [value, progress, motion]);

  const mask = motion && transition?.target === value ? transition.mask : null;
  const size = StyleSheet.flatten(style)?.fontSize ?? 16;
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
        opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [size * 0.22, 0] }) }],
      }]}>
      {render(true)}
    </Animated.View>}
  </View>;
}

const styles = StyleSheet.create({ hidden: { color: 'transparent' } });
