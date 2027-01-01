import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import type { ThemeId } from '../theme/tokens';
import { travel } from '../theme/motion';

type GestureProps = {
  themeId: ThemeId;
  phase: Animated.Value;
  width: number;
  height: number;
  color: string;
};

function Drawing({ theme, color }: { theme: ThemeId; color: string }): React.ReactElement {
  const line = { stroke: color, strokeWidth: 1.8, fill: 'none' };
  switch (theme) {
    case 'vinyl': return <G {...line}>
      <Circle cx="24" cy="24" r="20"/><Circle cx="24" cy="24" r="15.5" opacity=".63"/>
      <Circle cx="24" cy="24" r="10.5" opacity=".42"/>
      <Path d="M6 23A18 18 0 0 1 20 6M42 25A18 18 0 0 1 28 42" strokeWidth="4"/>
      <Circle cx="24" cy="24" r="3.5" fill={color}/>
    </G>;
    case 'moon': return <G {...line}>
      <Rect x="11" y="15" width="29" height="20" rx="3"/>
      <Path d="M12 17L25.5 27 39 17M12 34L21 24M39 34L30 24M3 23H8M1 28H7"/>
      <Path d="M37 2Q37 8 31 8Q37 8 37 14Q37 8 43 8Q37 8 37 2Z" fill={color}/>
    </G>;
    case 'arcade': return <Path fill={color} d="M18 6H30V12H36V18H42V24H30V39H18V24H6V18H12V12H18ZM3 33H9V39H3ZM38 27H44V33H38Z"/>;
    case 'butter': return <G fill={color}>
      <Path fillRule="evenodd" d="M29 9Q27 15 34 17Q33 23 40 23A16 16 0 1 1 29 9ZM16 18h5v5h-5ZM24 29h4v4h-4ZM14 28h3v3h-3Z"/>
      <Circle cx="39" cy="11" r="3"/><Circle cx="34" cy="4" r="1.6"/><Circle cx="44" cy="18" r="1.4"/>
    </G>;
    case 'christmas': return <G {...line} strokeLinecap="round">
      {[0,60,120].map(a=><Path key={a} rotation={a} origin="24,24" d="M24 8V40M19 12L24 17 29 12M19 36L24 31 29 36"/>)}
      <Circle cx="6" cy="7" r="1.6"/><Circle cx="43" cy="27" r="1"/><Circle cx="8" cy="39" r="2"/>
    </G>;
    case 'qing': return <G {...line}>
      <Path d="M9 36C10 16 24 15 39 7C42 25 31 41 14 35M6 41Q15 30 31 21M21 28L22 22M21 28L27 29"/>
    </G>;
    case 'graphite': return <G {...line}>
      <Path d="M24 3V45M6 16V32M12 19V29M18 19V29M30 19V29M36 19V29M42 16V32"/>
    </G>;
    case 'warm': return <G {...line} strokeLinecap="round">
      <Circle cx="24" cy="24" r="11" fill={color} fillOpacity=".55"/>
      {[0,30,60,90,120,150].map(a=><Path key={a} rotation={a} origin="24,24" d="M24 3V8M24 40V45"/>)}
    </G>;
    case 'ocean': return <G {...line}>
      <Circle cx="17" cy="29" r="10"/><Path d="M11 28Q11 24 16 23"/>
      <Circle cx="32" cy="13" r="6"/><Circle cx="38" cy="31" r="2.4"/>
    </G>;
    case 'sakura': return <G fill={color}>
      <Path d="M9 11Q14 10 18 14L21 8C34 18 27 28 23 34C12 31 6 22 9 11Z"/>
      <Path opacity=".72" d="M39 21L38 26L43 25Q44 37 32 41Q27 28 39 21Z"/>
    </G>;
    case 'night': return <G fill={color}>
      <Path d="M1 7L34 25 32 29Z" opacity=".63"/>
      <Path d="M34 15Q35 26 46 27Q35 28 34 40Q33 28 22 27Q33 26 34 15Z"/>
      <Circle cx="13" cy="26" r="1.4"/><Circle cx="21" cy="10" r="1"/>
    </G>;
  }
}

export const ThemeGesture = React.memo(function ThemeGesture({themeId,phase,width,height,color}:GestureProps) {
  if (width <= 0 || height <= 0) return null;
  const wide = width > height * 1.6;
  const size = Math.min(46, width * .63, height * .91);
  const frames = travel[themeId];
  const inputRange = frames.map(f=>f[0]);
  const position = (at: 1 | 2, length: number) => phase.interpolate({
    inputRange, outputRange:frames.map(frame=>frame[at]*length-size/2),
  });
  const alpha = wide ? .47 : .84;
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFill,{overflow:'hidden'}]}>
    <Animated.View style={{ width:size, height:size,
      opacity:phase.interpolate({inputRange:[0,.14,.69,1],outputRange:[0,alpha,alpha,0]}),
      transform:[
        {translateX:position(1,width)}, {translateY:position(2,height)},
        {rotate:phase.interpolate({inputRange,outputRange:frames.map(f=>f[3]+'deg')})},
        {scale:phase.interpolate({inputRange,outputRange:frames.map(f=>f[4])})},
      ] }}>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Drawing theme={themeId} color={color}/>
      </Svg>
    </Animated.View>
  </View>;
});
