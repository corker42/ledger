import React, { useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { r, typography } from '../theme/tokens';
import { usePalette } from '../store/AppContext';
import { label, t } from '../i18n';
import { parseCents } from '../utils/money';
import { share, type DayEntry, type StageProps } from './types';
import { cost, freshLayout, optionsFor, quickPick, spareStops, substitute, suggest, tally, toggleLock, total, type Layout } from './tripModel';
import { Action, Price, s, dateLabel } from './Paper';
import { DayIcon, SymbolIcon } from './Look';

export function asPrice(value:string) {
  const clean=value.normalize('NFKC').trim();
  return /^(?:0+(?:\.0{0,2})?|\.0{1,2})$/.test(clean)?0:parseCents(clean);
}

type Props=StageProps & { chosen:DayEntry[]; anchor?:number; onReceipt:()=>void; print:()=>void;
  history:Layout[]; setHistory:React.Dispatch<React.SetStateAction<Layout[]>>;
  goal:string; setGoal:(value:string)=>void };

export default function Mix({rows,chosen,anchor,money,title,onEntry,onReceipt,print,
  history,setHistory,goal,setGoal}:Props) {
  const p=usePalette();
  const {width,fontScale}=useWindowDimensions();
  const narrow=width<352;
  const [custom,setCustom]=useState('');
  const [opened,setOpened]=useState<number|null>(null);
  const [notice,setNotice]=useState('');
  const [limit,setLimit]=useState(15);
  const [take,setTake]=useState(6);
  const layout=history[history.length-1];
  const base=tally(chosen).net;
  const now=total(chosen,layout);
  const diff=base-now;
  const long=[base,now].some(v=>money(v).length>10);
  const cap=asPrice(goal);
  const spare=useMemo(()=>spareStops(rows,chosen,layout),[rows,chosen,layout]);
  const focused=chosen.find(r=>r.id===opened);
  const options=useMemo(()=>focused?optionsFor(focused,spare):[],[focused,spare]);
  const invalid=!!goal.trim() && cap==null;
  const message=diff===0?t('和原来一样','No change'):(diff>0?t('少 ','Less '):t('多 ','More '))+money(Math.abs(diff));

  function push(next:Layout, note:string) {
    try { total(chosen,next); } catch { setNotice(t('总额过大，未替换','Total too large. No change.')); return; }
    setHistory(old=>[...old.slice(-39),next]);
    setNotice(note);
    setOpened(null);
    Keyboard.dismiss();
  }

  function change(row:DayEntry, replacement: DayEntry|number|null) {
    const next=substitute(layout,row.id,replacement);
    const name=replacement===null?t('换回原站','Original'):
      typeof replacement==='number' ? (replacement===0?t('不花钱','Free'):money(replacement)):title(replacement);
    push(next,title(row)+'  →  '+name);
  }

  function automatic() {
    Keyboard.dismiss();
    const result=suggest(chosen,spare,layout,cap);
    if (result) change(result.from,result.to);
    else setNotice(layout.locked.size===chosen.length?t('所有站都锁住了，点锁可解开。','Unlock a stop to try a swap.'):
      t('没有更省的同类记录，可以点某一站自己填价。','No cheaper match. Tap a stop to set your own price.'));
  }

  const warning=t('金额最多 11 位整数、2 位小数','Use up to 11 digits and 2 decimals');
  const highest=t('想控制在','Limit');
  const fits=cap!==null && now<=cap;
  return <>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom:20}}>
      <View style={{marginHorizontal:18,paddingTop:10}}>
        <View style={[s.line,{alignItems:'flex-start',gap:16},long&&{flexDirection:'column',gap:8}]}>
          <View style={long?{width:'100%'}:{flex:1}}>
            <Text style={[typography.caption,{color:p.textSecondary,marginBottom:4}]}>{t('原来我出','Original share')}</Text>
            <Price value={money(base)} size={25}/>
          </View>
          <View style={long?{width:'100%'}:{flex:1.1,paddingLeft:14,borderLeftWidth:1,borderColor:p.divider}}>
            <Text style={[typography.caption,{color:p.textSecondary,marginBottom:4}]}>{t('下次预计','New estimate')}</Text>
            <Price value={money(now)} size={25} accent/>
          </View>
        </View>
        <View style={{marginTop:16,marginBottom:14,gap:7,borderRadius:r(p,16),borderWidth:1,borderColor:p.border,backgroundColor:p.card,paddingVertical:10,paddingHorizontal:12}}>
          <View style={[s.line,{flexWrap:'wrap',gap:6}]}>
            <Text style={[typography.bodyStrong,{color:p.text}]}>{highest}</Text>
            <TextInput accessibilityLabel={highest} value={goal} onChangeText={v=>{setGoal(v);setNotice('');}}
              keyboardType="decimal-pad" placeholder={t('可不填','Optional')} placeholderTextColor={p.textSecondary}
              returnKeyType="done" onSubmitEditing={Keyboard.dismiss}
              style={{flex:1,minWidth:70,minHeight:44,fontSize:16,paddingHorizontal:3,color:p.text,fontVariant:['tabular-nums']}}/>
            <Action text={t('帮我换一站','Find a swap')} variant="soft" disabled={invalid||fits} onPress={automatic} style={{paddingHorizontal:10}}/>
          </View>
          {invalid?<Text style={[s.hint,{color:p.danger}]}>{warning}</Text>:cap!==null&&
            <Text style={[s.hint,{color:fits?p.primary:p.text}]}>{(fits?t('已在范围内，余 ','Within limit. Spare '):t('还差 ','Still over by '))+money(Math.abs(now-cap))}</Text>}
        </View>
        <Text style={[typography.caption,{color:p.textSecondary,lineHeight:19}]}>{t('点图标锁定，点名称自选。试算不改账。','Tap the icon to lock a stop, or the name to choose. No ledger changes.')}</Text>
      </View>
      <View style={{marginHorizontal:12,marginTop:4}}>
          {chosen.slice(0,limit).map((row,i)=>{
            const alt=layout.changes.get(row.id);
            const locked=layout.locked.has(row.id);
            const current=cost(layout,row);
            const open=row.id===opened;
            const quick=alt==null&&!locked ? quickPick(row,spare,current) : undefined;
            const lockText=(locked?t('解锁 ','Unlock '):t('锁住 ','Lock '))+title(row);
            const updated=typeof alt==='number'?(alt?t('自定价格','Your price'):t('不花钱','Free stop')):title(alt??row);
            const wide=fontScale>1.20||money(current).length>9||money(share(row)).length>9;
            function expand() {
              if (locked) {setNotice(t('先点锁，解开这一站','Tap the lock to release this stop'));return;}
              setOpened(open?null:row.id);setCustom('');setTake(6);
            }
            const iconRow=typeof alt==='object'?alt:row;
            const heading=chosen[0].date!==chosen[chosen.length-1].date&&row.date!==chosen[i-1]?.date;
            return <View key={row.id}>
              {heading&&<Text style={[typography.caption,{color:p.textSecondary,marginLeft:6,marginTop:14,marginBottom:3}]}>{dateLabel(row.date)}</Text>}
              {!heading&&i>0&&<View style={{height:1,backgroundColor:p.divider,marginLeft:57,marginRight:6}}/>}
              <View style={{flexDirection:'row',alignItems:'center',gap:narrow?5:7,paddingVertical:4}}>
                <Pressable style={({pressed})=>({width:narrow?46:50,minHeight:53,alignItems:'center',justifyContent:'center',opacity:pressed?0.6:1})}
                  accessibilityRole="button" accessibilityLabel={lockText} accessibilityState={{selected:locked}} aria-pressed={locked}
                  onPress={()=>push(toggleLock(layout,row.id),lockText)}>
                  <DayIcon row={iconRow} size={36}/>
                  <View style={{position:'absolute',right:0,bottom:1,backgroundColor:locked?p.primary:p.card,
                    width:22,height:22,borderRadius:11,borderWidth:1,borderColor:locked?p.primary:p.border,alignItems:'center',justifyContent:'center'}}>
                    <SymbolIcon name={locked?'lock-closed':'lock-open-outline'} size={14} color={locked?p.onPrimary:p.textSecondary}/>
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} aria-expanded={open}
                  style={[s.line,{flex:1,paddingVertical:7,minHeight:55,gap:5},wide&&{flexDirection:'column',alignItems:'flex-start'}]} onPress={expand}>
                  <View style={wide?{width:'100%',gap:3}:{flex:1,gap:3}}>
                    <Text style={[typography.bodyStrong,{fontSize:narrow?14:15,color:alt!=null?p.primary:p.text}]} numberOfLines={2}>{updated}</Text>
                    <View style={[s.line,{gap:3}]}>
                      <Text style={[s.hint,{color:p.textSecondary,flexShrink:1}]} numberOfLines={1}>{alt!=null?t('原 ','Was ')+title(row):
                        [row.time,label(row.category)].filter(Boolean).join(' · ')}</Text>
                      {!locked&&<SymbolIcon name={open?'chevron-up':'chevron-down'} size={12} color={p.textTertiary}/>}
                    </View>
                  </View>
                  <View style={{alignItems:wide?'flex-start':'flex-end',maxWidth:wide?'100%':'48%',gap:2}}>
                    <Price value={money(current)} size={15} accent={alt!=null}/>
                    {alt!=null&&<Text style={[s.hint,{color:p.textSecondary,textDecorationLine:'line-through'}]}>{money(share(row))}</Text>}
                  </View>
                </Pressable>
                <Pressable disabled={locked} accessibilityState={{disabled:locked}} accessibilityRole="button"
                  accessibilityLabel={locked?lockText:alt!=null?t('换回 ','Restore ')+title(row):quick?
                    title(row)+' → '+title(quick)+' '+money(quick.amount):t('选替代 ','Replace ')+title(row)}
                  onPress={()=>alt!=null?change(row,null):quick?change(row,quick):expand()}
                  style={({pressed})=>({minHeight:48,width:'27%',maxWidth:115,alignItems:'center',justifyContent:'center',paddingHorizontal:1,opacity:pressed?0.6:1,
                    backgroundColor:!locked&&(pressed||alt!=null)?p.primarySoft:'transparent',borderRadius:r(p,12),gap:1})}>
                  <Text numberOfLines={2} style={{textAlign:'center',fontSize:12.5,color:locked?p.textSecondary:p.primary,fontWeight:'600'}}>
                    {locked?t('保留','Kept'):alt!=null?t('换回','Restore'):quick?t('换','Try ')+(quick.categoryId===row.categoryId?title(quick):label(quick.category)):t('自选','Choose')}</Text>
                  {!locked&&alt==null&&!!quick&&<Text adjustsFontSizeToFit numberOfLines={1} style={{fontSize:12,color:p.textSecondary,textAlign:'center',fontVariant:['tabular-nums']}}>{money(quick.amount)}</Text>}
                </Pressable>
              </View>
              {open&&!locked&&<View style={{marginHorizontal:4,padding:13,gap:5,backgroundColor:p.card,borderColor:p.border,borderWidth:1,borderRadius:r(p,16),marginBottom:8}}>
                <Text style={{color:p.textSecondary,fontSize:13}}>{t('同类旧账 · ','History · ')}{label(row.group)||t('未分类','Other')}</Text>
                {!options.length && <Text style={[s.hint,{color:p.textSecondary}]}>{t('没有可用的旧账，试试自己定价。','No match. Try your own amount.')}</Text>}
                {options.slice(0,take).map(candidate=><View style={s.line} key={candidate.id}>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('查看 ','View ')+title(candidate)}
                    style={[s.line,{flex:1,minHeight:50,paddingVertical:5}]} onPress={()=>onEntry(candidate.id)}>
                    <DayIcon row={candidate} size={30}/>
                    <View style={{flex:1,gap:2}}>
                      <Text numberOfLines={2} style={{color:p.text,fontWeight:'600'}}>{title(candidate)}</Text>
                      <Text style={[s.hint,{color:p.textSecondary}]}>{dateLabel(candidate.date)}  {candidate.time}</Text>
                    </View>
                    <SymbolIcon name="chevron-forward" size={14} color={p.textSecondary}/>
                  </Pressable>
                  <Action text={t('换成 ','Use ')+money(candidate.amount)} onPress={()=>change(row,candidate)} style={{maxWidth:'56%'}} variant="soft"/>
                </View>)}
                {options.length>take && <Action text={t('更多旧账','Show more')} onPress={()=>setTake(take+6)}/>}
                <View style={s.line}>
                  <TextInput value={custom} accessibilityLabel={t('这站自定价','Price for this stop')} placeholderTextColor={p.textSecondary}
                    placeholder={t('自己填，可为 0','Your price, incl. 0')} keyboardType="decimal-pad"
                    style={{flex:1,color:p.text,minHeight:44,fontSize:15,paddingHorizontal:10,backgroundColor:p.bg,borderWidth:1,borderRadius:r(p,12),borderColor:p.border}}
                    onChangeText={setCustom}/>
                  <Action text={t('按这个价','Apply')} onPress={()=>change(row,asPrice(custom)!)} variant="ink" disabled={asPrice(custom)==null}/>
                </View>
                {!!custom && asPrice(custom)==null && <Text style={[s.hint,{color:p.danger}]}>{warning}</Text>}
              </View>}
            </View>;
          })}
          {chosen.length>limit && <Action text={t('再看 15 站','Next 15 stops')} onPress={()=>setLimit(limit+15)}/>}
      </View>
      <Text style={[s.hint,{color:p.textSecondary,margin:16}]}>{t('自动换站找相近时段的同类旧账，交通可以换乘。已关联回款或追款的记录不做参考。未换的站仍按当时个人承担计算。','Suggestions use similar times and categories, including other transit. No claims or returns. Kept stops use your original share.')}</Text>
    </ScrollView>
    <View style={{borderTopWidth:1,borderColor:p.divider,backgroundColor:p.bg,paddingHorizontal:16,paddingBottom:7,paddingTop:8,gap:6}}>
      <View accessibilityLiveRegion="polite">
        <View style={[s.between,long&&{flexDirection:'column',alignItems:'flex-start'}]}>
          <Price value={t('预计 ','Estimate ')+money(now)} accent size={17}/>
          <Price value={message} size={14}/>
        </View>
        {!!notice && <Text style={[s.hint,{color:p.textSecondary,marginTop:4}]} numberOfLines={2}>{notice}</Text>}
      </View>
      <View style={s.line}>
        <Action style={{paddingHorizontal:5,flex:1}} text={t('撤销','Undo')} disabled={history.length===1}
          onPress={()=>{setHistory(history.slice(0,-1));setOpened(null);setNotice(t('已撤销上一步','Undone'));}}/>
        <Action style={{paddingHorizontal:5,flex:1}} text={t('复位','Reset')} onPress={()=>{
          setHistory([freshLayout(anchor)]); setGoal(''); setOpened(null);setNotice(t('已恢复原价','Back to the original'));
        }}/>
        <Action text={t('原票','Original')} style={{paddingHorizontal:6,flex:1.2}} variant="soft" onPress={onReceipt}/>
        <Action text={t('印下次票','Trip plan')} style={{paddingHorizontal:6,flex:1.9}} variant="ink" onPress={print} disabled={invalid}/>
      </View>
    </View>
  </>;
}
