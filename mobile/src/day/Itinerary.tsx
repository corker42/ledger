import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { t } from '../i18n';
import { usePalette } from '../store/AppContext';
import type { DayEntry, StageProps } from './types';
import { cost, total, tally, type Layout } from './tripModel';
import { r, typography } from '../theme/tokens';
import { Action, dateLabel, Price, s } from './Paper';
import { DayIcon, SymbolIcon, webSlider } from './Look';
import NightRide from './NightRide';

interface Props extends StageProps {
  chosen:DayEntry[];
  layout:Layout;
  cap:number|null;
  onBack:()=>void;
  initialStation?:number;
  cut?:number;
  recut:()=>void;
  onStation:(id:number)=>void;
  onStore:()=>void;
  saved:boolean;
  disabled:boolean;
  error:string;
}

// The slider and the list use the same stop index.
// The time comes from the original outing. Replacement prices refer to other dates.
export default function Itinerary({chosen,layout,cap,money,title,motion,demo,onEntry,
  onBack,onStore,saved,disabled,error,initialStation,onStation,cut,recut}:Props) {
  const p=usePalette();
  const [index,setIndex]=useState(()=>Math.max(0,chosen.findIndex(r=>r.id===initialStation)));
  const [limit,more]=useState(()=>Math.max(16,index+1));
  const size=useRef(0);
  const n=chosen.length;
  const multi=chosen[0].date!==chosen[n-1].date;
  const {net:old,paid,returned}=tally(chosen);
  const estimated=total(chosen,layout);
  const position=n>1?index/(n-1):0.5;
  const focus=chosen[index];
  const alt=layout.changes.get(focus.id);
  function at(i:number) {
    const next=Math.max(0,Math.min(n-1,i));
    setIndex(next);
    onStation(chosen[next].id);
  }
  function move(x:number) {
    if(size.current>0 && Number.isFinite(x)) at(Math.round((x/size.current-0.15)/0.7*(n-1)));
  }
  function name(row:DayEntry) {
    const change=layout.changes.get(row.id);
    if (typeof change==='number') return change===0?t('免费替代','Free instead'):title(row)+t(' · 自定',' · custom');
    return title(change??row);
  }
  const reference=typeof alt==='number'?null:alt??focus;
  const decoration=chosen.map(r=>{
    const change=layout.changes.get(r.id);
    return change&&typeof change!=='number'?change:r;
  });
  const diff=Math.abs(estimated-old);
  const delta=estimated===old
    ? (cut!=null?t('共 '+n+' 站',n+' stops'):t('和原来一样','No change'))
    : (estimated<old?t('比原来少 ','Less '):t('比原来多 ','More '))+money(diff);
  function step(direction:-1|1) {
    const disabled=index+direction<0||index+direction>=n;
    const previous=direction<0;
    return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}}
      accessibilityLabel={previous?t('上一站','Previous stop'):t('下一站','Next stop')}
      style={({pressed})=>({width:44,height:44,borderRadius:r(p,18),backgroundColor:p.card,justifyContent:'center',alignItems:'center',
        opacity:disabled?0.4:pressed?0.6:1})} onPress={()=>at(index+direction)}>
      <SymbolIcon name={previous?'chevron-back':'chevron-forward'} size={20} color={p.primary}/>
    </Pressable>;
  }
  return <>
    <ScrollView contentContainerStyle={{paddingBottom:20}}>
      <View style={{paddingHorizontal:19,paddingTop:8,gap:6}}>
        <View style={[s.between,{flexWrap:'wrap'}]}>
          <Text style={[typography.heading,{color:p.text}]}>{cut!=null?t('剪出的第三天','A third day'):t('下一次出发','Next time')}</Text>
          <Text style={[s.hint,{color:p.textSecondary}]}>{t('试算 · 未入账','Plan · Unposted')}</Text>
        </View>
        <View style={[s.between,{alignItems:'baseline',flexWrap:'wrap'}]}>
          <Price value={money(estimated)} size={32}/>
          <Text style={[typography.bodyStrong,{color:estimated===old?p.textSecondary:p.primary,flexShrink:1}]}>{delta}</Text>
        </View>
        {cut!=null&&layout.changes.size===0&&returned>0&&<Text style={[s.hint,{color:p.textSecondary}]}>
          {t('原付 ','Paid ')}{money(paid)}{t('   ·   已收回 ','   ·   Received ')}{money(returned)}
        </Text>}
        {cut!=null&&<View style={s.between}>
          <Text style={[s.hint,{color:p.textSecondary,flex:1}]}>{chosen[0].date.slice(5)}  →  {chosen[n-1].date.slice(5)}{t('   ·   依原时刻拼接','   ·   Original times')}</Text>
          <Action text={t('重新剪接','Recut')} onPress={recut} style={{paddingHorizontal:4}}/>
        </View>}
        {cap!==null&&<Text style={[s.hint,{color:p.textSecondary}]}>{t('上限 ','Limit ')}{money(cap)}
          {cap>=estimated?t('   ·   还余 ','   ·   Left '):t('   ·   超出 ','   ·   Over ')}{money(Math.abs(cap-estimated))}</Text>}
      </View>
      <View style={{marginHorizontal:16,marginTop:8}}>
        <View style={{overflow:'hidden',borderRadius:r(p,16)}} onLayout={e=>{size.current=e.nativeEvent.layout.width;}}
          accessible accessibilityRole="adjustable" accessibilityLabel={t('左右滑动查看沿途花费','Slide along the route')}
          accessibilityValue={{min:1,max:n,now:index+1,text:name(focus)+' '+money(cost(layout,focus))}}
          {...webSlider(1,n,index+1,name(focus)+' '+money(cost(layout,focus)),step=>at(index+step))}
          accessibilityActions={[{name:'increment'},{name:'decrement'}]}
          onAccessibilityAction={e=>at(index+(e.nativeEvent.actionName==='increment'?1:-1))}
          onStartShouldSetResponder={()=>n>1}
          onResponderGrant={e=>move(e.nativeEvent.locationX)}
          onResponderMove={e=>move(e.nativeEvent.locationX)}>
          <View pointerEvents="none">
            <NightRide rows={decoration} position={position} motion={motion} tall/>
          </View>
        </View>
        <View style={[s.between,{marginTop:9}]}>
          {step(-1)}
          <View style={{flex:1,alignItems:'center',gap:3}} accessibilityLiveRegion="polite">
            <Text style={[s.hint,{color:p.textSecondary,textAlign:'center'}]}>{index+1} / {n}　{multi?focus.date.slice(5)+'  ':''}{focus.time??''}</Text>
            <Text numberOfLines={2} style={[typography.heading,{color:p.text,textAlign:'center'}]}>{name(focus)}</Text>
            <Price value={t('到此共 ','So far ')+money(total(chosen.slice(0,index+1),layout))} size={15}/>
          </View>
          {step(1)}
        </View>
        {reference?<Pressable accessibilityRole="button" onPress={()=>onEntry(reference.id)}
          style={({pressed})=>[s.line,{minHeight:44,justifyContent:'center',gap:3,opacity:pressed?0.6:1}]}>
          <Text style={{fontSize:14,fontWeight:'600',color:p.primary,textAlign:'center',flexShrink:1}}>
            {(alt?t('参考 ','From '):t('沿用 ','Kept '))+dateLabel(reference.date)+'  ·  '+money(cost(layout,focus))}
          </Text>
          <SymbolIcon name="chevron-forward" size={14} color={p.primary}/>
        </Pressable>:<Text style={[s.hint,{color:p.textSecondary,textAlign:'center',paddingVertical:12}]}>{t('手填试算 ','Manual estimate ')}{money(cost(layout,focus))}</Text>}
        <View style={[s.between,{marginTop:9,marginBottom:5,paddingHorizontal:3,flexWrap:'wrap'}]}>
          <Text style={[typography.heading,{color:p.text}]}>{t('沿途花费','Stops')}</Text>
          {n>1&&<Text style={[s.hint,{color:p.textSecondary}]}>{t('左右滑动或点选一站','Slide or tap a stop')}</Text>}
        </View>
      </View>
      <View style={{marginHorizontal:10}}>
        {chosen.slice(0,limit).map((row,k)=>{
          const selected=index===k;
          const header=multi&&row.date!==chosen[k-1]?.date;
          const changed=layout.changes.has(row.id);
          return <View key={row.id}>
            {header&&<Text style={[typography.caption,{marginHorizontal:10,paddingTop:10,paddingBottom:5,color:p.textSecondary}]}>{dateLabel(row.date)}</Text>}
            {k>0&&!header&&<View style={{height:1,marginLeft:59,marginRight:9,backgroundColor:selected||index===k-1?'transparent':p.divider}}/>}
            <Pressable accessibilityRole="button" accessibilityState={{selected}} aria-pressed={selected} onPress={()=>at(k)}
              style={({pressed})=>[s.line,{borderRadius:r(p,15),gap:11,minHeight:61,paddingHorizontal:10,paddingVertical:9,backgroundColor:selected||pressed?p.primarySoft:'transparent'}]}>
              <DayIcon row={decoration[k]} size={37}/>
              <View style={{flex:1,gap:3}}>
                <Text numberOfLines={2} style={[typography.bodyStrong,{color:p.text}]}>{name(row)}</Text>
                <Text numberOfLines={2} style={[typography.caption,{color:p.textSecondary}]}>{[row.time,changed?t('原来是 ','Was ')+title(row):''].filter(Boolean).join(' · ')||'–'}</Text>
              </View>
              <View style={{maxWidth:'48%',alignItems:'flex-end'}}><Price value={money(cost(layout,row))} size={16} accent={changed}/></View>
            </Pressable>
          </View>;
        })}
        {n>limit&&<Action text={t('更多站点','More stops')} onPress={()=>more(limit+20)}/>}
      </View>
      <Text accessibilityLiveRegion="polite" style={[s.hint,{marginTop:13,marginHorizontal:20,color:error?p.danger:p.textSecondary}]}>
        {error||(saved?t('已放入票夹。','Saved. '):'')+(demo?t('示例只在本次体验保留。','Only in this session.'):
          t('保存原单编号、手填价和上限。旧价随原单更新，时间沿用原行程。','Saves references, custom prices and your limit. Historical costs follow edits. Times are from the original trip.'))}
      </Text>
    </ScrollView>
    <View style={[s.bar,{borderColor:p.divider}]}>
      <Action text={t('再调一调','Adjust')} variant="soft" style={{flex:1}} onPress={onBack}/>
      <Action text={saved?t('移出票夹','Remove'):t('放入票夹','Save plan')} variant="ink" style={{flex:1}} disabled={disabled} onPress={onStore}/>
    </View>
  </>;
}
