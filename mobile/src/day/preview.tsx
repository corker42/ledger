// Only the standalone browser preview imports this module.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { label, t } from '../i18n';
import { usePalette } from '../store/AppContext';
import { r } from '../theme/tokens';
import { DayIcon } from './Look';
import { Action, caption, Price, Rip, s } from './Paper';
import { Breakdown } from './Receipt';
import { share, type DayEntry, type DayPreview } from './types';
import { exactMoney } from './tripModel';
import { UseBook, type PanelChange } from './UseBook';
import type { Purchase } from './usage';

function SampleStub({item,money,close}:{item:DayEntry;money:(n:number)=>string;close:()=>void}) {
  const p=usePalette();
  return <View accessibilityViewIsModal importantForAccessibility="yes"
    style={{position:'absolute',inset:0,backgroundColor:p.bg,padding:20,justifyContent:'center'}}>
    <View style={{backgroundColor:p.card,borderRadius:r(p,18),padding:18,gap:13}}>
      <View style={s.between}>
        <Text style={{color:p.primary}}>{t('示例原单','Sample slip')}</Text>
        <Text style={{color:p.textSecondary}}>{item.date}  {item.time}</Text>
      </View>
      <View style={s.line}><DayIcon row={item} size={43}/><Text style={[s.title,{flex:1,color:p.text}]}>{caption(item)}</Text></View>
      <Text style={[s.hint,{color:p.textSecondary}]}>{label(item.group)}   /   {label(item.category)}</Text>
      <Rip/>
      <Breakdown rows={[item]} money={money}/>
      <View style={s.between}>
        <Text style={[s.type,{color:p.text}]}>{t('个人承担','My share')}</Text>
        <Price value={money(share(item))} size={24}/>
      </View>
    </View>

    <Action text={t('返回','Back')} variant="ink" onPress={close} style={{marginTop:20}}/>
  </View>;
}

function DemoUses({motion,onChoosingChange}:{motion:boolean;onChoosingChange?:PanelChange}) {
  const [chosen,choose]=useState(-1);
  const [items,setItems]=useState<Purchase[]>(()=>[
    {id:-1,title:t('二手胶片相机','Film camera'),paid:48000,date:'2026-11-22',
      raw:JSON.stringify({days:['2026-11-22','2026-12-06','2026-12-12','2026-12-20'],target:8000})},
    {id:-2,title:t('城市步行指南','City walking guide'),paid:3500,date:'2026-12-06',
      raw:JSON.stringify({days:['2026-12-06','2026-12-12','2026-12-26'],target:500})},
    {id:-3,title:t('降噪耳机','Noise-cancelling headphones'),paid:62900,date:'2026-12-23',raw:''}
  ]);
  return <UseBook items={items} motion={motion}
    hint={t('独立物件示例，今天设为 12 月 26 日，离开体验后清空。','Item demo as of Dec 26. Clears on exit.')} today="2026-12-26" money={n=>exactMoney(n,'¥')}
    selectedId={chosen} onChoose={choose} onChoosingChange={onChoosingChange}
    onSave={async(item,uses)=>setItems(list=>list.map(it=>it.id===item.id?{...it,raw:JSON.stringify(uses)}:it))}/>;
}

export const dayPreview:DayPreview = {
  Slip: SampleStub,
  Items: DemoUses,
  firstTopic: [4,8],
  focus: -2,
  passTitle: t('示例 · 纪念票根','Sample · Day pass'),
  sessionHint: t('示例票只在本次体验中保留。','Sample passes stay in this session only.'),
};
