import React,{useState} from 'react';
import {Alert,Pressable,Text,View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import type {LedgerAnswer,TopUp} from '../repo/explore';
import {t,label,bookCurrency} from '../i18n';
import {useApp} from '../store/AppContext';
import {addDaysStr,formatMoney,shiftMonth} from '../utils/format';
import {filterSpend,type Selection,type Spend} from '../utils/explore';
import {entryCount} from '../utils/askLabels';
import {topUpTotals,type Flow,all,expense} from '../utils/ledgerQuestions';
import {sumCents} from '../utils/money';
import {readFx} from '../utils/exchange';
import {FxSummary} from './ExchangeSheet';
import {ReceiptLines} from './TopUp';
import {ReadAloud} from '../speech/ReadAloud';
import {Button,Card,Chip,Icon} from './ui';

type Props={
  data:LedgerAnswer;flow:Flow;selection:Selection;demo:boolean;
  go:(next:Selection,period?:string,flow?:Flow)=>void;
};
type Listed=Spend&{credited?:number};

function summarize(data:LedgerAnswer,flow:Flow,selection:Selection,prior:boolean) {
  const date='date' in flow&&flow.date?(prior?addDaysStr(flow.date,-1):flow.date):null;
  const priorMonth=date?!date.startsWith(data.month):prior;
  const inDay=(row:Spend)=>!date||row.date===date;
  const spending=(priorMonth?data.previous:data.rows).filter(inDay);
  const incomes=(priorMonth?data.priorIncomes:data.incomes).filter(inDay);
  const total=(rows:Spend[])=>sumCents(rows,r=>r.amount);
  if(flow.kind==='topup') {
    const rows=(priorMonth?data.priorTopups:data.topups).filter(inDay);
    const totals=topUpTotals(rows);
    const labels={saved:t('充值优惠','Top-up savings'),paid:t('充值实付','Paid for top-ups'),credited:t('充值到账','Card credit')};
    return {title:labels[flow.metric],value:totals[flow.metric],rows,
      equation:[[t('到账','Credit'),totals.credited],[t('实付','Paid'),totals.paid],[t('优惠','Saved'),totals.saved]] as const};
  }
  if(flow.kind==='income') {
    const rows=incomes.filter(r=>!flow.category||r.category.includes(flow.category));
    return {title:flow.category?t('工资收入','Salary'):t('收入','Income'),value:total(rows),rows,equation:[]};
  }
  if(flow.kind==='net') {
    const incoming=total(incomes),outgoing=total(spending);
    const rows=[...incomes,...spending].sort((a,b)=>b.date.localeCompare(a.date));
    return {title:t('收支结余','Net cash flow'),value:incoming-outgoing,rows,
      equation:[[t('收入','Income'),incoming],[t('支出','Expenses'),outgoing]] as const};
  }
  const rows=filterSpend(spending,selection);
  return {title:t('支出','Spending'),value:total(rows),rows,equation:[]};
}

export function FlowAnswer({data,flow,selection,demo,go}:Props) {
  const {palette:p,hideAmount}=useApp();
  const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [before,setBefore]=useState(false);
  const [count,setCount]=useState(6);
  const money=(n:number,sign=false)=>hideAmount?'••••':formatMoney(n,{symbol:true,sign,currency:data.displayCurrency});
  const title={color:p.text,fontSize:17,fontWeight:'700' as const};
  const muted={color:p.textSecondary,fontSize:13,lineHeight:20};
  const big={...title,fontSize:32};
  const original=(r:Spend)=>demo||r.id<1?
    Alert.alert(t('只读示例','Read-only example'),[r.date,label(r.category),label(r.place),label(r.note),money(r.amount)].join('\n')):
    nav.navigate('TxDetail',{txId:r.id});
  const missing=<Card style={{gap:12}}>
    <Text style={title}>{t('当前月份找不到这笔已入账记录','This posted entry is unavailable for this month')}</Text>
    <Text style={muted}>{t('请核对账本、日期和确认状态。','Check the ledger, date and status.')}</Text>
    <Button variant="soft" title={t('查看本月记录','Show this month')} onPress={()=>go(all,data.month,flow.kind==='topup'?{kind:'topup',metric:flow.metric}:expense)}/>
  </Card>;
  if(flow.kind==='entry') {
    const row=data.rows.find(r=>r.id===flow.id);
    if(!row)return missing;
    const fx=readFx(row.fx_json,row.amount,bookCurrency());
    return <Card style={{gap:12}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Text style={{...muted,flex:1}}>{t('这笔消费','This purchase')} · {row.date}</Text>
        <ReadAloud reading={{kind:'summary',metric:'entry',month:data.month,value:row.amount,currency:data.displayCurrency,demo}}/>
      </View>
      <Text style={big} numberOfLines={1} adjustsFontSizeToFit>{money(row.amount)}</Text>
      <Text style={title}>{label(row.category)} · {row.place}</Text>
      {fx&&<FxSummary fx={fx} hidden={hideAmount}/>}
      {!!row.note&&<Text style={muted}>{row.note}</Text>}
      <Button title={t('对比两个月的同类消费','Compare this category')} onPress={()=>go({lens:'drivers',category:row.category,exactCategory:true})}/>
      <Button variant="soft" title={t('看看这里还花了什么','More spending here')} onPress={()=>go({lens:'category',place:row.place})}/>
      <Button variant="ghost" title={t('查看原账单','Open entry')} onPress={()=>original(row)}/>
    </Card>;
  }
  let current,prior;
  try {
    current=summarize(data,flow,selection,false);
    prior=summarize(data,flow,selection,true);
  } catch {
    return <Text style={{...muted,color:p.danger}}>{t('汇总金额过大，请缩小范围。','Total too large. Narrow the scope.')}</Text>;
  }
  const date=flow.date;
  const receipt=flow.kind==='topup'&&flow.id!=null?data.topups.find(r=>r.id===flow.id):undefined;
  if(flow.kind==='topup'&&flow.id!=null&&!receipt)return missing;
  const previous=date?addDaysStr(date,-1):shiftMonth(data.month,-1);
  const showPrior=before&&prior.rows.length>0;
  const rows:Listed[]=showPrior?prior.rows:current.rows;
  const incoming=new Set([...data.priorIncomes,...data.incomes].map(row=>row.id));
  const diff=current.value-prior.value;
  const compare=current.rows.length>0&&prior.rows.length>0&&Number.isSafeInteger(diff);
  const selectTopUp=(r:TopUp)=>go(all,r.date.slice(0,7),{kind:'topup',id:r.id,metric:'saved'});
  const choose=flow.kind==='topup'&&flow.choose;
  return <View style={{gap:13}}>
    {receipt&&<View style={{gap:7}}>
      <Text style={muted}>{receipt.date} · {receipt.category} · #{receipt.id}</Text>
      <ReceiptLines paid={receipt.amount} credited={receipt.credited}/>
      <Button variant="soft" title={t('查看这笔原账单','Open this entry')} onPress={()=>original(receipt)}/>
    </View>}
    {choose?<Card style={{gap:6}}>
      <Text style={title}>{current.rows.length?t('你指的是哪笔充值？','Which top-up?'):t('本月还没有已入账的充值','No posted top-ups this month')}</Text>
      <Text style={muted}>{t('点选一笔查看优惠小票，或切换月份。','Pick a top-up below or switch months.')}</Text>
    </Card>:<Card style={{gap:10}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Text style={{...muted,flex:1}}>{date??data.month} · {current.title} · {entryCount(current.rows.length)}</Text>
        <ReadAloud reading={{kind:'summary',month:data.month,day:!!date,demo,currency:data.displayCurrency,
          metric:flow.kind==='topup'?flow.metric:flow.kind==='income'&&flow.category?'salary':flow.kind,
          value:current.value,empty:!current.rows.length,comparison:compare?prior.value:undefined,
          filtered:!!(selection.place||selection.coffee||selection.category)}}/>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={big}>{money(current.value)}</Text>
      {current.equation.map(([key,value])=><View key={key} style={{flexDirection:'row',gap:10}}>
        <Text style={{...muted,flex:1}}>{key}</Text><Text style={title}>{money(value)}</Text>
      </View>)}
      <Text style={muted}>{previous} · {prior.rows.length?money(prior.value):t('没有同范围记录','No matching entries')}
        {compare&&!hideAmount?'    '+t('变化 ','Change ')+money(diff,true):''}</Text>
      {flow.kind==='topup'&&<View style={{flexDirection:'row',gap:7,flexWrap:'wrap'}}>
        {(['saved','paid','credited'] as const).map((metric,i)=><Chip key={metric}
          label={[t('优惠','Saved'),t('实付','Paid'),t('到账','Credit')][i]} active={flow.metric===metric}
          onPress={()=>go(all,data.month,{...flow,metric})}/>)}
      </View>}
    </Card>}
    <Text style={muted}>{flow.kind==='topup'?t('仅统计已确认充值。优惠不会重复计入收入或消费。','Posted top-ups only. Savings do not count as income or spending.'):
      t('仅统计已入账收支。退款和报销回款计入收入，转账及充值单列。','Posted entries only. Refunds count as income. Transfers and top-ups are separate.')}</Text>
    <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
      <Chip label={(date??data.month)+' · '+current.rows.length} active={!showPrior} onPress={()=>{setBefore(false);setCount(6);}}/>
      {!choose&&!!prior.rows.length&&<Chip label={previous+' · '+prior.rows.length} active={showPrior} onPress={()=>{setBefore(true);setCount(6);}}/>}
    </View>
    {!rows.length&&<Text style={muted}>{t('没有符合条件的记录。','No matching entries.')}</Text>}
    {rows.slice(0,count).map(r=><Pressable key={r.id} accessibilityRole="button"
      onPress={()=>r.credited!=null?selectTopUp({...r,credited:r.credited}):original(r)}
      style={{flexDirection:'row',gap:8,paddingVertical:9,borderBottomWidth:1,borderBottomColor:p.divider,alignItems:'center'}}>
      <View style={{flex:1,gap:4}}>
        <Text style={{color:p.text,fontWeight:'600',fontSize:15}} numberOfLines={1}>{r.credited!=null?r.category:demo?label(r.note||r.category):r.note||label(r.category)}</Text>
        <Text numberOfLines={1} style={muted}>{r.date.slice(5)} · {r.credited!=null?t('实付 ','Paid ')+money(r.amount)+t(' · 到账 ',' · Credit ')+money(r.credited):label(r.category)}</Text>
      </View>
      <Text style={{color:p.text,fontWeight:'600'}}>{r.credited!=null?t('省 ','Saved ')+money(r.credited-r.amount):
        flow.kind==='net'?money(incoming.has(r.id)?r.amount:-r.amount,true):money(r.amount)}</Text>
      <Icon name="chevron-forward" size={15}/>
    </Pressable>)}
    {count<rows.length&&<Button variant="soft" title={t('更多账单','More entries')} onPress={()=>setCount(n=>n+20)}/>}
  </View>;
}
