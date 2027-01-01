import React from 'react';
import { Circle, G, Path, Rect } from 'react-native-svg';
import type { ThemeId } from '../theme/tokens';

// Paths are centred on the exact waterline. Changing theme never changes the stored amount.
const contours: Record<ThemeId, string> = {
  vinyl:'M0 3Q50 -4 100 3',
  moon:'M0 -3Q48 6 100 -3',
  arcade:'M0 0H100',
  butter:'M0 0Q10 -3 20 0T40 0T60 0T80 0T100 0',
  christmas:'M0 2Q12 -4 29 0T65 0Q78 -4 100 2',
  qing:'M0 2Q28 -2 50 0T100 -1',
  graphite:'M0 0H100',
  warm:'M0 1H100',
  ocean:'M0 0Q13 -6 30 0T64 0T100 0',
  sakura:'M0 2Q12 -3 25 1Q38 -4 50 1Q63 -4 75 1Q88 -3 100 2',
  night:'M0 1L100 -1',
};

type SurfaceProps = {
  theme: ThemeId; top: number; ink: string; light: string; body: string; bloom: string;
};

function Texture({theme, light, ink}: Pick<SurfaceProps,'theme'|'light'|'ink'>): React.ReactElement {
  const line = {stroke:light, strokeWidth:1.4, fill:'none', opacity:.42};
  switch (theme) {
    case 'vinyl': return <G {...line}>
      {[8,14,21,29,39].map(y=><Path key={y} d={'M0 '+y+'Q50 '+(y-15)+' 100 '+y}/>)}
      <Path d="M18 5Q34 0 50 2" strokeWidth={3}/>
    </G>;
    case 'moon': return <G fill={light}>
      <Path d="M34 -5Q48 6 66 -5Q50 14 34 -5"/>
      <Path d="M74 14L76 20L82 22L76 24L74 30L72 24L66 22L72 20Z"/>
      <Circle cx={24} cy={32} r={1.8}/><Circle cx={51} cy={46} r={1.2}/>
    </G>;
    case 'arcade': return <G>
      {Array.from({length:17},(_,i)=><Rect key={i} y={i*12+9} width={100} height={3} fill={ink} opacity=".7"/>)}
      <Path d="M9 2H22V6H9ZM27 2H40V6H27ZM45 2H58V6H45Z" fill={light}/>
      <Path d="M83 3V197" stroke={ink} strokeWidth={3} opacity=".42"/>
    </G>;
    case 'butter': return <G fill={light}>
      <Path d="M0 0Q10 -3 20 0T40 0T60 0T80 0T100 0V6Q85 5 85 17Q80 26 76 15Q76 6 60 7H40Q31 6 31 20Q23 34 18 17Q16 6 0 7Z" opacity=".74"/>
      <Circle cx={49} cy={21} r={3} opacity=".52"/><Circle cx={59} cy={15} r={2}/>
    </G>;
    case 'christmas': return <G fill={light}>
      <Path d="M0 2Q12 -4 29 0T65 0Q78 -4 100 2V7Q79 1 65 5T29 5Q12 1 0 7Z"/>
      <Circle cx={19} cy={15} r={2}/><Circle cx={66} cy={22} r={1.5}/><Circle cx={81} cy={11} r={2.5}/>
    </G>;
    case 'qing': return <G {...line}>
      <Path d="M10 6Q50 13 90 6M26 12Q50 16 74 12"/>
      <Path d="M40 1Q48 -10 62 -8Q59 1 40 1" fill={light}/>
    </G>;
    case 'graphite': return <G>
      <Rect width={100} height={2} fill={light}/>
      {Array.from({length:20},(_,i)=><Rect key={i} x={7} y={i*10+6} width={i%5?9:19} height={1.4} fill={light} opacity=".7"/>)}
    </G>;
    case 'warm': return <G fill={light}>
      <Path d="M32 1A18 16 0 0 1 68 1Z" opacity=".9"/>
      <Path d="M17 5H83M28 10H72M38 15H62" {...line} strokeWidth={2.5}/>
    </G>;
    case 'ocean': return <G>
      <Path d="M0 6Q18 12 36 6T72 6T108 6L100 22Q70 13 46 18T0 16Z" fill={light} opacity=".33"/>
      <Path d={contours.ocean} {...line} strokeWidth={2.5}/>
      <Circle cx={24} cy={26} r={4} {...line}/><Circle cx={35} cy={34} r={2} {...line}/>
    </G>;
    case 'sakura': return <G fill={light} opacity=".8">
      <Path d="M17 2Q20 13 33 12Q32 3 17 2ZM70 9Q79 -1 86 2Q85 12 70 9ZM53 16Q65 14 64 26Q53 24 53 16Z"/>
    </G>;
    case 'night': return <G fill={light}>
      <Path d="M7 1L66 -1L93 0L68 1.5Z"/>
      <Path d="M66 -8L68 -2L75 0L68 2L66 10L64 2L57 0L64 -2Z"/>
      <Circle cx={21} cy={24} r={1.6}/><Circle cx={45} cy={34} r={1}/><Circle cx={85} cy={42} r={1.5}/>
    </G>;
  }
}

export function ThemeSurface({theme, top, light, ink, body, bloom}: SurfaceProps) {
  const path = contours[theme] + ' V202H0Z';
  const crisp = theme === 'graphite' || theme === 'arcade';
  return <G transform={'translate(0 '+top+')'}>
    <Path d={path} fill={ink}/>
    <Path d={path} fill={body}/>
    {!crisp && <Rect x={-16} y={-top} width={132} height={top*2} fill={bloom}/>}
    <Texture theme={theme} light={light} ink={ink}/>
  </G>;
}
