import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { bookCurrency, currencySign, label, t } from '../i18n';
import { useApp, usePalette } from '../store/AppContext';
import { WorldPicker } from '../components/Worlds';
import { useMotion } from '../hooks/useMotion';
import { useQuery } from '../hooks/useQuery';
import { passCollection, readDayWindow, savePassCollection } from '../repo/day';
import { monthEnd, shiftMonth } from '../utils/format';
import { Action, s } from '../day/Paper';
import { parsePasses, passKey, type Pass } from '../day/tripModel';
import { sampleOutings } from '../day/sample';
import DayDesk, { type Resume } from '../day/DayDesk';

type Props=NativeStackScreenProps<RootStackParamList,'DayDesk'>;
type Scope={sample:boolean; month:string; span:1|3; restored?:Pass};

function Notice({text,back,children}:{text:string;back:()=>void;children?:React.ReactNode}){
  const p=usePalette();
  return <View style={{flex:1,justifyContent:'center',padding:26,gap:15}}>
    <Text style={[s.title,{color:p.text}]}>{t('另一天','Another Day')}</Text>
    <Text style={{fontSize:15,color:p.textSecondary,lineHeight:23}}>{text}</Text>
    {children}
    <Action variant="soft" text={t('返回','Back')} onPress={back}/>
  </View>;
}

export default function DayScreen(props:Props) {
  const {hideAmount,ledgerId}=useApp();
  const {route,navigation}=props;
  if (hideAmount) return <Notice back={navigation.goBack}
    text={t('金额已隐藏。回到首页打开金额显示，再来翻票。','Amounts are hidden. Show them on Home to see passes.')}/>;
  if (route.params?.ledgerId!=null && route.params.ledgerId!==ledgerId) return <Notice back={navigation.goBack}
    text={t('账本已切换，请从原账本重新打开。','Ledger changed. Reopen from the original one.')}/>;
  return <Session key={bookCurrency()+':'+ledgerId} {...props}/>;
}

function Session({navigation:nav,route}:Props) {
  const {month,ledgers,ledgerId,version,refresh}=useApp();
  const p=usePalette();
  const motion=useMotion();
  const active=useIsFocused();
  const currency=bookCurrency();
  const name=label(ledgers.find(l=>l.id===ledgerId)?.name||t('本账本','Ledger'));
  const [scope,setScope]=useState<Scope>({sample:!!route.params?.sample, month:route.params?.date?.slice(0,7)??month, span:3});
  const [themeOpen,showThemes]=useState(false);
  const [picker,setPicker]=useState<Scope|null>(null);
  const [removing,setRemoving]=useState('');
  const [pending,setPending]=useState(false);
  const [writeError,setWriteError]=useState(false);
  const [sessionId,newSession]=useState(0);
  const [demoPasses,setDemoPasses]=useState<Pass[]>([]);
  const draft=useRef<Resume|undefined>(undefined);
  const sample=useMemo(sampleOutings,[]);
  const {month:end,sample:demo,span}=scope;
  const begin=shiftMonth(end,1-span);
  const context=demo?'sample':end+'-'+span;
  const result=useQuery(async()=>({
    ...await readDayWindow(ledgerId!,begin+'-01',monthEnd(end)),
    passes:await passCollection(ledgerId!), context, version
  }), [ledgerId,context],!demo && ledgerId!==null);
  useEffect(()=>{
    if (!picker || !active) return;
    const sub=BackHandler.addEventListener('hardwareBackPress',()=>{setPicker(null);return true;});
    return ()=>sub.remove();
  },[picker,active]);

  function switchTo(next:Scope) {
    if (next.restored) newSession(v=>v+1);
    draft.current=undefined;
    setPicker(null);
    setScope(next);
  }
  const useSample=()=>switchTo({month:end,span,sample:true});
  const select=()=>{setRemoving('');setWriteError(false);setPicker({month:end,span,sample:false});};
  let passes:Pass[]=demoPasses;
  let passError=false;
  if (!demo && ledgerId!=null) {
    try { passes=parsePasses(result.data?.passes??'[]'); }
    catch {passError=true;passes=[];}
  }
  async function removeEmptyPass(item:Pass) {
    if(pending||demo||passError||!result.data||ledgerId==null) return;
    const key=passKey(item);
    if(removing!==key) {setRemoving(key);return;}
    setPending(true);setWriteError(false);
    try {
      await savePassCollection(ledgerId,result.data.passes,JSON.stringify(passes.filter(p=>passKey(p)!==key)));
      setRemoving('');refresh();
    } catch { setWriteError(true); }
    finally {setPending(false);}
  }
  const shortcuts=<>
    <Action variant="ink" text={t('用示例玩一遍','Try a sample')} onPress={useSample}/>
    <Action text={t('用回来 · 已买的物件','Use days · My items')} onPress={()=>nav.navigate('UseBook')}/>
    <Action text={!demo&&passes.length?t('换时段 · 票夹 '+passes.length,'Dates · Passes '+passes.length):t('换个时段','Change dates')} onPress={select}/>
  </>;
  let body:React.ReactNode;
  if (!demo && (result.error || ledgerId==null)) {
    body=<Notice back={nav.goBack} text={t('暂时无法核对当前账本，请重试或切换时段。','Could not check these entries. Retry or change dates.')}>
      {ledgerId!=null&&<Action text={t('重试','Retry')} onPress={result.reload}/>}{shortcuts}
    </Notice>;
  } else if (!demo && (!result.data || result.data.context!==context || result.data.version!==version)) {
    body=<View style={{flex:1,justifyContent:'center'}}><ActivityIndicator color={p.primary}/></View>;
  } else if (!demo && !result.data?.rows.length) {
    body=<Notice back={nav.goBack} text={result.data?.overflow
      ? t('超过 3,000 笔，未截取部分记录。请选单月或其他月份。','More than 3,000 entries. Select one month or a different period.')
      :t('这段时间还没有已入账的支出。先用虚构的周六试一趟。','No posted expenses in this period. Try a fictional Saturday.')}>
      {shortcuts}
    </Notice>;
  } else {
    const anchor=route.params?.anchor;
    body=<DayDesk key={demo?context:context+':'+version+':'+sessionId} rows={demo?sample:result.data!.rows} demo={demo} motion={motion} active={active&&!picker&&!themeOpen} onTheme={()=>showThemes(true)}
      symbol={currencySign(demo?'CNY':currency)} source={demo?t('合成示例','Sample'):name+' · '+currency+' '+(span===3?begin.slice(5)+'–':'')+end.slice(5)}
      month={end} span={span} passes={passes} onSource={select} onClose={nav.goBack}
      anchor={!demo&&end===route.params?.date?.slice(0,7)?anchor:undefined} restored={scope.restored} resume={draft.current}
      onRead={(id,selection)=>{draft.current=selection;nav.push('TxDetail',{txId:id});}}
      onUses={selection=>{draft.current=selection;nav.push('UseBook');}}
      onWindow={pass=>switchTo({month:pass.month,span:pass.span,restored:pass,sample:false})}
      onStore={async(next,selection)=>{
        if (demo) {setDemoPasses(next);return;}
        if (ledgerId==null||passError||!result.data) throw Error('Passes unavailable');
        await savePassCollection(ledgerId,result.data.passes,JSON.stringify(next));
        draft.current=selection;
        refresh();
      }}/>;
  }

  return <View style={{flex:1}}>
    <View style={{flex:1,display:picker?'none':'flex'}} accessibilityElementsHidden={!!picker} importantForAccessibility={picker?'no-hide-descendants':'auto'}>
      {body}
    </View>
    <WorldPicker visible={themeOpen} onClose={()=>showThemes(false)}/>
    {!!picker && <ScrollView style={{position:'absolute',inset:0,backgroundColor:p.bg}} contentContainerStyle={{padding:22,gap:14}}>
      <View style={s.between}>
        <Text style={[s.title,{color:p.text}]}>{t('翻哪段日子？','Choose records')}</Text>
        <Action text={t('返回','Back')} onPress={()=>setPicker(null)}/>
      </View>
      <Text style={[s.type,{color:p.text}]}>{name}  ·  {currency}</Text>
      <Text style={[s.hint,{color:p.textSecondary}]}>{t('仅当前账本的已入账支出。切换时段不会改变首页月份。','Only posted expenses here. Home keeps its own month.')}</Text>
      <View style={s.between}>
        <Action text="‹" variant="soft" style={{minWidth:48}} a11y={t('上个月','Earlier')} disabled={picker.month<='1900-03'}
          onPress={()=>setPicker({...picker,month:shiftMonth(picker.month,-1)})}/>
        <Text style={[s.digits,{color:p.text,fontSize:15,flexShrink:1,textAlign:'center'}]}>
          {picker.span===3?shiftMonth(picker.month,-2)+' — ':''}{picker.month}
        </Text>
        <Action text="›" variant="soft" style={{minWidth:48}} a11y={t('下个月','Later')} disabled={picker.month>='9999-12'}
          onPress={()=>setPicker({...picker,month:shiftMonth(picker.month,1)})}/>
      </View>
      <View style={s.line}>
        {([1,3] as const).map(n=><Action key={n} variant={picker.span===n?'soft':'quiet'}
          text={n===1?t('单月','One month'):t('含前两个月','Three months')} style={{flex:1}}
          onPress={()=>setPicker({...picker,span:n})}/>)}
      </View>
      <Action text={t('打开这些日子','Use these records')} variant="ink" disabled={ledgerId===null} onPress={()=>switchTo(picker)}/>
      {!demo && passes.length>0 && <>
        <Text style={[s.type,{color:p.text}]}>{t('票夹 · 回到收藏的时段','Passes by saved period')}</Text>
        {writeError&&<Text style={{color:p.danger}}>{t('票夹已变化，请返回重试。','Passes changed. Go back and retry.')}</Text>}
        {passes.map(pass=><View key={passKey(pass)} style={s.line}>
          <Action style={{flex:1}} disabled={pending}
            text={pass.month+'   '+(pass.plan?.cut?t('剪接票','Spliced'):pass.plan?t('下次票','Plan'):t('纪念票','Pass'))+' · '+pass.ids.length+t(' 站  ›',' stops  ›')}
            onPress={()=>switchTo({month:pass.month,span:pass.span,restored:pass,sample:false})} variant="soft"/>
          {!result.data?.rows.length&&<Action disabled={pending} onPress={()=>removeEmptyPass(pass)}
            text={removing===passKey(pass)?t('确认移出','Confirm'):t('移出','Remove')}/>}
        </View>)}
      </>}
      <View style={{marginTop:12,borderTopWidth:1,borderColor:p.divider,paddingTop:20,gap:9}}>
        <Text style={[s.type,{color:p.text}]}>{t('合成示例  ·  2026 年 12 月','Sample  ·  Dec 2026')}</Text>
        <Text style={[s.hint,{color:p.textSecondary}]}>{t('14 天、40 笔虚构支出，含 AA、退款与待收报销，不写入你的账本。','14 days, 40 fictional entries with splits and refunds. Nothing enters your ledger.')}</Text>
        <Action text={t('试试两天盲选','Try two days')} variant="soft" onPress={useSample}/>
      </View>
    </ScrollView>}
  </View>;
}
