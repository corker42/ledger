import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { t } from '../i18n';
import { usePalette } from '../store/AppContext';
import type { DayEntry, StageProps } from './types';
import { canJoin, clockText, film, initialCut, minuteOf, nextCut, pickEnd, spliceAt, type Film } from './splice';
import { cost, freshLayout, total, type Layout } from './tripModel';
import { r } from '../theme/tokens';
import { DayIcon, SymbolIcon, webSlider } from './Look';
import { Action, Price, dateLabel, s } from './Paper';

export interface CutSpec {
  a:string;
  b:string;
  origin:'pairs'|'dates'|'plan';
  at?:number;
  kept?:number[];
}
type Props=Pick<StageProps,'rows'|'money'|'title'>&{
  spec:CutSpec;
  onFinish:(entries:DayEntry[],minute:number)=>void;
  onCombine:()=>void;
  onBack:()=>void;
  preview?:(chosen:DayEntry[])=>Layout;
  previousChanges:number;
};

function CutWindow({first,second,at,move,ends}:{
  ends?:string;
  first:Film;second:Film;at:number;move:(at:number)=>void;
}) {
  const p=usePalette();
  const [width,resize]=useState(0);
  const start=first.first+1,end=second.last;
  const span=end-start;
  const ratio=span?0.08+0.84*(at-start)/span:0.5;
  const seam=width*ratio;
  const timeLabel=ends??clockText(at);
  const earlier=nextCut(first,second,at,-1);
  const later=nextCut(first,second,at,1);
  const stepCut=(step:1|-1)=>{
    const next=step>0?later:earlier;
    if(next!=null && next!==at) move(next);
  };

  function drag(x:number) {
    if (!Number.isFinite(x)||!width||!span) return;
    // A manually chosen pair can meet between five-minute ticks. Ignore touch
    // jitter on its thumb before rounding, or a tap alone could change the plan.
    if (ends && Math.abs(x-seam)<8) return;
    const value=start+(x/width-0.08)*span/0.84;
    const next=Math.max(start,Math.min(end,Math.round(value/5)*5));
    if(next!==at) move(next);
  }
  return <>
    <View style={{height:48,marginHorizontal:10,justifyContent:'center'}}
      onLayout={e=>resize(e.nativeEvent.layout.width)}
      accessible accessibilityRole="adjustable" accessibilityLabel={t('拖动分界线，改变换场时刻','Drag to change the cut time')}
      accessibilityValue={{min:start,max:end,now:at,text:timeLabel}}
      {...webSlider(start,end,at,timeLabel,stepCut)}
      accessibilityActions={[{name:'increment'},{name:'decrement'}]}
      onAccessibilityAction={e=>{
        if(e.nativeEvent.actionName==='increment') stepCut(1);
        if(e.nativeEvent.actionName==='decrement') stepCut(-1);
      }}
      onStartShouldSetResponder={()=>span>0}
      onResponderGrant={e=>drag(e.nativeEvent.locationX)}
      onResponderMove={e=>drag(e.nativeEvent.locationX)}>
      {width>0&&<View pointerEvents="none" style={{width,height:44,justifyContent:'center'}}>
        <View style={{height:5,marginHorizontal:'8%',borderRadius:4,backgroundColor:p.divider,overflow:'hidden'}}>
          <View style={{height:5,width:seam-width*.08,backgroundColor:p.primary}}/>
        </View>
        <View style={{position:'absolute',left:seam-20,top:4,width:40,height:36,
          alignItems:'center',justifyContent:'center',backgroundColor:p.primary,borderRadius:r(p,18)}}>
          <SymbolIcon name="swap-horizontal" size={21} color={p.onPrimary}/>
        </View>
      </View>}
    </View>
    <View style={[s.between,{paddingHorizontal:13,paddingBottom:12}]}>
      <Action variant="soft" text="‹" a11y={t('换场再早一段','Earlier cut')} style={{minWidth:44}}
        disabled={earlier==null} onPress={()=>stepCut(-1)}/>
      <View style={{alignItems:'center',flex:1}}>
        <Text style={[s.digits,{fontSize:ends?17:23,color:p.text,textAlign:'center'}]}>{timeLabel}</Text>
        <Text style={[s.hint,{color:p.textSecondary,textAlign:'center'}]}>{earlier==null&&later==null?
          t('两段刚好接上了','One combination fits'):t('拖动调整时间','Drag to change time')}</Text>
      </View>
      <Action variant="soft" text="›" a11y={t('换场再晚一段','Later cut')} style={{minWidth:44}}
        disabled={later==null} onPress={()=>stepCut(1)}/>
    </View>
  </>;
}

export default function Splice({rows,title,money,spec,onBack,onFinish,onCombine,preview,previousChanges}:Props) {
  const p=usePalette();
  const narrow=useWindowDimensions().width<360;
  const a=useMemo(()=>film(rows,spec.a),[rows,spec.a]);
  const b=useMemo(()=>film(rows,spec.b),[rows,spec.b]);
  const initial=useMemo(()=>spec.at!=null?{reverse:false,at:spec.at}:initialCut(a,b),[spec.at,a,b]);
  const [{reverse,at},setCut]=useState(initial);
  const [first,second]=reverse?[b,a]:[a,b];
  const [kept,retain]=useState<Set<number>|null>(()=>spec.kept?new Set(spec.kept):null);
  const [notice,setNotice]=useState('');
  const [limit,more]=useState(14);
  const missing=first.dateOnly+second.dateOnly;
  if(!canJoin(first,second)) return <View style={{flex:1,justifyContent:'center',padding:20,gap:14}}>
    <Text style={[s.title,{color:p.text}]}>{t('两段还接不起来','These reels overlap')}</Text>
    <Text style={[s.hint,{color:p.textSecondary}]}>{missing?
      t('有些账单缺少时间，没法从两天各挑一段。可以先把原票放在一起看。','Some entries lack times. Try a combined receipt instead.'):
      t('两个日子都记在同一分钟。换一对，或先把原票放在一起看。','Both days have the same time. Try another pair or a combined receipt.')}</Text>
    <Action text={t('合看两天的小票','Combine receipts')} variant="ink" onPress={onCombine}/>
    <Action text={t('返回重选','Back')} onPress={onBack}/>
  </View>;
  const current=spliceAt(first,second,at);
  const chosen=kept ? current.all.filter(r=>kept.has(r.id)):current.all;
  const left=chosen.filter(r=>r.date===first.date);
  const right=chosen.filter(r=>r.date===second.date);
  const selected=new Set(chosen.map(r=>r.id));
  const end=left[left.length-1],start=right[0];
  const enough=!!(end&&start);
  const layout=preview?.(chosen)??freshLayout();
  const subtotal=(list:DayEntry[])=>money(total(list,layout));
  const adjustedTitle=(row:DayEntry)=>{
    const other=layout.changes.get(row.id);
    return other==null?title(row):typeof other==='number'?title(row)+t(' · 自定',' · custom'):'↪ '+title(other);
  };
  function reset(value:number,flip=false) {
    setCut({reverse:flip?!reverse:reverse,at:value});
    retain(null);
    setNotice('');
  }
  function select(side:'left'|'right',id:number) {
    if (!end||!start) return;
    const pair=pickEnd(first,second,end.id,start.id,side,id);
    if (!pair) return;
    setCut({reverse,at:pair.at});
    retain(new Set(pair.all.map(row=>row.id)));
    setNotice(pair.adjusted?(side==='left'?t('时间重叠，后段改从下一站接。','Overlap. Moved the start later.'):
      t('时间重叠，前段提前结束。','Overlap. Moved the end earlier.')):'');
  }
  function column(reel:Film,side:'left'|'right') {
    const early=side==='left';
    const edge=early?end:start;
    return <View style={{flex:1}}>
      <Text style={[s.type,{color:p.text,paddingHorizontal:6,paddingBottom:8,paddingTop:3}]}>
        {early?t('前段留到','Keep through'):t('后段从这里接','Resume from')}
      </Text>
      {reel.entries.slice(0,limit).map(row=>{
        const here=edge?.id===row.id;
        const active=selected.has(row.id);
        const disabled=early?minuteOf(row)!>=second.last:minuteOf(row)!<=first.first;
        const replacement=layout.changes.get(row.id);
        const shown=replacement!=null&&typeof replacement!=='number'?replacement:row;
        return <Pressable key={row.id} accessibilityRole="radio" aria-checked={here} accessibilityState={{checked:here,disabled}}
          accessibilityLabel={(early?t('留到 ','End at '):t('从这里接 ','Start at '))+adjustedTitle(row)+' '+row.time+' '+money(cost(layout,row))}
          disabled={disabled} onPress={()=>select(side,row.id)}
          style={({pressed})=>({minHeight:64,justifyContent:'center',paddingHorizontal:7,paddingVertical:7,
            backgroundColor:here?p.primarySoft:'transparent',opacity:pressed?0.65:disabled?0.45:active?1:0.68,
            borderRadius:r(p,13),borderWidth:1,borderColor:here?p.primary:'transparent'})}>
          <View style={[s.line,{gap:5}]}>
            <View>
              <DayIcon row={shown} size={narrow?22:26}/>
              {shown!==row&&<View style={{position:'absolute',right:-2,bottom:-3,borderRadius:7,
                padding:1,backgroundColor:p.primary}}>
                <SymbolIcon name="swap-horizontal" color={p.onPrimary} size={12}/>
              </View>}
            </View>
            <Text numberOfLines={2} style={{fontSize:narrow?13:14,fontWeight:active?'600':'400',flex:1,
              color:active?p.text:p.textSecondary}}>{shown===row?adjustedTitle(row):title(shown)}</Text>
          </View>
          <View style={[s.between,{gap:3,flexWrap:'wrap',marginTop:3}]}>
            <Text style={[s.hint,{color:p.textSecondary}]}>{row.time?.slice(0,5)}</Text>
            <Text style={[s.hint,s.digits,{color:here?p.primary:active?p.text:p.textSecondary,flexShrink:1}]}>{money(cost(layout,row))}</Text>
          </View>
        </Pressable>;
      })}
    </View>;
  }
  return <>
    <ScrollView contentContainerStyle={{paddingBottom:18}}>
      <View style={s.paper}>
        <View style={{backgroundColor:p.card,borderColor:p.border,borderWidth:0.7,borderRadius:r(p,18),overflow:'hidden'}}>
          <View style={[s.between,{paddingHorizontal:13,paddingVertical:10}]}>
            <View style={{flex:1}}>
              <Text style={[s.hint,{color:p.textSecondary}]}>{dateLabel(first.date)}</Text>
              <Price value={subtotal(left)} size={17}/>
            </View>
            {canJoin(second,first)?<Action text="⇄" variant="soft" a11y={t('交换前后两天','Swap reels')} onPress={()=>reset(Math.max(second.first+1,Math.min(first.last,at)),true)}/>:
              <Text style={[s.type,{color:p.primary}]}>→</Text>}
            <View style={{flex:1,alignItems:'flex-end'}}>
              <Text style={[s.hint,{color:p.textSecondary,textAlign:'right'}]}>{dateLabel(second.date)}</Text>
              <Price value={subtotal(right)} size={17}/>
            </View>
          </View>
          <CutWindow first={first} second={second} at={at} move={value=>reset(value)}
            ends={kept&&enough?end.time?.slice(0,5)+'  →  '+start.time?.slice(0,5):undefined}/>
        </View>
        <View style={{marginTop:10}}>
          <View style={{flexDirection:'row',gap:12}}>
            {column(first,'left')}
            {column(second,'right')}
          </View>
          {limit<Math.max(first.entries.length,second.entries.length)&&<Action text={t('更多站点','More stops')} onPress={()=>more(limit+20)}/>}
        </View>

        <Text style={[s.hint,{color:p.textSecondary,marginTop:12}]}>{t('左右各选一站，灰色的账不计入。','Choose the last and first stops. Dimmed entries are excluded.')}</Text>
        {missing>0&&<Text style={[s.hint,{color:p.warning}]}>{t(missing+' 笔没写时间，未参与剪接。',missing+' untimed entries excluded.')}</Text>}
        {kept&&<Action text={t('改回时间分界','Use one cut')} onPress={()=>reset(at)}/>}
      </View>
    </ScrollView>
    <View style={[s.bar,{borderColor:p.border}]}>
      <View style={{flex:1}} accessibilityLiveRegion="polite">
        <Text style={[s.hint,{color:enough?p.textSecondary:p.warning}]}>{notice|| (enough?
          t('预计  ·  '+chosen.length+' 站','Estimate  ·  '+chosen.length+' stops'):t('两天各留一站','Keep both days'))}</Text>
        <Price value={subtotal(chosen)} accent size={20}/>
        {!!previousChanges&&<Text style={[s.hint,{color:p.textSecondary}]}>
          {t('保留换站 ','Swaps kept ')}{layout.changes.size} / {previousChanges}
        </Text>}
      </View>
      <Action variant="ink" text={t('印成下次票','Make a plan')} onPress={()=>onFinish(chosen,at)} disabled={!enough} style={{flex:1}}/>
    </View>
  </>;
}
