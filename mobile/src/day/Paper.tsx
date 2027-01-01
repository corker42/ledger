import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { r, typography } from '../theme/tokens';
import { ButtonFill, SymbolIcon, useButtonStyle } from './Look';
import { usePalette } from '../store/AppContext';
import { isEnglish, label, t } from '../i18n';
import type { DayEntry } from './types';

export const s=StyleSheet.create({
  line:{flexDirection:'row',alignItems:'center',gap:8},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  type:typography.bodyStrong,
  hint:{...typography.caption,lineHeight:19},
  digits:{fontWeight:'700',fontVariant:['tabular-nums']},
  title:typography.title,
  bar:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:16,paddingVertical:11,borderTopWidth:StyleSheet.hairlineWidth},
  button:{minHeight:44,paddingHorizontal:12,paddingVertical:9,alignItems:'center',justifyContent:'center',flexDirection:'row',overflow:'hidden',gap:6},
  paper:{marginHorizontal:16,marginTop:9},
});

export function caption(row:DayEntry) {
  return row.note.replace(/\s+/g,' ').trim() || row.place.trim() || label(row.category) || t('未分类','Uncategorized');
}

export function typeOfReturn(row:DayEntry) {
  if(row.kind==='aa') return 'AA';
  if(row.kind==='refund') return t('退款','Refund');
  if(row.kind==='reimburse') return t('报销','Repaid');
  return t('回款','Returned');
}

export function dateLabel(date:string) {
  const [year,m,d]=date.split('-').map(Number);
  const week=new Date(year,m-1,d).getDay();
  if(isEnglish()) return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][week]+'  '+date.slice(5).replace('-','/');
  return m+'月'+d+'日  周'+'日一二三四五六'[week];
}

export function Action({text, onPress, variant='quiet', disabled, style, a11y,icon}:{
  text:string;onPress:()=>void;variant?:'ink'|'soft'|'quiet'|'paper';disabled?:boolean;style?:ViewStyle;a11y?:string;icon?:string;
}) {
  const p=usePalette();
  const button=useButtonStyle();
  const primary=variant==='ink';
  const color=primary?button.ink:variant==='paper'?p.text:p.primary;
  const glyph=icon??(text==='‹'?'chevron-back':text==='›'?'chevron-forward':text==='⇄'?'swap-horizontal':null);
  const title=glyph&&!icon?'':text.replace(/\s+[→›]$/u,'');
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
    accessibilityLabel={a11y??(title||text)} accessibilityState={{disabled:!!disabled}}
    style={({pressed})=>[s.button,{borderRadius:primary?button.radius:r(p,15),minHeight:primary?48:44,
      backgroundColor:variant==='soft'?p.primarySoft:variant==='paper'?p.card:undefined},
      style,{opacity:disabled?0.45:pressed?0.72:1}]}>
    {primary&&<ButtonFill/>}
    {glyph&&<SymbolIcon name={glyph} color={color} size={title?18:20}/>}
    {!!title&&<Text style={{fontSize:primary?16:14,fontWeight:primary?'700':'600',flexShrink:1,textAlign:'center',color}}>{title}</Text>}
  </Pressable>;
}

export function Rip({edge=false}:{edge?:boolean}) {
  const p=usePalette();
  return edge?null:<View style={{height:StyleSheet.hairlineWidth,marginHorizontal:14,backgroundColor:p.divider}}/>;
}

export function Price({value,size=16,accent=false}:{value:string;size?:number;accent?:boolean}) {
  const p=usePalette();
  const long=value.length>11;
  return <Text numberOfLines={long?undefined:1} adjustsFontSizeToFit={!long}
    style={[s.digits,{color:accent?p.primary:p.text,fontSize:long?Math.min(15,size):size,flexShrink:1}]}>{value}</Text>;
}
