import { t, label, isEnglish, bookCurrency } from '../i18n';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { modelNotice, monthAbbr } from '../utils/askLabels';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, AppState, Keyboard, Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {useFocusEffect,useRoute,type RouteProp} from '@react-navigation/native';
import type {TabParamList} from '../navigation/types';
import {parseConversion,type Conversion} from '../utils/exchange';
import {ExchangeSheet} from '../components/ExchangeSheet';
import {FlowAnswer} from '../components/FlowAnswer';
import {readDemo,lunch,demoStart} from '../utils/demoLedger';
import {all,expense,forPeriod,localQuestion,withoutLargest,type Flow} from '../utils/ledgerQuestions';
import {formatMoney,todayStr,shiftMonth} from '../utils/format';
import {TopUpTour} from '../components/TopUp';
import AddTransactionSheet,{type AddTxPreset} from '../components/AddTransactionSheet';
import {fetch as expoFetch} from 'expo/fetch';
import {useApp} from '../store/AppContext';
import {readExplore} from '../repo/explore';
import {ask, type Lens, type Selection} from '../utils/explore';
import {useQuery} from '../hooks/useQuery';
import {Button, Chip, Icon, Loading, Sheet} from '../components/ui';
import AnswerView from '../components/AnswerView';
import {createModel, exampleText, messageFor, type ModelConfig} from '../utils/model';
import ModelSheet from '../components/ModelSheet';

const lenses = (): {value:Lens; label:string;icon:string}[]=>[
  {value:'place',label:t('地点','Places'),icon:'map-outline'},
  {value:'change',label:t('变化','Change'),icon:'git-compare-outline'},
  {value:'category',label:t('分类','Groups'),icon:'grid-outline'},
  {value:'drivers',label:t('拆分','Split'),icon:'analytics-outline'},
  {value:'budget',label:t('预算','Budget'),icon:'wallet-outline'},
];

export default function ExploreScreen(){
  const {ledgerId}=useApp();
  const {params}=useRoute<RouteProp<TabParamList,'Explore'>>();
  const request=params?.ledgerId&&params.ledgerId!==ledgerId?undefined:params;
  return ledgerId?<Explorer key={ledgerId+'-'+(request?.nonce??0)} ledger={ledgerId} request={request}/>:<Loading/>;
}

function Explorer({ledger,request}:{ledger:number;request:TabParamList['Explore']}){
  const {month:realMonth,setMonth:setRealMonth,palette:p,ledgers,hideAmount,setHideAmount,version}=useApp();
  const [demo,setDemo]=useState(request?.target==='demo');
  const [demoMonth,setDemoMonth]=useState(demoStart);
  const [demoRate,setDemoRate]=useState('7.20');
  const [sampleUnit,setSampleUnit]=useState<'USD'|'CNY'|null>(null);
  const usdSample=(sampleUnit??(isEnglish()?'USD':'CNY'))==='USD';
  const month=demo?demoMonth:realMonth;
  const setMonth=demo?setDemoMonth:setRealMonth;
  const [conversion,setConversion]=useState<Conversion|null>(null);
  const [practice,setPractice]=useState(false);
  const [draft,setDraft]=useState<AddTxPreset|null>(null);
  const [flow,setFlow]=useState<Flow>(()=>request?.target==='topup'?{kind:'topup',metric:'saved',id:request.id}:
    request?.target==='entry'&&request.id?{kind:'entry',id:request.id}:expense);
  const active=ledgers.find(item=>item.id===ledger);
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [question,setQuestion]=useState('');
  const [issue,setIssue]=useState('');
  const [selection,setSelection]=useState<Selection>(demo?lunch:request?.target==='change'?{lens:'change'}:all);
  const [calendar,setCalendar]=useState(false);
  const [showYear,setShowYear]=useState(Number(month.slice(0,4)));
  const [help,setHelp]=useState(false);
  const [settings,setSettings]=useState(false);
  const [model,setModel]=useState<ModelConfig|null>(null);
  const [pending,setPending]=useState(false);
  const [receipt,setReceipt]=useState('');
  const activeRequest=useRef<AbortController|null>(null);
  const cancel=useCallback(()=>{
    activeRequest.current?.abort();
    activeRequest.current=null;
    setPending(false);
  },[]);
  useFocusEffect(useCallback(()=>()=>{cancel();setSettings(false);},[cancel]));
  useEffect(()=>{
    cancel();
    return ()=>activeRequest.current?.abort();
  },[month,version,cancel]);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>{
      if(state!=='active'){cancel();setSettings(false);setModel(null);setReceipt('');}
    });
    return ()=>listener.remove();
  },[cancel]);
  const q=useQuery(()=>readExplore(ledger,month),[ledger,month],!demo);
  const sample=useMemo(()=>demo?readDemo(month,usdSample?demoRate:undefined):null,[demo,month,usdSample,demoRate]);
  const data:import('../repo/explore').LedgerAnswer|null=sample??(q.data?.month===month&&q.data.ledgerId===ledger?q.data:null);
  const ready=!!data&&(demo||!q.error);
  const filtered=!!(selection.place||selection.category||selection.coffee);
  const spending=flow.kind==='expense'&&!flow.date;
  const trial=useMemo(()=>data&&flow.kind==='expense'&&flow.skipLargest?
    withoutLargest(data.rows,selection):null,[data,flow,selection]);
  const samplePrompt=t(exampleText,'Why did lunch costs rise on Jiangling Road?');
  const shortcuts=[
    {name:t('全部支出','All spending'),on:spending&&!filtered&&selection.lens==='place'&&!trial,run:()=>go(all)},
    demo?{name:t('江陵路午餐','Jiangling lunch'),on:selection.place===lunch.place&&selection.category===lunch.category,run:()=>go(lunch,demoStart)}
      :{name:t('充值优惠','Top-up savings'),on:flow.kind==='topup',run:()=>go(all,month,{kind:'topup',metric:'saved'})},
    {name:t('收支结余','Net cash flow'),on:flow.kind==='net',run:()=>go(all,month,{kind:'net'})},
  ];
  const instructions={fontSize:14,lineHeight:23,color:p.textSecondary};
  function switchBook(useDemo:boolean) {
    cancel();Keyboard.dismiss();
    setIssue('');setReceipt('');setQuestion('');setDemo(useDemo);setDemoMonth(demoStart);
    setFlow(expense);setSelection(useDemo?lunch:all);
    scroll.current?.scrollTo({y:0,animated:false});
  }
  function go(next:Selection,period=month,mode:Flow=expense){
    if (period<'1900-01'||period>'2199-12'||(demo&&!period.startsWith('2025-'))) {
      setIssue(t('示例仅包含 2025 年记录。','The sample covers 2025 only.'));
      return;
    }
    setFlow(mode);
    cancel();
    setReceipt('');
    Keyboard.dismiss();
    setSelection(next);
    setMonth(period);
    setIssue('');
    setQuestion('');
    scroll.current?.scrollTo({y:0,animated:false});
  }
  async function send(text:string,viaModel=true){
    if(!data || !ready || activeRequest.current) return;
    Keyboard.dismiss();
    setReceipt('');
    setIssue('');
    scroll.current?.scrollTo({y:0,animated:true});
    const exchange=parseConversion(text,demo?'CNY':bookCurrency());
    if(exchange){setConversion(exchange);setQuestion('');return;}
    const local=localQuestion(text,data,selection,flow,demo?'2025-12-31':todayStr());
    if(local==='unsupported') {
      setIssue(t('没有改变当前结果。请从原账单问「这笔」，或指定一个月份和统计范围。','The view is unchanged. Open an entry for “this one”, or give a month and scope.'));
      return;
    }
    if(local){go(local.selection,local.month,local.flow);return;}
    let failure='';
    if(model && viaModel){
      const controller=new AbortController();
      activeRequest.current=controller;
      setPending(true);
      try {
        const result=await createModel(model,expoFetch).interpret({
          text,month,selection,vocabulary:data.vocabulary,
        },controller.signal);
        if (activeRequest.current!==controller || controller.signal.aborted) return;
        go(result.selection,result.month);
        setIssue('');
        setReceipt(t('模型已解析 · ','Parsed by AI · ')+text);
        return;
      } catch(error) {
        if (activeRequest.current!==controller || controller.signal.aborted) return;
        failure=modelNotice(messageFor(error));
      } finally {
        if (activeRequest.current===controller) {activeRequest.current=null;setPending(false);}
      }
    }
    const result=ask(text,selection,data.vocabulary,month);
    if(result) {
      go(result.selection,result.month);
      const fallback=failure?failure+t('本次使用离线识别。',' Used offline matching.'):'';
      setIssue(fallback);
    } else {
      setIssue(failure+(/\bcoffee\b/i.test(text)
        ? t('未匹配咖啡分类。若要统计所有饮品，请试试“饮料”。','No coffee category matched. Try “Drinks” to include all beverages.')
        : t('未切换分析范围。可试试“哪类开销最大”，或点下方的选项。',' No change. Try “Top category” or tap a shortcut.')));
    }
  }
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:18,paddingVertical:11}}>
      <Text style={{fontSize:25,fontWeight:'800',color:p.text}}>{t('问账','Ask')}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{fontSize:12,color:p.textSecondary,flex:1}}>
        {demo?t('只读示例','Demo'):active?.name}
      </Text>
      <LanguageSwitch/>
      <Pressable onPress={()=>setHideAmount(!hideAmount)} hitSlop={8} accessibilityLabel={hideAmount?t('显示金额','Show amounts'):t('隐藏金额','Hide amounts')}>
        <Icon name={hideAmount?'eye-off-outline':'eye-outline'} size={20}/></Pressable>
      <Pressable onPress={()=>{setShowYear(Number(month.slice(0,4)));setCalendar(true);}}
        accessibilityRole="button" style={{flexDirection:'row',alignItems:'center',padding:9,gap:5}}>
        <Text style={{fontSize:15,fontWeight:'600',color:p.text}}>{month.replace('-',' / ')}</Text>
        <Icon name="chevron-down" size={14} color={p.primary}/>
      </Pressable>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" ref={scroll} showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:18,gap:14,paddingBottom:32}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('大模型接口','AI settings')} hitSlop={6}
          style={{flexDirection:'row',alignItems:'center',gap:6,flexShrink:1}}
          onPress={()=>{cancel();Keyboard.dismiss();setSettings(true);}}>
          <Icon name={model?'sparkles':'options-outline'} size={16} color={p.primary}/>
          <Text numberOfLines={1} style={{fontSize:14,color:p.primary,fontWeight:'600',flexShrink:1}}>
            {model?model.model:t('接入大模型','Connect AI')}
          </Text>
          <Icon name="chevron-forward" size={14} color={p.primary}/>
        </Pressable>
        <Text numberOfLines={1} style={{fontSize:12,color:p.textSecondary,flex:1}}>{model?t('本机算账','Local math'):t('离线','Offline')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('汇率换算','Currency converter')} onPress={()=>setConversion(parseConversion('汇率',demo?'CNY':bookCurrency()))}
          style={{flexDirection:'row',gap:4,alignItems:'center',paddingVertical:6}}>
          <Icon name="globe-outline" color={p.primary} size={15}/><Text style={{fontSize:13,color:p.primary}}>{t('汇率','FX')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={()=>switchBook(!demo)} style={{flexDirection:'row',alignItems:'center',gap:5,paddingVertical:6}}>
          <Icon name={demo?'exit-outline':'flask-outline'} size={16} color={p.primary}/>
          <Text style={{fontSize:13,color:p.primary,fontWeight:'600'}}>{demo?t('回我的账本','My ledger'):t('试用示例','Try demo')}</Text>
        </Pressable>
      </View>
      <View style={{backgroundColor:p.card,borderWidth:1,borderColor:p.border,borderRadius:24,paddingHorizontal:8,
        paddingLeft:15,minHeight:54,flexDirection:'row',gap:8,alignItems:'center'}}>
        <Icon name="sparkles" color={p.primary} size={18}/>
        <TextInput accessibilityLabel={t('问问这本账','Ask this ledger')} style={{color:p.text,flex:1,fontSize:15,paddingVertical:9}}
          placeholderTextColor={p.textSecondary} placeholder={t('这个月钱都花在哪儿了？','Where did I spend this month?')}
          maxLength={120} editable={!pending} value={question} onChangeText={setQuestion} returnKeyType="search"
          onSubmitEditing={()=>send(question.trim()||t('钱花在哪儿了','Where did I spend?'))}/>
        <Pressable onPress={()=>pending?cancel():send(question.trim()||t('钱花在哪儿了','Where did I spend?'))} disabled={!ready&&!pending}
          accessibilityRole="button" accessibilityLabel={pending?t('停止提问','Cancel question'):t('提问','Ask')} hitSlop={4}
          style={{borderRadius:22,backgroundColor:p.primary,padding:9,opacity:ready?1:0.5}}>
          <Icon name={pending?'stop':'arrow-up'} size={19} color={p.onPrimary}/>
        </Pressable>
      </View>
      <View style={{flexDirection:'row',gap:7}}>
        {shortcuts.map(item=><Pressable accessibilityRole="button" key={item.name} disabled={!ready||pending}
          accessibilityState={{selected:item.on,disabled:!ready||pending}} onPress={item.run}
          style={{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:5,minHeight:40,borderRadius:16,backgroundColor:item.on?p.primary:p.primarySoft}}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:13,color:item.on?p.onPrimary:p.primary,fontWeight:'600'}}>{item.name}</Text>
        </Pressable>)}
      </View>
      {issue?<Text accessibilityLiveRegion="polite" style={{...instructions,color:p.warning}}>{issue}</Text>:null}
      {!!receipt&&<Text accessibilityLiveRegion="polite" style={instructions}>{receipt}</Text>}
      <View style={{flexDirection:'row',borderBottomWidth:1,borderBottomColor:p.border}}>
        {lenses().map(item=>{
          const on=spending&&selection.lens===item.value;
          const color=on?p.primary:p.textSecondary;
          return <Pressable accessibilityRole="tab" accessibilityState={{selected:on}} key={item.value}
            onPress={()=>go(item.value==='budget'?{lens:'budget'}:{...selection,lens:item.value})}
            style={{flex:1,alignItems:'center',justifyContent:'center',gap:3,flexDirection:isEnglish()?'column':'row',paddingBottom:11,
              paddingTop:4,borderBottomWidth:2,borderBottomColor:on?p.primary:'transparent'}}>
            <Icon name={item.icon} color={color} size={17}/>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:14,color,fontWeight:on?'700':'500'}}>{item.label}</Text>
          </Pressable>;
        })}
      </View>
      {pending?<View style={{flexDirection:'row',alignItems:'center',gap:9}}>
        <ActivityIndicator color={p.primary}/><Text style={instructions}>{t('模型正在理解问句，可随时停止','Reading your question. Tap stop to cancel.')}</Text>
      </View>:model&&demo&&!filtered&&month===demoStart?
        <Pressable accessibilityRole="button" onPress={()=>{setQuestion(samplePrompt);void send(samplePrompt);}}>
          <Text style={{fontSize:14,lineHeight:21,color:p.primary}}>{t('试问 · ','Try · ')}{samplePrompt}</Text>
        </Pressable>:null}
      {demo&&<View style={{flexDirection:'row',gap:8,alignItems:'center'}}>
        <Text style={{color:p.primary,fontSize:13,flex:1}}>{t('小禾的 2025 · 虚构示例，不写入你的账本','2025 sample · Nothing saved')}
          {usdSample?' · '+t('演示汇率 ','Demo rate ')+'1 USD = '+demoRate+' CNY':''}</Text>
        <Pressable accessibilityRole="button" onPress={()=>setSampleUnit(usdSample?'CNY':'USD')} hitSlop={5}>
          <Text style={{fontSize:13,fontWeight:'600',color:p.primary}}>{usdSample?'→ CNY':'→ USD'}</Text>
        </Pressable>
      </View>}
      {filtered && <View style={{gap:7,flexDirection:'row',flexWrap:'wrap'}}>
        {selection.coffee&&<Chip icon="close-circle" active label={t('咖啡 · 分类、备注与标签','Coffee · category, note, tag')} onPress={()=>go({...selection,coffee:false},month,flow)}/>}
        {(['place','category'] as const).map(k=>selection[k]?
          <Chip key={k} icon="close-circle" active label={k==='place'&&!demo?selection[k]!:label(selection[k]!)}
            onPress={()=>go({...selection,[k]:undefined},month,flow)}/>:null)}
      </View>}
      {trial&&<Pressable accessibilityRole="button" onPress={()=>go(selection)}
        style={{backgroundColor:p.primarySoft,padding:12,borderRadius:14,gap:5}}>
        <Text style={{color:p.primary,fontWeight:'600'}}>{t('仅做试算 · 点此还原','What-if only · Tap to reset')}</Text>
        <Text style={instructions}>{trial.largest?t('本月已去掉最大一笔 ','Excluded this month’s largest entry ')+
          trial.largest.date+' · '+label(trial.largest.category)+' · '+(hideAmount?'••••':formatMoney(trial.largest.amount,{symbol:true,currency:data?.displayCurrency})):
          t('没有可去掉的记录。','No expense to exclude.')}</Text>
      </Pressable>}
      {!demo&&q.error?<Button title={t('账单读取失败，点此重试','Could not load entries. Tap to retry.')} onPress={q.reload}/>:!data?<Loading/>:
        spending?<AnswerView key={JSON.stringify([ledger,demo,month,selection,flow])} selection={selection} trial={!!trial?.largest}
          data={trial?{...data,rows:trial.rows}:data} select={go} demo={demo}/>:
        <FlowAnswer key={JSON.stringify([ledger,demo,month,selection,flow])} data={data} selection={selection} flow={flow} go={go} demo={demo}/>}
      <View style={{gap:9}}>
        <Text style={{color:p.text,fontSize:15,fontWeight:'600'}}>{t('继续问','Keep exploring')}</Text>
        <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
          <Chip label={t('收入','Income')} onPress={()=>go(all,month,{kind:'income'})}/>
          {(!demo||month>'2025-01')&&<Chip label={t('上个月呢？','Last month?')} onPress={()=>go(selection,shiftMonth(month,-1),forPeriod(flow))}/>}
          {spending&&selection.lens!=='budget'&&<>
            <Chip label={t('和上个月相比呢？','Compare months')} onPress={()=>go({...selection,lens:'drivers'},month,flow)}/>
            {!trial&&<Chip label={t('去掉最大一笔呢？','Exclude largest')} onPress={()=>go(selection,month,{kind:'expense',skipLargest:true})}/>}
          </>}
          <Chip label={t('充值练习','Try a top-up')} icon="receipt-outline" onPress={()=>setPractice(true)}/>
        </View>
      </View>
      <Pressable onPress={()=>setHelp(true)} style={{flexDirection:'row',alignItems:'center',gap:7,paddingVertical:8}}>
        <Icon name="information-circle-outline" size={17}/>
        <Text style={{color:p.textSecondary,fontSize:13}}>{t('问账怎样工作 · 数据与隐私','How Ask works · Data & privacy')}</Text>
      </Pressable>
    </ScrollView>
    {conversion&&<ExchangeSheet initial={conversion} close={()=>setConversion(null)}
      applyDemo={demo?rate=>{setDemoRate(rate);setSampleUnit('USD');setConversion(null);}:undefined}
      useAmount={demo?undefined:(amount,fx)=>{
      setConversion(null);setDraft({type:'expense',amount,fx_json:JSON.stringify(fx),date:todayStr()});
    }}/>}
    {practice&&<TopUpTour close={()=>setPractice(false)} draft={entry=>{
      setPractice(false);switchBook(false);setDraft(entry);
    }}/>}
    {draft&&<AddTransactionSheet visible preset={draft} onClose={()=>setDraft(null)}/>}
    {settings&&<ModelSheet current={model} close={()=>setSettings(false)} apply={next=>{
      setModel(next);setSettings(false);setReceipt('');setIssue('');setQuestion('');
    }}/>}
    <Sheet visible={calendar} title={t('查看月份','Choose a month')} onClose={()=>setCalendar(false)}>
      <View style={{padding:18,gap:13}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
          <Button variant="ghost" title={t('上一年','Previous')} disabled={demo||showYear<=1900} onPress={()=>setShowYear(y=>y-1)}/>
          <Text style={{color:p.text,fontSize:19,fontWeight:'700'}}>{showYear}</Text>
          <Button variant="ghost" title={t('下一年','Next')} disabled={demo||showYear>=2199} onPress={()=>setShowYear(y=>y+1)}/>
        </View>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
          {Array.from({length:12},(_,i)=>{
            const key=showYear+'-'+String(i+1).padStart(2,'0');
            return <Button key={key} style={{width:'22%'}} variant={key===month?'primary':'soft'}
              title={monthAbbr(i+1)} onPress={()=>{setCalendar(false);go(selection,key,forPeriod(flow));}}/>;
          })}
        </View>
        {demo&&<Button title={t('回到示例起点 · 2025 年 12 月','Reset demo · Dec 2025')} variant="ghost"
          onPress={()=>{setCalendar(false);go(lunch,demoStart);}}/>}
      </View>
    </Sheet>
    <Sheet visible={help} title={t('关于问账','About Ask')} onClose={()=>setHelp(false)}>
      <View style={{padding:20,gap:16}}>
        <Text style={instructions}>{t('默认离线。启用大模型后，需要模型解析的问句会把原文、视图类型和月份交给指定服务。快捷筛选和充值计算只在本机运行。模型不读账单，无法写入或修改数据。','Offline by default. With AI on, questions that need it send their wording, current view and month to your provider. Quick filters and top-ups run locally. The model cannot access or change entries.')}</Text>
        <Text style={instructions}>{t('本机用短句相似度识别地点、类别、环比与预算问题，OpenUI Lang 把结果组织成可点选的视图。金额来自当前账本，不能用问句改账。','Local matching recognizes common questions about places, categories, changes and budgets. OpenUI Lang displays interactive results. All amounts come from the active ledger. Try “Why did lunch costs rise on Jiangling Road?” in the demo.')}</Text>
        <Text style={instructions}>{t('“上个月”以上方所选月份为准。追问会延续筛选，点标签可取消。月度对比按实际记入的流水计算，缺少记录不代表没有消费。','Last month means the month before the one selected above. Follow-ups keep your filters. Tap a filter to remove it. A gap in the ledger does not prove there was no spending.')}</Text>
        <Text style={instructions}>{t('“小禾的 2025”是只读示例，示例中的今天指 12 月 31 日。热区图按支出展示最多四处地点，不代表地理距离。确认后才打开 Google 地图搜索预览中的地名。高德使用选中的地名或地标与类别。','The sample is read-only. Today in the sample means Dec 31, 2025. Circles show up to four places ranked by spending, independent of geography. Google Maps gets the displayed search only after confirmation. Amap searches use the selected place or landmark and category.')}</Text>
      </View>
    </Sheet>
  </View>;
}
