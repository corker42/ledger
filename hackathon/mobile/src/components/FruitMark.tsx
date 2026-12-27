import React from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useApp } from '../store/AppContext';
import { fruitStyles } from '../theme/fruit';
import { worldIndex } from '../theme/tokens';

export function FruitMark({ name, size }: { name: string; size: number }) {
  const { themeId } = useApp();
  const i = worldIndex(themeId);
  const { ink, shine, leaf, yellow, orange, red, purple, glaze } = fruitStyles[i];
  const edge = { stroke: ink, strokeWidth: i === 2 ? 2.8 : 1.8, strokeLinejoin: 'round' as const };
  const sprig = <Path d="M18 11Q16 3 7 5Q8 12 18 11Q19 3 28 4Q27 11 18 11Z" fill={leaf} {...edge} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36">
      {name === 'tz-fruit-banana' ? <>
        <Path d="M22 5L27 4L28 10C36 23 19 37 5 28L3 24C18 26 26 17 22 5Z" {...edge} fill={yellow} />
        <Path d="M22 7Q21 21 6 20L4 24Q20 31 26 10Z" {...edge} fill={yellow} />
        <Path d="M12 23Q21 22 23 14" stroke={shine} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      </> : name === 'tz-fruit-grapes' ? <>
        {[[18,27],[13,21],[23,21],[9,14],[27,14],[18,15]].map(([x,y]) => (
          <G key={x+':'+y}>
            <Circle cx={x} cy={y} r={6} fill={purple} {...edge} />
            <Circle cx={x-1.5} cy={y-2} r={1.8} fill={shine} />
          </G>
        ))}
        {sprig}
      </> : name === 'tz-fruit-strawberry' ? <>
        <Path d="M18 9Q36 6 29 20Q24 32 18 33Q12 32 7 20Q0 6 18 9Z" fill={red} {...edge} />
        {sprig}
        <Path d="M12 16v2m6-3v2m6-1v2m-9 3v2m6-2v2m-3 3v1" stroke={shine} strokeWidth={2.6} strokeLinecap="round" />
      </> : name === 'tz-fruit-orange' ? <>
        <Ellipse cx={18} cy={20} rx={14} ry={13} fill={orange} {...edge} />
        <Path d="M18 10Q16 2 7 4Q8 12 18 10Z" fill={leaf} {...edge} />
        <Path d="M9 19Q10 15 13 14" stroke={shine} strokeWidth={3.5} strokeLinecap="round" fill="none" />
      </> : <>
        {sprig}
        <Circle cx={18} cy={13} r={8} fill={orange} {...edge} />
        <Circle cx={9} cy={16} r={6.5} fill={red} {...edge} />
        <Circle cx={26} cy={16} r={6} fill={purple} {...edge} />
        <Path d="M3 18H33Q29 33 18 32Q7 33 3 18Z" fill={glaze} {...edge} />
        <Path d="M8 22H27" stroke={shine} strokeWidth={2.5} strokeLinecap="round" />
      </>}
      {i === 2 ? <Rect x={26} y={5} width={5} height={5} fill={shine} /> :
       i === 4 ? <Path d="M27 2V12M23 4L31 10M23 10L31 4" stroke={shine} strokeWidth={2} strokeLinecap="round" /> :
       <Path d="M29 3L30 7L34 8L30 9L29 13L28 9L24 8L28 7Z" fill={shine} />}
    </Svg>
  );
}
