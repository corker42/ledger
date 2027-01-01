import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Pressable, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { useApp } from '../store/AppContext';
import { useMotion } from '../hooks/useMotion';
import { useQuery } from '../hooks/useQuery';
import { purchases, updateUses } from '../repo/useBook';
import { todayStr } from '../utils/format';
import { bookCurrency, currencySign, t } from '../i18n';
import { Icon } from '../components/ui';
import { Action, s } from '../day/Paper';
import { DemoUses, UseBook } from '../day/UseBook';
import { exactMoney } from '../day/tripModel';

type Props=NativeStackScreenProps<RootStackParamList,'UseBook'>;

export default function UseScreen(props:Props) {
  const {hideAmount,ledgerId,palette:p}=useApp();
  if (hideAmount || ledgerId==null || (props.route.params?.ledgerId!=null && props.route.params.ledgerId!==ledgerId)){
    return <View style={{flex:1,padding:20,justifyContent:'center',gap:12}}>
      <Text style={{color:p.text}}>{t('请确认当前账本并打开金额显示后再查看。','Check your ledger and show amounts to continue.')}</Text>
      <Action text={t('返回','Back')} onPress={props.navigation.goBack}/>
    </View>;
  }
  return <Items key={bookCurrency()+':'+ledgerId} {...props} ledger={ledgerId}/>;
}

function Items({ledger,navigation,route}:Props & {ledger:number}) {
  const {refresh,palette:p}=useApp();
  const [demo,setDemo]=useState(false);
  const [day,setDay]=useState(todayStr);
  const [chosen,choose]=useState(route.params?.txId);
  const [closePanel,setClosePanel]=useState<(()=>void)|null>(null);
  const handlePanel=useCallback((close:(()=>void)|null)=>setClosePanel(()=>close),[]);
  const focused=useIsFocused();
  const motion=useMotion();
  useEffect(()=>{
    if (!closePanel || !focused) return;
    const sub=BackHandler.addEventListener('hardwareBackPress',()=>{closePanel(); return true;});
    return ()=>sub.remove();
  },[closePanel,focused]);
  useEffect(()=>{
    // Day boundaries matter for an item left open overnight.
    let timer:ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      const now=new Date();
      setDay(todayStr());
      const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
      timer=setTimeout(check,midnight.getTime()-now.getTime()+250);
    }
    check();
    const subscription=AppState.addEventListener('change',state=>{if (state==='active')check();});
    return ()=>{clearTimeout(timer);subscription.remove();};
  },[]);
  // A refresh may start before either of two quick punches finishes. Only a read
  // started after that item's successful write can take over from its local copy.
  const committed=useRef(0);
  const [patches,setPatches]=useState(()=>new Map<number,{raw:string;revision:number}>());
  const q=useQuery(async()=>{
    const seen=committed.current;
    return {list:await purchases(ledger,day),day,seen};
  },[ledger,day],!demo);
  const current=q.data?.day===day?q.data:undefined;
  const seen=current?.seen??0;
  const items=current?.list.map(item=>{
    const patch=patches.get(item.id);
    return patch && patch.revision>seen ? {...item,raw:patch.raw} : item;
  });
  const first=items?.[0]?.id;
  useLayoutEffect(()=>{
    if (!demo && chosen==null && first!=null) choose(first);
  },[demo,chosen,first]);
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={[s.line,{paddingHorizontal:6,minHeight:56}]}>
      <View style={{flex:1}}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('返回','Back')} onPress={closePanel??navigation.goBack}
          style={{width:40,height:44,justifyContent:'center',alignItems:'center'}}>
          <Icon name="chevron-back" size={23} color={p.text}/>
        </Pressable>
      </View>
      <Text style={{color:p.text,fontSize:18,fontWeight:'700'}}>{t('用回来','Use days')}</Text>
      <View style={{flex:1,alignItems:'flex-end'}}>
        <Pressable accessibilityRole="button" onPress={()=>setDemo(!demo)}
          accessibilityLabel={demo?t('回到已买物件','Show purchases'):t('查看合成示例','Show sample')}
          style={[s.line,{paddingHorizontal:8,minHeight:44,gap:4}]}>
          <Text style={{color:p.primary,fontWeight:'600',fontSize:13,flexShrink:1}}>{demo?t('示例','Sample'):t('已买物件','My items')}</Text>
          <Icon name="swap-horizontal" size={16} color={p.primary}/>
        </Pressable>
      </View>
    </View>
    {demo?<DemoUses motion={motion} onChoosingChange={handlePanel}/>:q.error?<Action text={t('读取失败，重试','Could not load. Retry')} onPress={q.reload}/>:
      !items?<ActivityIndicator color={p.primary} style={{marginTop:60}}/>:!items.length?
        <View style={{padding:22,gap:14}}>
          <Text style={[s.title,{color:p.text}]}>{chosen!=null?t('选中的物件已不在清单中','This item is no longer available'):t('想起一件常用的东西','What do you use often?')}</Text>
          <Text style={{fontSize:15,lineHeight:24,color:p.textSecondary}}>{t('在购物清单里，给一件物品关联已入账的支出。用过一天就在这里打一个孔。','Link a purchase on your wish list and mark the days you actually use it.')}</Text>
          <Action variant="ink" text={t('打开购物清单','Open wish list')} onPress={()=>navigation.navigate('Wishes')}/>
          <Action variant="soft" text={t('先用示例相机试试','Try the sample camera')} onPress={()=>setDemo(true)}/>
        </View>:
        <UseBook items={items} today={day} selectedId={chosen??first} onChoose={choose} onChoosingChange={handlePanel}
          money={n=>exactMoney(n,currencySign())} motion={motion}
          onRead={id=>navigation.push('TxDetail',{txId:id})}
          onSave={async(item,uses)=>{
            const today=todayStr();
            if(today!==day){setDay(today);throw Error('Day changed');}
            try {await updateUses(ledger,item,uses,today);}
            catch(error){q.reload(); throw error;}
            const patch={raw:JSON.stringify(uses),revision:++committed.current};
            setPatches(previous=>{
              const next=new Map(previous);
              for (const [id,entry] of next) if (entry.revision<=seen) next.delete(id);
              return next.set(item.id,patch);
            });
            refresh();
          }}/>}
  </View>;
}
