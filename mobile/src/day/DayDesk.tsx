import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Segmented } from '../components/ui';
import { typography, r } from '../theme/tokens';
import { DayIcon, SymbolIcon } from './Look';
import { t, label } from '../i18n';
import { ReadAloud } from '../speech/ReadAloud';
import type { Narration } from '../speech/narration';
import { usePalette } from '../store/AppContext';
import { adaptHistory, exactMoney, passKey, remember, joinDates, resolvePass, freshLayout, total, tally, type Pass, type Plan } from './tripModel';
import { decimal } from '../utils/money';
import { share, type DayEntry, type StageProps } from './types';
import { Receipt, PrintPass, Breakdown, daysTitle } from './Receipt';
import { Action, caption, dateLabel, Price, Rip, s } from './Paper';
import Mix, { asPrice } from './Mix';
import Itinerary from './Itinerary';
import { DemoUses } from './UseBook';
import Together from './Together';
import TwoDays from './TwoDays';
import Splice, { type CutSpec } from './CutScreen';
import { minuteOf, validCut } from './splice';

export type ViewName = 'trip'|'pairs'|'together'|'mix'|'print'|'dates'|'shelf'|'plan'|'uses'|'cut';
export interface Resume { dates:string[]; pass:Pass; view:ViewName; history:Plan[]; station?:number }
interface DeskProps {
  rows: readonly DayEntry[];
  demo: boolean;
  motion: boolean;
  symbol: string;
  source: string;
  month: string;
  span: 1|3;
  passes: Pass[];
  anchor?: number;
  restored?: Pass;
  resume?: Resume;
  active?: boolean;
  onClose: ()=>void;
  onSource: ()=>void;
  onTheme?: ()=>void;
  onRead: (id:number, draft:Resume)=>void;
  onUses?: (draft:Resume)=>void;
  onWindow: (pass:Pass)=>void;
  onStore: (passes:Pass[], draft:Resume)=>Promise<void>;
  onView?: (view:ViewName)=>void;
}

function DayList({rows,active,choose,add,money}:{
  rows:readonly DayEntry[]; active:string[]; choose:(date:string)=>void;add:(date:string)=>void;
  money:(n:number)=>string;
}) {
  const p=usePalette();
  const days=new Map<string,DayEntry[]>();
  for (const r of rows) {
    if (!days.has(r.date)) days.set(r.date,[]);
    days.get(r.date)!.push(r);
  }
  return <>
    <ScrollView contentContainerStyle={{padding:16}}>
      <Text style={[s.title,{color:p.text}]}>{t('这趟去了几天？','One day or more?')}</Text>
      <Text style={[s.hint,{color:p.textSecondary,marginVertical:10}]}>{t('点日期只看那天，点右侧把几天的账拼到一张票上。','Tap a date to open it, or combine dates on the right.')}</Text>
      {Array.from(days,([date,list])=>
        <View key={date} style={[s.line,{borderBottomWidth:1,borderColor:p.border,paddingVertical:6}]}>
          <Pressable accessibilityRole="button" onPress={()=>choose(date)} style={{flex:1,minHeight:48,justifyContent:'center',gap:5}}>
            <View style={s.between}>
              <Text style={[s.type,{color:p.text}]}>{dateLabel(date)}</Text>
              <Price value={money(tally(list).net)} size={14}/>
            </View>
            <Text style={[s.hint,{color:p.textSecondary}]} numberOfLines={1}>{list.slice(0,4).map(caption).join(' · ')}</Text>
          </Pressable>
          <Action variant={active.includes(date)?'soft':'quiet'} text={active.includes(date)?t('移出','Drop'):t('拼入','Join')}
            onPress={()=>add(date)} disabled={active.includes(date)&&active.length===1}/>
        </View>)}
    </ScrollView>
  </>;
}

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

export default function DayDesk({ rows, demo, motion, symbol, source, month, span, passes,
  anchor, restored, resume, active=true, onClose, onSource, onTheme, onRead, onWindow, onStore, onUses, onView }:DeskProps) {
  const p=usePalette();
  const byId=useMemo(()=>new Map(rows.map(row=>[row.id,row])),[rows]);
  const starter=(anchor!=null?byId.get(anchor):null)??rows[0];
  const first=resume?.pass??restored;
  const [initial]=useState(()=>first?resolvePass(first,byId):null);
  const [view,setView]=useState<ViewName>(()=>!first?(demo?'pairs':'trip'):!initial?(resume?'trip':'shelf'):
    resume?.view??(first.plan?'plan':'print'));
  const [dates,setDates]=useState(()=>{
    if (!first || (!resume&&!initial)) return [starter.date];
    const current=first.ids.flatMap(id=>byId.has(id)?[byId.get(id)!.date]:[]);
    const available=new Set(rows.map(r=>r.date));
    const live=[...new Set([...(resume?.dates??[]),...current])].filter(d=>available.has(d));
    return live.length?live:[starter.date];
  });
  const [selected,setSelected]=useState(()=>new Set(first&&(resume||initial)?first.ids.filter(id=>byId.has(id)):
    rows.filter(row=>row.date===starter.date).map(row=>row.id)));
  const [history,setHistory]=useState(()=>{
    if (initial&&resume) {
      const chain=adaptHistory(resume.history,resume.pass,byId);
      if (chain.length) return chain;
    }
    return [initial&&first?.plan?initial:freshLayout(anchor!=null&&selected.has(anchor)?anchor:undefined)];
  });
  const station=useRef(resume?.station);
  const exitItems=useRef<(()=>void)|null>(null);
  const rememberExit=useCallback((close:(()=>void)|null)=>{exitItems.current=close;},[]);
  useEffect(()=>{onView?.(view);},[view,onView]);
  const [goal,setGoal]=useState(()=>initial&&first?.plan?.cap!=null?decimal(first.plan.cap):'');
  const [seen,setSeen]=useState<Set<ViewName>>(()=>new Set([view]));
  const layout=history[history.length-1];
  const [focal,setFocal]=useState(anchor??(demo?-2:starter.id));
  const [stub,setStub]=useState<DayEntry>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [remove,setRemove]=useState('');
  const [calendar,setCalendar]=useState<string[]>([]);
  const [film,setFilm]=useState<CutSpec>();
  const [cut,setCut]=useState(initial?first?.plan?.cut:undefined);
  const [message,setMessage]=useState(first&&!initial?t('部分原单已移出、删除或回款发生变化，请重新核对。','Some entries changed or left this period. Please check the selection.'):
    anchor!=null&&!byId.has(anchor)?t('这笔支出已变更，当前显示最近一天。','That expense changed. Showing the latest day.'):'');
  const money=(n:number)=>exactMoney(n,symbol);
  const day=useMemo(()=>rows.filter(r=>dates.includes(r.date)).sort((a,b)=>a.date.localeCompare(b.date)),[rows,dates]);
  const actual=useMemo(()=>day.filter(r=>selected.has(r.id)),[day,selected]);
  const chosen=useMemo(()=>cut==null?actual:actual.slice().sort((a,b)=>minuteOf(a)!-minuteOf(b)!),[actual,cut]);
  const original={ids:actual.map(r=>r.id),span,month};
  const planned={ids:chosen.map(r=>r.id),span,month,plan:remember(layout,asPrice(goal),cut)};
  const pass:Pass=view==='plan'?planned:original;
  const currentKey=passKey(pass);
  const isSaved=passes.some(old=>passKey(old)===currentKey);
  const snapshot=():Resume=>({view,dates,pass:planned,
    history:history.map(step=>remember(step,null)),station:station.current});
  const tabs={trip:t('这一趟','Trip'),pairs:t('两天盲选','Two days'),together:t('总是一起','Together'),uses:t('用回来','Use days')};
  const titles={...tabs,cut:t('剪出第三天','Cut a third day'),mix:t('下次，换一站','Remix'),dates:t('选日期','Dates'),print:t('纪念票根','Day pass'),shelf:t('票夹','Passes'),plan:t('下次票','Trip plan')};
  const main=view==='trip'||view==='pairs'||view==='together'||view==='uses';
  function go(next:ViewName) {
    if (!seen.has(next)) setSeen(new Set([...seen,next]));
    setView(next);setError('');setMessage('');setRemove('');
  }
  function back() {
    if (stub) setStub(undefined);
    else if (view==='cut'&&film) go(film.origin);
    else if (view==='uses'&&exitItems.current) exitItems.current();
    else if (main) onClose();
    else go(view==='plan'?'mix':'trip');
  }
  useEffect(()=>{
    if (!active || Platform.OS!=='android') return;
    const event=BackHandler.addEventListener('hardwareBackPress',()=>{
      if(main&&!stub&&!(view==='uses'&&exitItems.current)) return false;
      back();return true;
    });
    return ()=>event.remove();
  });

  function replaceSelection(ids:Set<number>, ticket?:Pass) {
    setSelected(ids);
    setCut(ticket?.plan?.cut);
    if (!ticket&&[...ids].some(id=>selected.has(id))) {
      const plans=history.map(step=>remember(step,null));
      const next=adaptHistory(plans,{month,span,ids:[...ids]},byId);
      if (station.current!=null&&!ids.has(station.current)) station.current=undefined;
      if (next.length) {
        setHistory(next);
        if ([...layout.changes].some(([id,c])=>ids.has(id)&&typeof c!=='number'&&ids.has(c.id))) {
          setMessage(t('参考的旧账也入了票，该站已恢复原价。','A source was included as a stop. Its substitution was cleared.'));
        }
        return;
      }
    }
    station.current=undefined;
    const prior=ticket?.plan?resolvePass(ticket,byId):null;
    setHistory([prior??freshLayout(anchor!=null&&ids.has(anchor)?anchor:undefined)]);
    setGoal(ticket?.plan?.cap!=null?decimal(ticket.plan.cap):'');
  }
  function start(nextDates:string[], ticket?:Pass, combine=false) {
    const all=ticket?.ids??(combine?joinDates(rows,dates,selected,nextDates):rows.filter(r=>nextDates.includes(r.date)).map(r=>r.id));
    setDates(nextDates);
    go(ticket?.plan?'plan':ticket?'print':'trip');
    if (ticket || passKey({month,span,ids:all})!==passKey(original)) replaceSelection(new Set(all),ticket);
    setFocal(all[0]??0);
  }
  function cutDays(a:string,b:string,origin:CutSpec['origin']) {
    setFilm(origin==='plan'?{a,b,origin,at:cut,kept:planned.ids}:{a,b,origin});
    go('cut');
  }
  function cutLayout(entries:DayEntry[]) {
    const ids=entries.map(r=>r.id);
    return adaptHistory([remember(layout,null)],{month,span,ids},byId)[0]??freshLayout();
  }
  function finishCut(entries:DayEntry[],at:number) {
    if(!validCut(entries,at)) return;
    const ids=entries.map(r=>r.id);
    const redo=film?.origin==='plan';
    const next=redo?adaptHistory(history.map(step=>remember(step,null)),{month,span,ids},byId):[];
    setDates([...new Set(entries.map(r=>r.date))]);
    setSelected(new Set(ids));setCut(at);
    setHistory(next.length?next:[freshLayout()]);
    if(!redo) setGoal('');
    station.current=entries[0].id;
    go('plan');
  }
  function include(r:DayEntry) {
    setMessage('');
    const ids=new Set(selected);
    if (ids.has(r.id)) ids.delete(r.id);
    else ids.add(r.id);
    replaceSelection(ids);
    setFocal(r.id);
  }
  async function store(current:Pass) {
    if(saving) return;
    const keep=passes.filter(old=>passKey(old)!==passKey(current));
    const adding=keep.length===passes.length;
    if(adding && passes.length>=36) {
      setError(t('票夹满了，移出一张再保存。','Your 36 passes are full. Remove one to save another.'));
      return;
    }
    setSaving(true); setError('');
    try {
      await onStore(adding?[current,...keep]:keep,snapshot());
      setRemove('');
    } catch {
      setError(t('没能更新票夹，原票仍在，请重试。','Could not update passes. Please retry.'));
    } finally {setSaving(false);}
  }

  const reading=useMemo<Narration|null>(()=>{
    if (!active || stub || !chosen.length || (view!=='trip' && view!=='print' && view!=='plan')) return null;
    const {paid,returned,net,pending}=tally(chosen);
    const scope={demo,currency:demo?'CNY' as const:undefined};
    return view==='plan'
      ? {...scope,kind:'plan',original:net,value:total(chosen,layout)}
      : {...scope,kind:'trip',paid,received:returned,value:net,pending};
  },[active,stub,chosen,view,layout,demo]);
  const stage:StageProps={rows,money,demo,motion,title:caption,onDay:date=>start([date]),
    onEntry:id=>{if(!byId.has(id))return; if(demo)setStub(byId.get(id));else if(id>0)onRead(id,snapshot());}};
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{flex:1,display:stub?'none':'flex'}} accessibilityElementsHidden={!!stub} importantForAccessibility={stub?'no-hide-descendants':'auto'}>
      <View style={[s.line,{paddingHorizontal:6,minHeight:56,gap:0}]}>
        <View style={{flexGrow:1,flexBasis:0,minWidth:reading && Platform.OS==='android'?120:80,flexDirection:'row',alignItems:'center'}}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('返回','Back')} onPress={back}
            style={{width:40,height:44,justifyContent:'center',alignItems:'center'}}>
            <SymbolIcon name="chevron-back" size={23} color={p.text}/>
          </Pressable>
          {onTheme&&<Pressable accessibilityRole="button" accessibilityLabel={t('主题与宠物','Theme & pet')} onPress={onTheme}
            style={{width:40,height:44,alignItems:'center',justifyContent:'center'}}>
            <SymbolIcon name="color-palette-outline" size={20} color={p.text}/>
          </Pressable>}
          {reading && <ReadAloud key={view} reading={reading} compact/>}
        </View>
        <Text style={{fontSize:18,color:p.text,fontWeight:'700',textAlign:'center',maxWidth:'39%',flexShrink:1}} adjustsFontSizeToFit numberOfLines={1}>
          {main?t('另一天','Another Day'):titles[view]}
        </Text>
        <View style={{flex:1,minWidth:80,alignItems:'flex-end'}}>
          <Pressable accessibilityRole="button" onPress={onSource} accessibilityLabel={source}
            style={[s.line,{paddingHorizontal:9,minHeight:44,gap:3,maxWidth:'100%'}]}>
            <Text style={{...typography.caption,color:p.primary,fontWeight:'600',flexShrink:1,textAlign:'right'}} numberOfLines={2}>{source}</Text>
            <SymbolIcon name="chevron-down" size={14} color={p.primary}/>
          </Pressable>
        </View>
      </View>
      {main&&<Segmented<keyof typeof tabs> value={view} style={{marginHorizontal:16,marginBottom:9}}
        options={(Object.keys(tabs) as (keyof typeof tabs)[]).map(k=>({value:k,label:tabs[k]}))}
        onChange={k=>{if(k==='uses'&&!demo&&onUses)onUses(snapshot());else go(k);}}/>}
      {!!message&&<Text style={[s.hint,{color:p.warning,padding:10}]}>{message}</Text>}
      {view==='cut'&&film&&<Splice {...stage} spec={film} onFinish={finishCut} onBack={back}
        preview={film.origin==='plan'?cutLayout:undefined} previousChanges={film.origin==='plan'?layout.changes.size:0}
        onCombine={()=>start([film.a,film.b])}/>}
      {view==='trip' && <Receipt {...stage} day={day} chosen={actual} focal={focal} toggle={include}
        selectAll={()=>replaceSelection(new Set(chosen.length===day.length?[]:day.map(r=>r.id)))}
        chooseDays={()=>{setCalendar(dates); go('dates');}} saved={isSaved} shelf={()=>go('shelf')}
        print={()=>go('print')} remix={()=>go('mix')}/>}
      {view==='print'&& <PrintPass {...stage} chosen={actual} saved={isSaved} disabled={saving} error={error}
        onStore={()=>store(pass)} remix={()=>go('mix')}/>}
      {view==='plan'&& <Itinerary {...stage} chosen={chosen} layout={layout} cap={asPrice(goal)}
        cut={cut} recut={()=>cutDays(chosen[0].date,chosen[chosen.length-1].date,'plan')}
        initialStation={station.current} onStation={id=>{station.current=id;}}
        onBack={()=>go('mix')} onStore={()=>store(pass)} saved={isSaved} disabled={saving} error={error}/>}
      {view==='mix'&& <Mix {...stage} chosen={chosen} onReceipt={()=>go('trip')} print={()=>go('plan')}
        goal={goal} setGoal={setGoal} history={history} setHistory={setHistory}
        anchor={anchor!=null&&selected.has(anchor)?anchor:undefined}/>}
      {view==='dates'&& <>
        <DayList rows={rows} money={money} active={calendar} choose={stage.onDay}
          add={date=>setCalendar(calendar.includes(date)?calendar.filter(d=>d!==date):[...calendar,date])}/>
        <View style={[s.bar,{borderColor:p.divider}]}>
          {calendar.length===2&&<Action text={t('剪出第三天','Splice days')} style={{flex:1}} variant="soft"
            onPress={()=>cutDays(calendar[0],calendar[1],'dates')}/>}
          <Action text={t('查看这 '+calendar.length+' 天','Open selection ('+calendar.length+')')}
            variant="ink" onPress={()=>start(calendar,undefined,true)} style={{flex:1}}/>
        </View>
      </>}
      {view==='shelf' && <ScrollView contentContainerStyle={{padding:16,gap:12}}>
        <Text style={[s.title,{color:p.text}]}>{t('留过的票根','Saved passes')}</Text>
        <Text style={[s.hint,{color:p.textSecondary}]}>{demo?t('合成示例 · 离开本次体验后清空','Sample only · this session'):
          t('本账本 · 跟随原单更新，最多 36 张','This ledger · live totals · up to 36')}</Text>
        {!passes.length&&<Text style={{color:p.text,paddingVertical:20}}>{t('选好一趟，印张票根就可以放在这里。','Print a pass to put it here.')}</Text>}
        {!!error && <Text style={{color:p.danger}}>{error}</Text>}
        {passes.map(old=>{
          const key=passKey(old);
          const inside=resolvePass(old,byId);
          const other=month!==old.month||span!==old.span;
          const items=inside?old.ids.map(id=>byId.get(id)!):[];
          return <View key={key}>
            <View style={[s.line,{padding:12,borderRadius:r(p,16),backgroundColor:p.card}]}>
              <Pressable accessibilityRole="button" disabled={!inside&&!other} style={{flex:1,gap:6,paddingLeft:4}}
                onPress={()=>inside?start([...new Set(items.map(r=>r.date))],old):onWindow(old)}>
                <Text style={[s.hint,{color:p.primary}]}>{old.plan?.cut?t('剪接票 · 试算','Spliced day'):old.plan?t('下次票 · 试算','Plan · estimate'):t('纪念票根','Day pass')}</Text>
                <Text style={[s.type,{color:p.text}]}>{inside?daysTitle(items)+'  ·  '+money(total(items,inside)):old.month+'  ·  '+old.ids.length+t(' 笔',' entries')}</Text>
                <Text numberOfLines={1} style={[s.hint,{color:p.textSecondary}]}>{inside?items.slice(0,4).map(r=>{
                  const item=inside.changes.get(r.id);
                  return typeof item==='number'?t('手填价','Custom'):caption(item??r);
                }).join(' / '):other?t('回到收藏时段查看  ›','Open saved period  ›'):t('原单缺失或已变动，暂时无法重算','Some entries unavailable or changed')}</Text>
              </Pressable>
              <Action text={remove===key?t('确认移出','Confirm'):t('移出','Remove')} disabled={saving}
                onPress={()=>remove===key?store(old):setRemove(key)}/>
            </View>

          </View>;
        })}
        <Action text={t('回到这一趟','Back to trip')} variant="soft" onPress={()=>go('trip')}/>
      </ScrollView>}
      {demo&&seen.has('uses')&&<View style={{flex:1,display:view==='uses'?'flex':'none'}}>
        <DemoUses motion={motion} onChoosingChange={rememberExit}/>
      </View>}
      {(['pairs','together'] as const).map(tab=>seen.has(tab)&&<View key={tab} style={{flex:1,display:view===tab?'flex':'none'}}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:tab==='pairs'?0:16,paddingBottom:32,paddingTop:tab==='pairs'?0:8}}>
          {tab==='pairs'?<TwoDays {...stage} onCut={(a,b)=>cutDays(a,b,'pairs')}/>:<Together {...stage}/>}
        </ScrollView>
      </View>)}
    </View>
    {!!stub && <SampleStub item={stub} money={money} close={()=>setStub(undefined)}/>}
  </View>;
}
