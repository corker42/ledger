import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ThemeGesture } from './ThemeGesture';
import { ThemeSurface } from './ThemeSurface';
import { themeMotion } from '../theme/motion';
import { useApp, usePalette } from '../store/AppContext';
import { lightLevel } from '../utils/lightLevel';
import { Icon } from './ui';

type Props = {
  ratio: number | null;
  width: number;
  height: number;
  color: string;
  icon: string;
  motion: boolean;
  delay?: number;
  selected?: boolean;
};

// Each gradient is drawn once. Only the position and opacity of its layer move.
export function LightTube({ ratio, width, height, color, icon, motion, delay = 0, selected = false }: Props) {
  const p = usePalette();
  const { themeId, motionReplay = 0 } = useApp() as ReturnType<typeof useApp> & { motionReplay?: number };
  const spec = themeMotion[themeId];
  const previous = useRef({ themeId, motionReplay });
  const crisp = themeId === 'graphite' || themeId === 'arcade';
  const id = 'lamp' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const paint = (key: string) => 'url(#' + id + key + ')';
  const fill = lightLevel(ratio);
  const [level] = useState(() => new Animated.Value(motion ? 0 : fill));
  const [phase] = useState(() => new Animated.Value(1));
  const hidden = ratio === null;
  const hue = hidden ? p.textSecondary : color;
  const dark = parseInt(p.card.slice(1, 3), 16) < 128;
  const ink = dark ? p.bg : p.text;
  const white = dark ? p.text : p.card;
  const edge = Math.min(width * .42, spec.radius);
  const size = Math.min(Math.round(width * .39), Math.round(height * .23), 25);
  const glow = 26;

  useLayoutEffect(() => {
    const restart = themeId !== previous.current.themeId || motionReplay !== previous.current.motionReplay;
    previous.current = { themeId, motionReplay };
    if (!motion || hidden) {
      level.setValue(fill);
      return;
    }
    if (restart) level.setValue(0);
    const rise = Animated.timing(level, {
      delay, toValue: fill, duration: Math.round(spec.duration * .79), easing: spec.easing,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    rise.start();
    return () => rise.stop();
  }, [level, fill, delay, motion, hidden, themeId, motionReplay, spec]);

  const play = motion && !hidden && fill > 0;
  const wasSelected = useRef(selected);
  useLayoutEffect(() => {
    const deselected = wasSelected.current && !selected;
    wasSelected.current = selected;
    if (!play || deselected) {
      phase.setValue(1);
      return;
    }
    phase.setValue(0);
    const gesture = Animated.timing(phase, {
      delay: selected ? 0 : delay, toValue: 1, duration: spec.duration, easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    gesture.start();
    return () => gesture.stop();
  }, [phase, play, ratio, delay, selected, spec, motionReplay]);

  const lift = level.interpolate({ inputRange: [0, 1], outputRange: [height, 0], extrapolate: 'clamp' });
  const beam = level.interpolate({ inputRange: [0, .08, 1], outputRange: [0, .48, .94], extrapolate: 'clamp' });
  const opacity = level.interpolate({ inputRange: [0, .015], outputRange: [0, 1], extrapolate: 'clamp' });
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width, height, borderRadius: edge, overflow: 'hidden', backgroundColor: ink }}>
    <Svg width={width} height={height} viewBox="0 0 100 200" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id+'shell'} x1="0%" y1="0%" x2="80%" y2="100%">
          <Stop offset="0" stopColor={white} stopOpacity=".21"/>
          <Stop offset=".28" stopColor={p.card} stopOpacity=".05"/>
          <Stop offset=".65" stopColor={ink} stopOpacity=".34"/>
          <Stop offset="1" stopColor={hue} stopOpacity=".18"/>
        </LinearGradient>
      </Defs>
      <Rect width={100} height={200} fill={paint('shell')}/>
    </Svg>
    {!hidden && <>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: beam }]}>
        <Svg width={width} height={height} viewBox="0 0 100 200" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={id+'beam'} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0" stopColor={hue} stopOpacity=".08"/>
              <Stop offset="1" stopColor={hue} stopOpacity=".52"/>
            </LinearGradient>
            <RadialGradient id={id+'source'} cx="50%" cy="16%" rx="56%" ry="35%">
              <Stop offset="0" stopColor={hue} stopOpacity=".54"/>
              <Stop offset="1" stopColor={hue} stopOpacity="0"/>
            </RadialGradient>
          </Defs>
          <Rect width={100} height={200} fill={paint('source')}/>
          {!crisp && <Path d="M43 36H57L118 200H-18Z" fill={paint('beam')}/>}
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', top: -glow, left: 0, width, height: height+glow,
        opacity, transform: [{ translateY: lift }] }}>
        <Svg width={width} height={height+glow} viewBox="0 0 100 200" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={id+'body'} x1="0%" y1="0%" x2="22%" y2="100%">
              <Stop offset="0" stopColor={white}/>
              <Stop offset=".095" stopColor={hue}/>
              <Stop offset=".59" stopColor={hue} stopOpacity=".72"/>
              <Stop offset="1" stopColor={hue} stopOpacity=".28"/>
            </LinearGradient>
            <RadialGradient id={id+'bloom'} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={white}/>
              <Stop offset=".17" stopColor={white} stopOpacity=".8"/>
              <Stop offset=".55" stopColor={hue} stopOpacity=".42"/>
              <Stop offset="1" stopColor={hue} stopOpacity="0"/>
            </RadialGradient>
          </Defs>
          <ThemeSurface theme={themeId} top={200*glow/(height+glow)} ink={ink}
            light={white} body={paint('body')} bloom={paint('bloom')}/>
        </Svg>
      </Animated.View>
      {play && <ThemeGesture themeId={themeId} phase={phase} width={width} height={height} color={white}/>}
    </>}
    <View style={{ position:'absolute', top:height*.071, alignSelf:'center', alignItems:'center', justifyContent:'center',
      height:size+8, width:size+8, borderRadius:crisp ? edge : size, backgroundColor:ink+'72' }}>
      <Icon name={icon === 'parking' ? 'car' : icon} color={hidden ? white+'99' : white} size={size}/>
    </View>
    <View style={[StyleSheet.absoluteFill, { borderRadius:edge, borderWidth:selected?1.6:1, borderColor:selected ? white+'df' : white+'42',
      borderTopColor:white+'90', borderBottomColor:hidden ? white+'44' : hue }]}/>
  </View>;
}
