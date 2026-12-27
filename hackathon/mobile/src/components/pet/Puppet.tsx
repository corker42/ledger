import React, { memo, useMemo } from 'react';
import { Animated, StyleSheet } from 'react-native';
import Svg, { ClipPath, Defs, Ellipse, Image as Art, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { petImage } from '../../theme/illustrations';
import { worldIndex } from '../../theme/tokens';
import { rigs, type Limb } from './rigs';
import type { PetId } from './behavior';

type PieceProps = { id: PetId; size: number; part: 'head' | 'body' | 'detail' | 'lead' | 'follow' };

const Piece = memo(function Piece({ id, size, part }: PieceProps) {
  const rig = rigs[id];
  const mask = id + part;
  const path = part === 'lead' || part === 'follow' ? rig[part].path : rig[part];
  const lining = part === 'body' && rig.lining;
  return <Svg width={size} height={size} viewBox={`0 0 ${rig.side} ${rig.side}`}>
    <Defs>
      <ClipPath id={mask}><Path d={path}/></ClipPath>
      {lining && <LinearGradient id="lining" x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor={lining[1]}/>
        <Stop offset={lining[3] ?? 0.99} stopColor={lining[2]}/>
        <Stop offset="1" stopColor={lining[2]} stopOpacity={lining[3] === undefined ? 1 : 0}/>
      </LinearGradient>}
    </Defs>
    <Art href={petImage(worldIndex(id))} width={rig.side} height={rig.side} clipPath={`url(#${mask})`}/>
    {lining && <Path d={lining[0]} fill="url(#lining)"/>}
  </Svg>;
});

export function poseValues() {
  return {
    breath: new Animated.Value(0),
    blink: new Animated.Value(0),
    nod: new Animated.Value(0),
    ear: new Animated.Value(0),
    stretch: new Animated.Value(0),
    lead: new Animated.Value(0),
    follow: new Animated.Value(0),
  };
}

type PuppetProps = Omit<PieceProps, 'part'> & { pose: ReturnType<typeof poseValues> };

function limbStyle(joint: Limb, phase: Animated.Value, unit: number) {
  return {
    transformOrigin: [joint.origin[0] * unit, joint.origin[1] * unit, 0],
    transform: [
      { translateX: Animated.multiply(phase, joint.reach * unit) },
      { translateY: Animated.multiply(phase, -joint.lift * unit) },
      { rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ['0deg', joint.turn + 'deg'] }) },
    ],
  };
}

export const Puppet = memo(function Puppet({ id, size, pose }: PuppetProps) {
  const rig = rigs[id];
  const unit = size / rig.side;
  const { breath, blink, nod, ear, stretch, lead, follow } = pose;
  const move = useMemo(() => ({
    lift: Animated.add(Animated.multiply(breath, -size * 0.012), Animated.multiply(stretch, -size * 0.042)),
    chest: Animated.add(breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.036] }),
      Animated.multiply(stretch, 0.105)),
    lead: limbStyle(rig.lead, lead, unit),
    follow: limbStyle(rig.follow, follow, unit),
    glow: lead.interpolate({ inputRange: [0.1, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
    tilt: nod.interpolate({ inputRange: [0, 1], outputRange: ['0deg', rig.tilt + 'deg'] }),
    twitch: ear.interpolate({ inputRange: [0, 1], outputRange: ['0deg', rig.swing + 'deg'] }),
    eyelid: blink.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
  }), [size, unit, rig, breath, blink, nod, ear, stretch, lead, follow]);

  const detail = <Animated.View style={[StyleSheet.absoluteFill, {
    transformOrigin: [rig.pivot[0] * unit, rig.pivot[1] * unit, 0],
    transform: [{ rotate: move.twitch }],
  }]}>
    <Piece id={id} size={size} part="detail"/>
  </Animated.View>;

  return <>
    {rig.joint === 'tail' && detail}
    <Animated.View style={[StyleSheet.absoluteFill, {
      transformOrigin: ['50%', '95%', 0], transform: [{ scaleY: move.chest }],
    }]}>
      <Piece id={id} size={size} part="body"/>
      <Animated.View style={[StyleSheet.absoluteFill, move.follow]}>
        <Piece id={id} size={size} part="follow"/>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, move.lead]}>
        <Piece id={id} size={size} part="lead"/>
        {rig.starlight && <Animated.View style={[StyleSheet.absoluteFill, { opacity: move.glow }]}>
          <Svg width={size} height={size} viewBox="0 0 512 512">
            <Defs><RadialGradient id="shine" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={rig.starlight[0]} stopOpacity={0.92}/>
              <Stop offset="0.53" stopColor={rig.starlight[1]} stopOpacity={0.46}/>
              <Stop offset="1" stopColor={rig.starlight[2]} stopOpacity={0}/>
            </RadialGradient></Defs>
            <Path d="M143 373Q132 357 127 352L157 337Q191 276 213 340L243 354Q205 371 205 397L211 419L182 407L139 417Q151 395 143 373Z"
              fill="url(#shine)"/>
            <Path d="M150 304Q153 323 166 324Q153 327 150 345Q147 327 134 324Q147 323 150 304Z" fill={rig.starlight[0]}/>
          </Svg>
        </Animated.View>}
      </Animated.View>
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, {
      transformOrigin: ['50%', '62%', 0],
      transform: [{ translateY: move.lift }, { rotate: move.tilt }],
    }]}>
      {rig.joint === 'neck' && detail}
      <Piece id={id} size={size} part="head"/>
      {rig.eyes.map(([x, y, angle], i) =>
        <Animated.View key={i} style={{
          position: 'absolute', top: (y - 32) * unit, left: (x - 32) * unit,
          width: 64 * unit, height: 64 * unit, opacity: move.eyelid,
          transformOrigin: ['50%', '0%', 0],
          transform: [{ scaleY: blink }],
        }}>
          <Svg width="100%" height="100%" viewBox="0 0 64 64">
            <Defs>
              <LinearGradient id="coat" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0" stopColor={rig.fur[0]}/>
                <Stop offset="0.46" stopColor={rig.fur[0]}/>
                <Stop offset="1" stopColor={rig.fur[1]}/>
              </LinearGradient>
            </Defs>
            <Ellipse cx={32} cy={32} rx={27} ry={29} fill="url(#coat)"/>
            <Path d="M12 31Q31 48 52 31" stroke="rgb(69,32,24)" strokeWidth={5}
              strokeLinecap="round" fill="none" rotation={angle / 2} origin="32,32"/>
          </Svg>
        </Animated.View>)}
    </Animated.View>
  </>;
});
