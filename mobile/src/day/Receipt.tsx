import React, { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { r as radius, typography } from '../theme/tokens';
import { label, t } from '../i18n';
import { usePalette } from '../store/AppContext';
import { share, type DayEntry, type StageProps } from './types';
import { tally } from './tripModel';
import { Action, dateLabel, Price, Rip, s, typeOfReturn } from './Paper';
import { DayIcon, SymbolIcon, WorldBanner } from './Look';

type ReceiptProps=StageProps & {
  day: DayEntry[];
  chosen: DayEntry[];
  focal: number;
  toggle: (r:DayEntry)=>void;
  chooseDays: ()=>void;
  selectAll: ()=>void;
  saved: boolean;
  print: ()=>void;
  remix: ()=>void;
  shelf: ()=>void;
};

export function daysTitle(rows:DayEntry[]) {
  const a=rows[0]?.date;
  const b=rows[rows.length-1]?.date;
  if(!a || !b) return t('选一天','Pick a day');
  return a===b? dateLabel(a) : t(new Set(rows.map(r=>r.date)).size+' 天合票','Combined days');
}

function Mark({checked}:{checked:boolean}) {
  const p=usePalette();
  return <View style={{position:'absolute',right:-3,bottom:-3,backgroundColor:p.bg,borderRadius:12}}>
    <SymbolIcon name={checked?'checkmark-circle':'ellipse-outline'} size={19} color={checked?p.primary:p.textSecondary}/>
  </View>;
}

export function Breakdown({rows,money}:Pick<StageProps,'rows'|'money'>) {
  const {paid,returned,pending}=tally(rows);
  const p=usePalette();
  return <View style={{gap:4}}>
    <View style={{flexDirection:'row',gap:6,flexWrap:'wrap',justifyContent:'space-between'}}>
      <Text style={[s.hint,{color:p.textSecondary}]}>{t('原支出 ','Paid ')}{money(paid)}</Text>
      <Text style={[s.hint,{color:p.textSecondary}]}>{t('已收回 ','Received ')}{money(returned)}</Text>
    </View>
    {pending>0 && <Text style={[s.hint,{color:p.textSecondary}]}>{t('另有 ','Another ')}{money(pending)}{t(' 未到账，未抵扣',' outstanding, not deducted')}</Text>}
  </View>;
}

export function Receipt({day,chosen,toggle,chooseDays,selectAll,saved,print,remix,shelf,onEntry,title,money}:ReceiptProps) {
  const p=usePalette();
  const [count,more]=useState(24);
  const [explain,setExplain]=useState(false);
  const included=new Set(chosen.map(r=>r.id));
  const {net,paid,returned,pending}=tally(chosen);
  const multi=day[0]?.date!==day[day.length-1]?.date;
  const summary=[
    {label:t('原支出','Paid'), value:money(paid)},
    {label:t('已收回','Received'),value:money(returned)}
  ];
  const large=summary.some(item=>item.value.length>9);
  return <>
    <ScrollView contentContainerStyle={{paddingBottom:18}}>
      <WorldBanner height={146} petSize={118}>
        <Pressable accessibilityRole="button" aria-expanded={explain} accessibilityState={{expanded:explain}}
          onPress={()=>setExplain(!explain)} style={({pressed})=>({opacity:pressed?0.7:1,gap:7,paddingVertical:6})}>
          <View style={[s.line,{gap:5}]}>
            <Text style={{fontSize:14,fontWeight:'500',color:p.textSecondary}}>{t('我出了','My share')}</Text>
            <SymbolIcon name={explain?'chevron-up':'chevron-down'} size={15} color={p.textSecondary}/>
          </View>
          <View accessibilityLiveRegion="polite" style={{alignItems:'flex-start'}}>
            <Price value={money(net)} size={35}/>
          </View>
          <View style={{flexDirection:large?'column':'row',gap:large?4:14}}>
            {summary.map(item=><View key={item.label} style={large?[s.line,{flexWrap:'wrap'}]:{flex:1,gap:1}}>
              <Text style={{fontSize:12,color:p.textSecondary}}>{item.label}</Text>
              <Price value={item.value} size={14}/>
            </View>)}
          </View>
        </Pressable>
      </WorldBanner>
      {(explain || pending>0)&&<View style={{marginHorizontal:20,paddingVertical:9,gap:6}}>
        {pending>0&&<Text style={[s.hint,{color:p.textSecondary}]}>{t('另有 ','Another ')}{money(pending)}{t(' 未到账，未抵扣',' outstanding, not deducted')}</Text>}
        {explain&&<Text style={[s.hint,{color:p.textSecondary}]}>{t('只扣已关联的到账款，包含跨月回款。小票按原消费日归集，账本和预算仍按原支出统计。','Only linked payments count, even if received later. Your ledger and budget keep the full expense.')}</Text>}
      </View>}
      <View style={[s.between,{marginHorizontal:20,marginTop:4,flexWrap:'wrap'}]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('换一天或拼几天','Choose dates')}
          onPress={chooseDays} style={[s.line,{gap:6,minHeight:44,flexShrink:1}]}>
          <SymbolIcon name="calendar-outline" size={18} color={p.text}/>
          <Text style={[typography.heading,{color:p.text,flexShrink:1}]}>{daysTitle(day)}</Text>
          <SymbolIcon name="chevron-down" size={15} color={p.textSecondary}/>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={shelf} style={[s.line,{minHeight:44,gap:5}]}>
          <SymbolIcon name="bookmark-outline" size={17} color={p.primary}/>
          <Text style={{fontSize:14,fontWeight:'600',color:p.primary}}>{t('票夹','Passes')}</Text>
        </Pressable>
      </View>
      <View style={[s.between,{paddingLeft:20,paddingRight:10}]}>
        <Text style={[typography.caption,{color:p.textSecondary}]}>{t('计入这一趟','Included')}  {chosen.length} / {day.length}</Text>
        <Action text={day.length===chosen.length?t('全不选','Clear'):t('全选','All')} onPress={selectAll} style={{minHeight:40,paddingVertical:3}}/>
      </View>
      {day.slice(0,count).map((row,i)=>{
        const yes=included.has(row.id);
        const heading=multi&&row.date!==day[i-1]?.date;
        const amount=money(share(row));
        const long=amount.length>10||money(row.amount).length>10;
        return <View key={row.id}>
          {heading&&<Text style={[typography.caption,{color:p.textSecondary,marginHorizontal:20,marginTop:12}]}>{dateLabel(row.date)}</Text>}
          {i>0&&!heading&&<View style={{height:1,backgroundColor:p.divider,marginLeft:70,marginRight:20}}/>}
          <View style={{flexDirection:'row',alignItems:'center',paddingLeft:18,paddingRight:4}}>
            <Pressable accessibilityRole="checkbox" aria-checked={yes} accessibilityState={{checked:yes}} onPress={()=>toggle(row)}
              style={({pressed})=>[s.line,{flex:1,minHeight:62,gap:12,paddingVertical:10,opacity:pressed?0.6:1}]}>
              <View>
                <View style={{opacity:yes?1:0.52}}><DayIcon row={row} size={39}/></View>
                <Mark checked={yes}/>
              </View>
              <View style={{flex:1,flexDirection:long?'column':'row',alignItems:long?'flex-start':'center',gap:long?4:8}}>
                <View style={long?{gap:3}:{flex:1,gap:3}}>
                  <Text numberOfLines={2} style={[typography.bodyStrong,{color:yes?p.text:p.textSecondary,textDecorationLine:yes?'none':'line-through'}]}>{title(row)}</Text>
                  <View style={{flexDirection:'row',columnGap:7,rowGap:2,flexWrap:'wrap'}}>
                    <Text numberOfLines={1} style={[typography.caption,{color:p.textSecondary,maxWidth:'100%'}]}>
                      {[label(row.category),row.time].filter(Boolean).join(' · ')}
                    </Text>
                    {!!row.received&&<Text style={[typography.caption,{color:p.textSecondary,fontVariant:['tabular-nums']}]}>
                      {typeOfReturn(row)} −{money(row.received)}
                    </Text>}
                  </View>
                </View>
                <View style={{maxWidth:long?'100%':'47%',alignItems:long?'flex-start':'flex-end',gap:2}}>
                  <Text style={[s.digits,{fontWeight:'600',fontSize:16,color:yes?p.text:p.textSecondary,textDecorationLine:yes?'none':'line-through'}]}>{amount}</Text>
                  {!!row.received&&<Text style={[s.hint,{color:p.textSecondary}]}>{t('付 ','Paid ')}{money(row.amount)}</Text>}
                </View>
              </View>
            </Pressable>
            <Pressable accessibilityLabel={t('看原单 ','Open ')+title(row)} accessibilityRole="button" onPress={()=>onEntry(row.id)}
              style={{width:44,minHeight:52,alignItems:'center',justifyContent:'center'}}>
              <SymbolIcon name="chevron-forward" size={17} color={p.textSecondary}/>
            </Pressable>
          </View>
        </View>;
      })}
      {day.length>count&&<Action text={t('再看 24 笔','Show 24 more')} onPress={()=>more(count+24)}/>}
      <Text style={[s.hint,{color:p.textSecondary,marginHorizontal:20,marginTop:14}]}>{t('点一行取舍，点右侧箭头看原单。勾选不改账。','Tap a row to include it or the arrow for the original. Entries stay unchanged.')}</Text>
    </ScrollView>
    <View style={[s.bar,{backgroundColor:p.bg,borderColor:p.divider}]}>
      <Action variant="soft" text={saved?t('查看票根','My pass'):t('印张票根','Print pass')} onPress={print} disabled={!chosen.length} style={{flex:1}}/>
      <Action variant="ink" text={t('下次，换一站','Remix a stop')} onPress={remix} disabled={!chosen.length} style={{flex:1.45}}/>
    </View>
  </>;
}

export function PrintPass({chosen,money,motion,demo,title,saved,onStore,disabled,error,remix}:Pick<ReceiptProps,
  'chosen'|'money'|'motion'|'demo'|'title'|'saved'|'remix'> & {onStore:()=>void;disabled:boolean;error:string}) {
  const p=usePalette();
  const [progress]=useState(()=>new Animated.Value(motion?0:1));
  useEffect(()=>{
    if (!motion) {progress.setValue(1);return;}
    const print=Animated.timing(progress,{toValue:1,duration:330,useNativeDriver:Platform.OS!=='web'});
    print.start();
    return ()=>print.stop();
  },[progress,motion]);
  const paid=tally(chosen);
  const emphasis=chosen.find(r=>r.note && r.received>0)??chosen[0];
  const [limit,more]=useState(30);
  if (!emphasis) return null;
  const first=chosen[0], last=chosen[chosen.length-1];
  const single=first.date===last.date;
  const sum=chosen.reduce((v,r)=>(v*7+Math.abs(r.id))%10000,0);
  return <>
    <ScrollView contentContainerStyle={{paddingHorizontal:16,paddingTop:16,paddingBottom:24}}>
      <View style={{overflow:'hidden',borderRadius:radius(p,20)}}>
        <Animated.View style={{transform:[{translateY:progress.interpolate({inputRange:[0,1],outputRange:[-220,0]})}],opacity:progress}}>
          <View style={{backgroundColor:p.card,borderRadius:radius(p,20),overflow:'hidden',borderWidth:1,borderColor:p.border}}>
            <WorldBanner height={136} petSize={100}>
              <Text style={[s.hint,{color:p.textSecondary}]}>{demo?t('示例 · 纪念票根','Sample · Day pass'):t('纪念票根','Day pass')}  #{String(sum).padStart(4,'0')}</Text>
              <Text numberOfLines={2} style={[typography.title,{marginVertical:5,color:p.text}]}>{title(emphasis)}</Text>
              <Text style={[s.hint,{color:p.textSecondary}]}>{single?
                t(first.date.slice(0,4)+'年'+daysTitle(chosen),daysTitle(chosen)+' · '+first.date.slice(0,4)):
                first.date+' — '+last.date}</Text>
              <Text style={[s.hint,{color:p.textSecondary}]}>{single?
                (first.time||'–')+(first.id===last.id?'':' — '+(last.time||'–')):daysTitle(chosen)}  ·  {chosen.length} {t('站',chosen.length===1?'stop':'stops')}</Text>
            </WorldBanner>
            <View style={{paddingHorizontal:16,paddingVertical:11}}>
              {chosen.slice(0,limit).map(row=><View key={row.id} style={[s.line,{gap:10,paddingVertical:7}]}>
                <DayIcon row={row} size={33}/>
                <View style={{flex:1,gap:2}}>
                  <Text numberOfLines={2} style={[typography.bodyStrong,{color:p.text}]}>{title(row)}</Text>
                  <Text style={[s.hint,{color:p.textSecondary}]}>{single?row.time||'–':row.date.slice(5)}</Text>
                </View>
                <View style={{alignItems:'flex-end',maxWidth:'48%'}}><Price value={money(share(row))} size={15}/></View>
              </View>)}
              {chosen.length>limit&&<Action text={t('其余 '+(chosen.length-limit)+' 笔','More entries')} onPress={()=>more(limit+30)}/>}
            </View>
            <Rip/>
            <View style={{padding:16,gap:7}}>
              <Breakdown rows={chosen} money={money}/>
              <View style={s.between}>
                <Text style={[s.type,{color:p.text}]}>{t('个人承担','My share')}</Text>
                <Price value={money(paid.net)} size={27}/>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
      <Text accessibilityLiveRegion="polite" style={[s.hint,{color:error?p.danger:p.textSecondary,marginTop:16,textAlign:'center'}]}>
        {error || (saved?t('已放入票夹。','Saved. '):'')}{error?'':demo?t('示例票只在本次体验中保留。','Sample passes stay in this session only.'):t('只收藏原单编号，原单和回款变动时会重新计算。','Only entry references are saved. Totals follow edits and repayments.')}
      </Text>
    </ScrollView>
    <View style={[s.bar,{borderColor:p.divider}]}>
      <Action text={saved?t('移出票夹','Remove'):t('放入票夹','Save pass')} onPress={onStore} disabled={disabled} variant={saved?'soft':'ink'} style={{flex:1}}/>
      <Action variant={saved?'ink':'soft'} text={t('换一站','Remix')} onPress={remix} style={{flex:1}}/>
    </View>
  </>;
}
