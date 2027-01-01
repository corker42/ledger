import React,{useEffect,useRef,useState} from 'react';
import {AppState,Keyboard,Pressable,Text,TextInput,View} from 'react-native';
import {fetch as expoFetch} from 'expo/fetch';
import {usePalette} from '../store/AppContext';
import {t,bookCurrency} from '../i18n';
import {useQuery} from '../hooks/useQuery';
import {recentRate} from '../repo/rates';
import {currencies,convertCents,latestQuote,sourceLabel,isRecent,type FxRecord,type Conversion,type Currency,type Observation} from '../utils/exchange';
import {parseCents,decimal} from '../utils/money';
import {Sheet,Button,Icon} from './ui';

type Props={
  initial?:Conversion;record?:FxRecord|null;ledgerId?:number|null;date?:string;
  applyDemo?:(rate:string)=>void;
  close:()=>void;useAmount?:(value:number,fx:FxRecord)=>void;
};

export function FxSummary({fx,hidden=false}:{fx:FxRecord;hidden?:boolean}) {
  const p=usePalette();
  return <View style={{gap:3}}>
    <Text style={{fontSize:14,fontWeight:'600',color:p.text}}>{fx.currency} {hidden?'••••':decimal(fx.amount)} · 1 {fx.inverse?bookCurrency():fx.currency} = {hidden?'••••':fx.rate} {fx.inverse?fx.currency:bookCurrency()}</Text>
    <Text style={{fontSize:12,color:p.textSecondary}}>{fx.observed?sourceLabel(fx.observed)+' · '+new Date(fx.observed.at).toLocaleString():t('手填汇率','Manual rate')}</Text>
  </View>;
}

export function ExchangeSheet({initial,record,close,useAmount,ledgerId,date,applyDemo}:Props) {
  const p=usePalette();
  const base=bookCurrency();
  const [from,setFrom]=useState<Currency>(record?.currency??initial?.from??(base==='USD'?'CNY':'USD'));
  const [to,setTo]=useState<Currency>(initial?.to??base);
  const [inverse,setInverse]=useState(record?.inverse??false);
  const unit=inverse?to:from,price=inverse?from:to;
  const last=useQuery(()=>recentRate(ledgerId!,date!,from,base),[ledgerId,date,from,base],
    !!ledgerId&&!!date&&to===base&&!initial);
  const suggestion=last.data?.fx.currency===from&&last.data.ledgerId===ledgerId&&last.data.date<=date!&&to===base?last.data:null;
  const [amount,setAmount]=useState(record?decimal(record.amount):initial?.amount??'');
  const [rate,setRate]=useState(record?.rate??'');
  const [observed,setObserved]=useState<Observation|undefined>(record?.observed);
  const [busy,setBusy]=useState(false);
  const [issue,setIssue]=useState('');
  const request=useRef<AbortController|null>(null);
  function cancel() {
    request.current?.abort();request.current=null;setBusy(false);
  }
  useEffect(()=>{
    const listener=AppState.addEventListener('change',s=>{if(s!=='active')cancel();});
    return ()=>{request.current?.abort();request.current=null;listener.remove();};
  },[]);
  function choose(origin:Currency,destination:Currency) {
    if(origin===from&&destination===to)return;
    cancel();setIssue('');setRate('');setInverse(false);setObserved(undefined);setFrom(origin);setTo(destination);
  }
  async function quote() {
    cancel();Keyboard.dismiss();
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);setIssue('');
    try {
      const entry=await latestQuote(unit,price,controller.signal,expoFetch);
      if(request.current!==controller||controller.signal.aborted)return;
      setRate(entry.rate);setObserved(entry.observed);
    } catch {
      if(request.current===controller&&!controller.signal.aborted)
        setIssue(t('没有可用的新报价。原输入已保留，请手填或重试。','No recent quote. Previous input kept. Enter a rate or retry.'));
    } finally {
      if(request.current===controller){request.current=null;setBusy(false);}
    }
  }
  const cents=parseCents(amount);
  const value=cents&&convertCents(cents,rate,inverse);
  const muted={fontSize:13,lineHeight:19,color:p.textSecondary};
  const input={fontSize:20,fontWeight:'600' as const,color:p.text,paddingVertical:10,paddingHorizontal:14,backgroundColor:p.bg,borderRadius:13};
  function units(side:'from'|'to'){
    const original=side==='from';
    return <View style={{flexDirection:'row',gap:6}}>
      {currencies.map(unit=>{
        const selected=unit===(original?from:to);
        return <Pressable key={unit} accessibilityRole="button" accessibilityState={{selected}}
          accessibilityLabel={(original?t('原币 ','From '):t('目标币种 ','To '))+unit}
          style={{flex:1,borderRadius:12,minHeight:39,alignItems:'center',justifyContent:'center',backgroundColor:selected?p.primary:p.primarySoft}}
          onPress={()=>original?choose(unit,unit===to?from:to):choose(unit===from?to:from,unit)}>
          <Text style={{fontWeight:'600',color:selected?p.onPrimary:p.primary}}>{unit}</Text>
        </Pressable>;
      })}
    </View>;
  }
  return <Sheet visible title={t('汇率换算','Currency converter')} onClose={()=>{cancel();close();}} closeLabel={t('关闭','Close')}>
    <View style={{gap:10,paddingHorizontal:18,paddingVertical:12}}>
      <Text style={muted}>{t('原币金额','Original amount')}</Text>
      {units('from')}
      <TextInput style={input} placeholderTextColor={p.textTertiary} placeholder="0.00" accessibilityLabel={t('原币金额','Original amount')}
        value={amount} onChangeText={setAmount} selectTextOnFocus keyboardType="decimal-pad" maxLength={14}/>
      <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
        <Text style={muted}>{t('换算为','Convert to')}</Text>
        <Pressable accessibilityRole="button" onPress={()=>choose(to,from)} hitSlop={6} style={{flexDirection:'row',gap:6,alignItems:'center'}}>
          <Icon name="swap-horizontal" size={16} color={p.primary}/><Text style={{color:p.primary}}>{t('对调币种','Swap currencies')}</Text>
        </Pressable>
      </View>
      {units('to')}
      <View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
        <Text style={{...muted,flex:1}}>1 {unit} = ? {price}</Text>
        <Pressable accessibilityRole="button" hitSlop={5} onPress={()=>{
          cancel();setInverse(!inverse);setObserved(undefined);setRate('');setIssue('');
        }}><Text style={{color:p.primary}}>{t('反向报价','Invert rate')}</Text></Pressable>
        <Pressable accessibilityRole="button" hitSlop={5} onPress={()=>{cancel();setRate('');setObserved(undefined);setIssue('');}}>
          <Text style={{color:p.primary}}>{t('清空','Clear')}</Text>
        </Pressable>
      </View>
      <TextInput style={input} value={rate} onChangeText={s=>{cancel();setRate(s);setObserved(undefined);setIssue('');}}
        placeholder={t('输入汇率，最多 8 位小数','Rate, up to 8 decimals')} placeholderTextColor={p.textTertiary}
        accessibilityLabel={t('汇率','Rate')} keyboardType="decimal-pad" maxLength={15}/>
      {suggestion&&!rate&&!busy&&<Pressable accessibilityRole="button" onPress={()=>{
        cancel();setInverse(!!suggestion.fx.inverse);setObserved(suggestion.fx.observed);
        setRate(suggestion.fx.rate);setIssue(t('已带入历史汇率，请核对当时的扣款。','Previous rate used. Verify your actual payment.'));
      }}>
        <Text style={{color:p.primary}}>{t('沿用 ','Reuse ')}{suggestion.date} · 1 {suggestion.fx.inverse?base:from} = {suggestion.fx.rate} {suggestion.fx.inverse?from:base}</Text>
      </Pressable>}
      {observed&&<Text style={muted}>{sourceLabel(observed)} · {new Date(observed.at).toLocaleString()}
        {!isRecent(observed)?t(' · 历史报价',' · Historical quote'):''}</Text>}
      {!!issue&&<Text style={{...muted,color:p.warning}}>{issue}</Text>}
      {value?<Text style={{fontSize:27,color:p.primary,fontWeight:'700'}} numberOfLines={1} adjustsFontSizeToFit>{to} {decimal(value)}</Text>
        :amount&&rate?<Text style={{...muted,color:p.warning}}>{t('请核对金额和汇率。换算结果至少为 0.01。','Check amount and rate. The result must be at least 0.01.')}</Text>:null}
      {applyDemo?(unit==='USD'&&price==='CNY'?
        <Button title={t('将此汇率用于示例','Apply to sample')} disabled={!value||busy||Number(rate)<0.1||Number(rate)>100} onPress={()=>applyDemo(rate)}/>:
        <Text style={muted}>{t('示例使用 1 美元兑多少人民币的报价。','The sample takes CNY per USD.')}</Text>):
        to===base&&from!==base&&useAmount?<Button title={initial?t('带入记账草稿 · ','Review entry · ')+base:t('使用换算金额','Use converted amount')}
        disabled={!value||busy} onPress={()=>{
          if(value&&cents&&!busy){
            Keyboard.dismiss();
            useAmount(value,{currency:from,amount:cents,rate,...(inverse?{inverse:true}:{}),...(observed?{observed}:{})});
          }
        }}/>:<Text style={muted}>{t('换算为以下币种后可带入当前账本 · ','To use this result, convert to ')+base}</Text>}
      <Button variant="soft" title={busy?t('停止查询','Cancel lookup'):t('查询参考汇率','Look up rate')} onPress={busy?cancel:quote}/>
      <Text style={muted}>{t('仅点查询时联网，向 currency-converter.live 请求固定汇率表，失败时尝试 exchangerate.fun。不会传金额、日期或账单。以实际扣款为准。','Lookup requests a fixed table from currency-converter.live, with exchangerate.fun as fallback. No amounts, dates or entries are shared. Check your actual payment.')}</Text>
    </View>
  </Sheet>;
}
