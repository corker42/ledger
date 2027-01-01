import React, { useLayoutEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '../i18n';
import { usePalette } from '../store/AppContext';
import { decimal, parseCents } from '../utils/money';
import { r, typography } from '../theme/tokens';
import { Action, Price, s } from './Paper';
import { SymbolIcon } from './Look';
import { exactMoney } from './tripModel';
import { calendar, dateValid, illustration, jumpMonth, readUses, toggleUse, usageStats, type Purchase, type Uses } from './usage';
import UsePrint, { PurchaseArt } from './UsePrint';

type PanelChange=(close:(()=>void)|null)=>void;

interface Props {
  items:Purchase[];
  today:string;
  motion:boolean;
  money:(cents:number)=>string;
  selectedId:number|undefined;
  onChoose:(id:number)=>void;
  onChoosingChange?:PanelChange;
  demo?:boolean;
  onSave:(item:Purchase,uses:Uses)=>Promise<void>;
  onRead?:(id:number)=>void;
}

function UseCard({item,uses,items,onSave,onRead,motion,money,today,demo,select,onChoosingChange}:Props & {
  item:Purchase; uses:Uses; select:()=>void;
}) {
  const p=usePalette();
  const [month,turn]=useState(today.slice(0,7));
  const [edit,setEdit]=useState(false);
  const [input,setInput]=useState('');
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [reset,setReset]=useState(false);
  const [message,setMessage]=useState('');
  const writing=useRef(false);
  const {average,next,count,remaining}=usageStats(item.paid,uses,item.date,today);
  const stamped=new Set(uses.days);
  const didToday=stamped.has(today);
  const target=parseCents(input);
  const valid=target!==null||(!input.trim() && uses.target!==null);
  const weekly=t('一 二 三 四 五 六 日','M T W T F S S').split(' ');
  useLayoutEffect(()=>{
    if(!edit || !onChoosingChange)return;
    onChoosingChange(()=>setEdit(false));
    return ()=>onChoosingChange(null);
  },[edit,onChoosingChange]);
  async function record(update:Uses,text:string) {
    if(writing.current)return;
    writing.current=true;setBusy(true);setFailed(false);
    try {
      await onSave(item,update);
      setMessage(text);
      setReset(false);
      setEdit(false);
    } catch {
      setFailed(true);
      setMessage(t('修改未保存，请重新核对这件物品。','Update not saved. Check the item and retry.'));
    } finally {writing.current=false;setBusy(false);}
  }
  function punch(date:string) {
    if(date<item.date||date>today)return;
    const remove=stamped.has(date);
    void record(toggleUse(uses,date,item.date,today),date.slice(5).replace('-','/')+
      (remove?t(' 已撤回',' removed'):t(' 已打孔',' punched')));
  }
  if(edit) {
    const preview=target===null?null:usageStats(item.paid,{...uses,target},item.date,today);
    const apply=()=>{
      if(!valid||busy)return;
      void record({...uses,target},target?t('目标已更新','Goal updated'):t('目标已清除','Goal removed'));
    };
    return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={{padding:16,gap:12}}>
      <View style={[s.line,{gap:12}]}>
        <PurchaseArt kind={illustration(item.title)} size={42}/>
        <Text numberOfLines={2} style={[typography.bodyStrong,{color:p.text,flex:1}]}>{item.title}</Text>
      </View>
      <Text style={[typography.heading,{color:p.text,marginTop:4}]}>{t('每个使用日希望不超过多少？','Maximum cost per use day')}</Text>
      <TextInput value={input} autoFocus selectTextOnFocus keyboardType="decimal-pad" returnKeyType="done"
        accessibilityLabel={t('每个使用日的目标','Target per used day')} onSubmitEditing={apply} editable={!busy}
        placeholder={t('例如 30.00','e.g. 30.00')} placeholderTextColor={p.textSecondary} onChangeText={setInput}
        style={{fontSize:22,color:p.text,minHeight:52,paddingHorizontal:14,backgroundColor:p.card,borderWidth:1,borderColor:p.primary,borderRadius:r(p,12)}}/>
      <Text accessibilityLiveRegion="polite" style={[s.hint,{color:!valid&&input.trim()?p.danger:p.textSecondary}]}>
        {preview?.remaining!=null ? (preview.remaining===0?t('按现在的使用天数，已经达标。','You have already met this goal.'):
          t('再用 '+preview.remaining+' 天就能达标。',preview.remaining+' more days to reach this goal.')):
          valid?t('保存后会移除目标，保留打孔。','Saving removes the goal and keeps all punches.'):
            t('请输入正数，最多两位小数。','Enter a positive number with up to two decimals.')}
      </Text>
      <View style={s.line}>
        <Action text={t('取消','Cancel')} disabled={busy} onPress={()=>setEdit(false)} style={{flex:1}}/>
        <Action variant="ink" text={!target&&valid?t('移除目标','Remove goal'):t('确定','Apply')} disabled={busy||!valid}
          onPress={apply} style={{flex:1.6}}/>
      </View>
      {uses.target!==null&&!!input.trim()&&<Action text={t('清空目标金额','Clear amount')} disabled={busy} onPress={()=>setInput('')}/>}
      {failed&&<Text accessibilityLiveRegion="polite" style={[s.hint,{color:p.danger}]}>{message}</Text>}
    </ScrollView>;
  }
  return <>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:16,paddingTop:12,paddingBottom:24}}>
      <Pressable accessibilityRole={items.length>1?'button':undefined} onPress={select} disabled={busy||items.length===1}
        style={({pressed})=>[s.line,{paddingHorizontal:3,paddingBottom:12,gap:12,opacity:pressed?0.68:1}]}>
        <PurchaseArt kind={illustration(item.title)} size={52}/>
        <View style={{flex:1,gap:4}}>
          <Text numberOfLines={2} style={[typography.heading,{color:p.text,fontWeight:'700'}]}>{item.title}</Text>
          <Text style={[typography.caption,{color:p.textSecondary}]}>{t('购入 ','Bought ')}{item.date.replace(/-/g,'.')}</Text>
        </View>
        {items.length>1&&<View style={[s.line,{gap:4}]}>
          <Text style={[typography.caption,{fontWeight:'600',color:p.primary}]}>{t('换物件','Items')}</Text>
          <SymbolIcon name="chevron-down" size={14} color={p.primary}/>
        </View>}
      </Pressable>
      <View style={{backgroundColor:p.card,borderColor:p.border,borderWidth:StyleSheet.hairlineWidth,
        borderRadius:r(p,16),paddingHorizontal:16,paddingTop:14,paddingBottom:7,gap:8}}>
        <View style={[s.between,{flexWrap:'wrap'}]} accessibilityLiveRegion="polite">
          <Text style={[typography.heading,{color:p.text}]}>{t('用了 '+count+' 天',count===1?'1 day used':count+' days used')}</Text>
          {average===null?<Text style={[typography.body,{color:p.textSecondary}]}>{t('还没打过孔','No punches yet')}</Text>:
            <View style={[s.line,{alignItems:'baseline',maxWidth:'100%',gap:5}]}>
              <Price size={25} value={'≈ '+money(average)} accent/>
              <Text style={[typography.caption,{color:p.textSecondary}]}>{t('/ 使用日','/ use day')}</Text>
            </View>}
        </View>
        <UsePrint kind={illustration(item.title)} count={count} motion={motion}/>
        <View style={[s.between,{flexWrap:'wrap',paddingBottom:3}]}>
          <Text style={[typography.caption,{color:p.textSecondary}]}>{t('个人承担 ','Net ')}{money(item.paid)}</Text>
          <Text style={[typography.caption,{color:p.textSecondary}]}>
            {t('再用一天约 ','One more day ≈ ')}{money(next)}{t(' / 使用日',' / day')}
          </Text>
        </View>
        <View style={[s.between,{borderTopWidth:StyleSheet.hairlineWidth,borderColor:p.divider}]}>
          <View style={{flex:1,paddingVertical:7,gap:3}}>
            {remaining!=null&&uses.target!=null?<View style={[s.line,{flexWrap:'wrap',gap:5}]}>
              <Text style={[typography.caption,{color:p.textSecondary}]}>{t('目标 ≤ ','Goal ≤ ')}{money(uses.target)}{t(' / 使用日',' / use day')}</Text>
              <Text style={[typography.caption,{fontWeight:'600',color:p.primary}]}>{remaining===0?
                t('目标已达成','Goal reached'):t('还差 '+remaining+' 天',remaining===1?'1 day left':remaining+' days left')}</Text>
            </View>:<Text style={[typography.caption,{color:p.textSecondary}]}>{t('每个使用日的目标','Target per use day')}</Text>}
          </View>
          <Action text={uses.target?t('改目标','Edit goal'):t('设目标','Set goal')} disabled={busy} style={{paddingHorizontal:2}}
            onPress={()=>{setReset(false);setFailed(false);setInput(uses.target?decimal(uses.target):'');setEdit(true);}}/>
        </View>
      </View>
      <View style={{marginTop:12,paddingHorizontal:2}}>
        <View style={[s.between,{marginBottom:6}]}>
          {([-1,0,1] as const).map(delta=>{
            const disabled=delta<0?month<=item.date.slice(0,7):delta>0?month>=today.slice(0,7):false;
            const caption=month.replace('-',' / ')+(month!==today.slice(0,7)?t(' · 回本月',' · Now'):'');
            return <Pressable key={delta} accessibilityRole="button" disabled={disabled}
              accessibilityLabel={delta<0?t('上月','Previous month'):delta>0?t('下月','Next month'):caption}
              onPress={()=>turn(delta?jumpMonth(month,delta):today.slice(0,7))}
              style={({pressed})=>({minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',
                flexShrink:delta?0:1,opacity:disabled?0.35:pressed?0.65:1})}>
              {delta===0?<Text style={[typography.bodyStrong,{color:p.text,textAlign:'center'}]}>{caption}</Text>:
                <SymbolIcon name={delta<0?'chevron-back':'chevron-forward'} size={19} color={p.textSecondary}/>}
            </Pressable>;
          })}
        </View>
        <View style={{flexDirection:'row',marginBottom:4}}>
          {weekly.map((d,i)=><Text key={i} style={[typography.caption,{flex:1,textAlign:'center',color:p.textSecondary}]}>{d}</Text>)}
        </View>
        <View style={{flexDirection:'row',flexWrap:'wrap'}}>
          {calendar(month).map((day,i)=>{
            const used=stamped.has(day);
            const blocked=day<item.date||day>today;
            const active=used&&!blocked;
            return day?<Pressable key={day} disabled={busy||blocked} onPress={()=>punch(day)}
              accessibilityRole="checkbox" accessibilityLabel={day} aria-checked={active} accessibilityState={{checked:active,disabled:blocked||busy}}
              style={({pressed})=>({width:'14.2857%',minHeight:42,justifyContent:'center',alignItems:'center',opacity:pressed?0.7:1})}>
              <View style={{width:32,height:32,borderRadius:16,alignItems:'center',justifyContent:'center',
                backgroundColor:active?p.primary:p.bg,borderWidth:day===today?1.5:0,borderColor:p.primary,opacity:blocked?0.4:1}}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:15,fontWeight:day===today||active?'700':'400',
                  color:active?p.onPrimary:p.text}}>{Number(day.slice(8))}</Text>
              </View>
            </Pressable>:<View key={i} style={{width:'14.2857%'}}/>;
          })}
        </View>
      </View>
      <Text style={[s.hint,{color:p.textSecondary,marginTop:10}]}>{t('点日期补打，再点撤回。同一天只算一次，回款到账后自动扣除。','Tap a day to mark or undo it. Each day counts once, after linked repayments.')}</Text>
      {count<uses.days.length&&<Text style={[s.hint,{color:p.textSecondary}]}>
        {t('有 '+(uses.days.length-count)+' 天在购入日至今天之外，暂不计算。','Days outside the ownership period are excluded.')}
      </Text>}
      {demo?<Text style={[s.hint,{color:p.textSecondary}]}>{t('独立物件示例，今天设为 12 月 26 日，离开体验后清空。','Item demo as of Dec 26. Clears on exit.')}</Text>:
        <Text style={[s.hint,{color:p.textSecondary}]}>{t('打孔跟随购买原单，取消关联后重新关联同一笔仍可查看。','Punches follow the expense. Relink the same purchase to see them again.')}</Text>}
      <View style={[s.between,{flexWrap:'wrap'}]}>
        {onRead && <Action text={t('购买原单','Purchase')} disabled={busy} onPress={()=>onRead(item.id)}/>}
        {!!uses.days.length && <Action text={reset?t('确认清空日期','Clear all days?'):t('清空打孔','Clear days')} disabled={busy}
          onPress={()=>reset?void record({...uses,days:[]},t('使用日已清空','Days cleared')):setReset(true)}/>}
        {reset&&<Action text={t('取消','Cancel')} onPress={()=>setReset(false)}/>}
      </View>
    </ScrollView>
    <View style={[s.bar,{borderColor:p.border}]}>
      <Text accessibilityLiveRegion="polite" style={[s.hint,{flex:1,color:failed?p.danger:p.textSecondary}]}>
        {message || (didToday?t('今天已经打过孔','Today punched'):t('不产生新账单','No new entry'))}
      </Text>
      <Action text={didToday?t('撤回今天','Undo today'):t('今天用过  ·  打孔','Punch today')} variant={didToday?'soft':'ink'}
        onPress={()=>{turn(today.slice(0,7));punch(today);}} disabled={busy} style={{flex:1.3}}/>
    </View>
  </>;
}

export function UseBook(props:Props) {
  const p=usePalette();
  const [selecting,select]=useState(false);
  const {selectedId,onChoosingChange}=props;
  const item=props.items.find(it=>it.id===selectedId);
  useLayoutEffect(()=>{
    if(!selecting||!onChoosingChange)return;
    onChoosingChange(()=>select(false));
    return ()=>onChoosingChange(null);
  },[selecting,onChoosingChange]);
  if(selecting)return <>
    <ScrollView contentContainerStyle={{padding:16}}>
      <Text style={[typography.heading,{color:p.text,marginBottom:9}]}>{t('今天用过什么？','What did you use?')}</Text>
      {props.items.map(it=>{
        const selected=it.id===selectedId;
        return <Pressable key={it.id} accessibilityRole="button" accessibilityState={{selected}} aria-pressed={selected}
          onPress={()=>{props.onChoose(it.id);select(false);}}
          style={({pressed})=>[s.line,{gap:12,opacity:pressed?0.66:1}]}>
          <PurchaseArt kind={illustration(it.title)} size={41}/>
          <View style={[s.between,{flex:1,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:p.divider}]}>
            <View style={{flex:1,gap:2}}>
              <Text style={[typography.bodyStrong,{color:p.text}]} numberOfLines={2}>{it.title}</Text>
              <Text style={[typography.caption,{color:p.textSecondary}]}>{t('购入 ','Bought ')}{it.date}</Text>
            </View>
            <SymbolIcon name={selected?'checkmark-circle':'chevron-forward'} size={selected?22:17} color={selected?p.primary:p.textSecondary}/>
          </View>
        </Pressable>;
      })}
    </ScrollView>
    <View style={[s.bar,{borderColor:p.border}]}>
      <Action text={t('取消选择','Cancel selection')} variant="soft" style={{flex:1}} onPress={()=>select(false)}/>
    </View>
  </>;
  let uses:Uses|null=null;
  try { if (item && dateValid(item.date) && item.date<=props.today && Number.isSafeInteger(item.paid) && item.paid>=0) uses=readUses(item.raw); }
  catch { uses=null; }
  if (!item||!uses) return <View style={{padding:20,gap:8}}>
    <Text style={{color:p.text}}>{item?t('无法核对这件物品，请检查购买原单。','Could not verify this item. Check its purchase.'):
      t('这件物品已不在当前已买清单，请重新选择。','This purchase is no longer available. Choose another item.')}</Text>
    <Action text={item?t('换物件','Choose another'):t('重新选择','Choose again')} onPress={()=>select(true)}/>
  </View>;
  return <UseCard key={item.id} {...props} item={item} uses={uses} select={()=>select(true)}/>;
}

export function DemoUses({motion,onChoosingChange}:{motion:boolean;onChoosingChange?:PanelChange}) {
  const [chosen,choose]=useState(-1);
  const [items,setItems]=useState<Purchase[]>(()=>[
    {id:-1,title:t('二手胶片相机','Film camera'),paid:48000,date:'2026-11-22',
      raw:JSON.stringify({days:['2026-11-22','2026-12-06','2026-12-12','2026-12-20'],target:8000})},
    {id:-2,title:t('城市步行指南','City walking guide'),paid:3500,date:'2026-12-06',
      raw:JSON.stringify({days:['2026-12-06','2026-12-12','2026-12-26'],target:500})},
    {id:-3,title:t('降噪耳机','Noise-cancelling headphones'),paid:62900,date:'2026-12-23',raw:''}
  ]);
  return <UseBook items={items} demo motion={motion} today="2026-12-26" money={n=>exactMoney(n,'¥')}
    selectedId={chosen} onChoose={choose} onChoosingChange={onChoosingChange}
    onSave={async(item,uses)=>setItems(list=>list.map(it=>it.id===item.id?{...it,raw:JSON.stringify(uses)}:it))}/>;
}
