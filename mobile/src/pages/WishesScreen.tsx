import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel, isEnglish } from '../i18n';
import { sampleText } from '../utils/sampleText';
import React,{useState} from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { useApp } from '../store/AppContext';
import { Button, Card, Chip, Icon, IconCircle, Input, ProgressBar, Segmented, Sheet } from '../components/ui';
import AddTransactionSheet, { type AddTxPreset } from '../components/AddTransactionSheet';
import { useQuery } from '../hooks/useQuery';
import { formatMoney, yuanToCents, todayStr } from '../utils/format';
import { listTransactions } from '../repo/transactions';
import { listWishes, saveWish, forgetWish, fundWish, linkPurchase, unlinkPurchase, type Wish } from '../repo/wishes';

type Tab = 'wish' | 'bought';
export default function WishesScreen() {
  const {palette:p,ledgerId,refresh,hideAmount}=useApp();
  const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [tab,setTab]=useState<Tab>('wish');
  const [editing,setEditing]=useState<Wish|null>();
  const [name,setName]=useState('');
  const [price,setPrice]=useState('');
  const [buy,setBuy]=useState<AddTxPreset|null>(null);
  const [link,setLink]=useState<Wish|null>(null);
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(20);
  const saving=React.useRef(false);
  const [busy,setBusy]=useState(false);
  const {data,error,reload}=useQuery(()=>listWishes(ledgerId!),[ledgerId],ledgerId!=null);
  const entries=useQuery(async()=>({search,rows:await listTransactions({ledgerId,keyword:search,limit:limit+1,
    type:'expense',status:'done',endDate:todayStr()})}),[ledgerId,search,link?.id,limit],!!link);
  const rows=(data??[]).filter(w=>w.ledger_id===ledgerId && (tab==='bought')===(w.tx_id!==null));
  const fmt=(v:number)=> hideAmount?'****':formatMoney(v,{symbol:true});
  const reveal=(go:()=>void)=>{
    if (!hideAmount) return go();
    Alert.alert(tr("打开后将显示预填金额", "Reveal the amount?"),tr("只在这次编辑或记账中显示。", "Only visible while you edit this entry."),[
      {text:tr("取消", "Cancel"),style:'cancel'},{text:tr("继续", "Continue"),onPress:go},
    ]);
  };
  const act=async (task:()=>Promise<void>, after?:()=>void)=>{
    if(saving.current)return;
    saving.current=true; setBusy(true);
    try{await task();refresh();after?.();}
    catch(e){Alert.alert(tr("未完成", "Action failed"),!isEnglish() && e instanceof Error?e.message:tr("请重试", "Try again"));}
    finally{saving.current=false;setBusy(false);}
  };
  const open=(wish:Wish|null)=>{
    setName(wish?.title??''); setPrice(wish?String(wish.expected/100):'');setEditing(wish);
  };
  const add=()=>{
    if(!ledgerId || !name.trim() || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price.trim()) || !yuanToCents(price)){
      Alert.alert(tr("请填写名称和大于零的价格，最多两位小数", "Enter a name and a positive price with up to two decimal places."));return;
    }
    void act(()=>saveWish(ledgerId,name,yuanToCents(price),editing?.id),()=>{setEditing(undefined);setTab('wish');});
  };
  const remove=(w:Wish)=>Alert.alert(tr("移出清单？", "Remove from list?"),tr("只移除「", "Remove “")+w.title+tr("」，不删除相关账单和存钱目标。", "”? Linked entries and goals will remain."),[
    {text:tr("取消", "Cancel")},{text:tr("移出", "Remove"),style:'destructive',onPress:()=>act(()=>forgetWish(w))}]);
  const candidates=entries.data?.search===search ? entries.data.rows : [];
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{height:56,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:14}}>
      <Pressable accessibilityLabel={tr("返回", "Back")} hitSlop={12} onPress={()=>nav.goBack()}><Icon name="chevron-back" color={p.text} size={23}/></Pressable>
      <Text style={{color:p.text,fontWeight:'700',fontSize:18}}>{tr("购物清单", "Wish list")}</Text>
      <Pressable hitSlop={12} onPress={()=>open(null)} accessibilityLabel={tr("添加物品", "Add item")}><Icon name="add" size={26} color={p.primary}/></Pressable>
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:16,gap:14,paddingBottom:60}}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{value:'wish',label:tr("想买", "Wish list")},{value:'bought',label:tr("已买 · 日均成本", "Cost per day")}]}/>
      <Card style={{gap:10}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
          <IconCircle name={tab==='wish'?'gift':'bag-handle-outline'} color={p.primary} size={52}/>
          <View style={{flex:1}}>
            <Text style={{color:p.textSecondary,fontSize:13}}>{rows.length} {tr("件 ·", "items ·")} {tab==='wish'?tr("合计预计花费", "Expected total"):tr("扣除回款后的总花费", "Net cost")}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{fontWeight:'700',fontSize:28,color:p.text}}>{data?fmt(rows.reduce((a,w)=>a+(tab==='wish'?w.expected:w.paid),0)):'—'}</Text>
          </View>
        </View>
        <Text style={{color:p.textSecondary,lineHeight:20,fontSize:13}}>{tab==='wish'?tr("想买先放这里。可设存钱目标，买到后再记账，已有消费直接关联。", "Save for an item, then record the purchase or link an existing expense."):tr("日均成本按购买日至今天的自然日计算。回款、改价会同步更新。", "Daily cost counts every day since purchase and adjusts for refunds and price changes.")}</Text>
        {tab==='wish' && <Button title={tr("添加想买的物品", "Add to wish list")} icon="add" onPress={()=>open(null)}/>}
      </Card>
      {error ? <Button title={tr("重新加载清单", "Reload list")} onPress={reload}/> : data && rows.length===0 &&
        <Text style={{color:p.textSecondary,textAlign:'center',paddingVertical:20}}>{tab==='wish'?tr("先给下一个愿望留个位置", "What are you saving for?"):tr("添加想买的物品，再关联一笔已有支出", "Add an item, then link it to an expense.")}</Text>}
      {rows.map(w=><Card key={w.id} style={{gap:12}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Text numberOfLines={2} style={{fontSize:17,fontWeight:'700',color:p.text,flex:1}}>{w.title}</Text>
          <Text style={{fontSize:18,color:p.text,fontWeight:'600'}}>{fmt(w.tx_id?w.paid:w.expected)}</Text>
        </View>
        {w.tx_id ? <>
          <Text style={{color:p.textSecondary}}>{w.date} {tr("购入 ·", "purchased ·")} {w.days} {tr("天", "days")}</Text>
          <Text style={{color:p.primary,fontSize:19,fontWeight:'700'}}>{w.date!>todayStr()?tr("尚未到购买日", "Purchase is in the future"):fmt(Math.round(w.paid/w.days))+tr(" / 天", " / day")}</Text>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
            {!hideAmount && w.date && w.date<=todayStr() && <Chip active label={tr("用回来 · 打孔","Use days")}
              onPress={()=>nav.navigate('UseBook',{txId:w.tx_id!,ledgerId:w.ledger_id})}/>}
            <Chip label={tr("原始账单", "View entry")} onPress={()=>nav.navigate('TxDetail',{txId:w.tx_id!})}/>
            <Chip label={tr("取消关联", "Unlink")} onPress={()=>act(()=>unlinkPurchase(w),()=>setTab('wish'))}/>
            <Chip label={tr("移出", "Remove")} onPress={()=>remove(w)}/>
          </View>
        </> : <>
          {w.goal_id!=null && <><ProgressBar value={w.saved/w.expected} color={p.primary}/>
            <Text style={{color:p.textSecondary}}>{tr("已存", "Saved")} {fmt(w.saved)} {tr("· 还差", "· Remaining")} {fmt(Math.max(0,w.expected-w.saved))}</Text></>}
          <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
            <Chip active label={tr("买到了，记一笔", "Record purchase")} onPress={()=>reveal(()=>setBuy({wishId:w.id,ledger_id:w.ledger_id,amount:w.expected,note:w.title}))}/>
            <Chip label={tr("关联已有支出", "Link expense")} onPress={()=>{setSearch('');setLimit(20);setLink(w);}}/>
            <Chip label={w.goal_id?tr("去存钱", "Save"):tr("设为存钱目标", "Create goal")} onPress={()=>w.goal_id?nav.navigate('Goals'):
              act(()=>fundWish(w,p.primary),()=>nav.navigate('Goals'))}/>
            {!w.goal_id && <Chip label={tr("编辑", "Edit")} onPress={()=>reveal(()=>open(w))}/>}
            <Chip label={tr("移出", "Remove")} onPress={()=>remove(w)}/>
          </View>
        </>}
      </Card>)}
    </ScrollView>
    <Sheet visible={editing!==undefined} title={editing?tr("编辑物品", "Edit item"):tr("添加物品", "Add item")} onClose={()=>setEditing(undefined)}>
      <View style={{padding:16,gap:12}}>
        <Input value={name} onChangeText={s=>setName(s.slice(0,42))} placeholder={tr("想买什么？", "What would you like to buy?")}/>
        <Input value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={currencyLabel("预计价格（元）", "Expected price (CNY)")}/>
        <Button title={tr("保存到清单", "Save item")} onPress={add} loading={busy}/>
      </View>
    </Sheet>
    <Sheet visible={!!link} title={tr("关联已有支出", "Link expense")} onClose={()=>setLink(null)}>
      <View style={{padding:16,gap:10}}>
        <Input value={search} placeholder={tr("搜索备注或分类", "Search notes or categories")} onChangeText={s=>{setSearch(s);setLimit(20);}}/>
        <Text style={{color:p.textSecondary}}>{tr("将「", "Link “")}{link?.title}{tr("」关联到整笔支出，不会再记一笔。", "” to this expense without adding another entry.")}</Text>
        {entries.error ? <Button title={tr("点此重试", "Tap to retry")} onPress={entries.reload}/> : !candidates.length && !entries.loading &&
          <Text style={{color:p.textSecondary}}>{tr("没有匹配的支出", "No matching expenses")}</Text>}
        {candidates.slice(0,limit).map(tx=><Pressable key={tx.id}
          onPress={()=>link && act(()=>linkPurchase(link,tx.id),()=>{setLink(null);setTab('bought');})}
          style={{flexDirection:'row',alignItems:'center',paddingVertical:11,gap:8}}>
          <View style={{flex:1}}><Text numberOfLines={1} style={{color:p.text}}>{(!hideAmount && sampleText(tx,tx.note)) || displayLabel(tx.category_name ?? '')}</Text>
            <Text style={{color:p.textSecondary,fontSize:12}}>{tx.date} · {displayLabel(tx.category_name ?? '')}</Text></View>
          <Text style={{color:p.primary}}>{fmt(tx.amount)}</Text>
        </Pressable>)}
        {candidates.length>limit && <Button title={tr("继续查看", "Load more")} variant="soft" onPress={()=>setLimit(n=>n+20)}/>}
      </View>
    </Sheet>
    {!!buy && <AddTransactionSheet visible preset={buy} onClose={()=>setBuy(null)} onSaved={()=>setTab('bought')}/>}
  </View>;
}
