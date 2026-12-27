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
    Alert.alert('打开后将显示预填金额','只在这次编辑或记账中显示。',[
      {text:'取消',style:'cancel'},{text:'继续',onPress:go},
    ]);
  };
  const act=async (task:()=>Promise<void>, after?:()=>void)=>{
    if(saving.current)return;
    saving.current=true; setBusy(true);
    try{await task();refresh();after?.();}
    catch(e){Alert.alert('未完成',e instanceof Error?e.message:'请重试');}
    finally{saving.current=false;setBusy(false);}
  };
  const open=(wish:Wish|null)=>{
    setName(wish?.title??''); setPrice(wish?String(wish.expected/100):'');setEditing(wish);
  };
  const add=()=>{
    if(!ledgerId || !name.trim() || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price.trim()) || !yuanToCents(price)){
      Alert.alert('请填写名称和大于零的价格，最多两位小数');return;
    }
    void act(()=>saveWish(ledgerId,name,yuanToCents(price),editing?.id),()=>{setEditing(undefined);setTab('wish');});
  };
  const remove=(w:Wish)=>Alert.alert('移出清单？','只移除「'+w.title+'」，不删除相关账单和存钱目标。',[
    {text:'取消'},{text:'移出',style:'destructive',onPress:()=>act(()=>forgetWish(w))}]);
  const candidates=entries.data?.search===search ? entries.data.rows : [];
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{height:56,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:14}}>
      <Pressable accessibilityLabel="返回" hitSlop={12} onPress={()=>nav.goBack()}><Icon name="chevron-back" color={p.text} size={23}/></Pressable>
      <Text style={{color:p.text,fontWeight:'700',fontSize:18}}>购物清单</Text>
      <Pressable hitSlop={12} onPress={()=>open(null)} accessibilityLabel="添加物品"><Icon name="add" size={26} color={p.primary}/></Pressable>
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:16,gap:14,paddingBottom:60}}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{value:'wish',label:'想买'},{value:'bought',label:'已买 · 日均成本'}]}/>
      <Card style={{gap:10}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
          <IconCircle name={tab==='wish'?'gift':'bag-handle-outline'} color={p.primary} size={52}/>
          <View style={{flex:1}}>
            <Text style={{color:p.textSecondary,fontSize:13}}>{rows.length} 件 · {tab==='wish'?'合计预计花费':'扣除回款后的总花费'}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{fontWeight:'700',fontSize:28,color:p.text}}>{data?fmt(rows.reduce((a,w)=>a+(tab==='wish'?w.expected:w.paid),0)):'—'}</Text>
          </View>
        </View>
        <Text style={{color:p.textSecondary,lineHeight:20,fontSize:13}}>{tab==='wish'?'想买先放这里。可设存钱目标，买到后再记账，已有消费直接关联。':'日均成本按购买日至今天的自然日计算。回款、改价会同步更新。'}</Text>
        {tab==='wish' && <Button title="添加想买的物品" icon="add" onPress={()=>open(null)}/>}
      </Card>
      {error ? <Button title="重新加载清单" onPress={reload}/> : data && rows.length===0 &&
        <Text style={{color:p.textSecondary,textAlign:'center',paddingVertical:20}}>{tab==='wish'?'先给下一个愿望留个位置':'添加想买的物品，再关联一笔已有支出'}</Text>}
      {rows.map(w=><Card key={w.id} style={{gap:12}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Text numberOfLines={2} style={{fontSize:17,fontWeight:'700',color:p.text,flex:1}}>{w.title}</Text>
          <Text style={{fontSize:18,color:p.text,fontWeight:'600'}}>{fmt(w.tx_id?w.paid:w.expected)}</Text>
        </View>
        {w.tx_id ? <>
          <Text style={{color:p.textSecondary}}>{w.date} 购入 · {w.days} 天</Text>
          <Text style={{color:p.primary,fontSize:19,fontWeight:'700'}}>{w.date!>todayStr()?'尚未到购买日':fmt(Math.round(w.paid/w.days))+' / 天'}</Text>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
            <Chip label="原始账单" onPress={()=>nav.navigate('TxDetail',{txId:w.tx_id!})}/>
            <Chip label="取消关联" onPress={()=>act(()=>unlinkPurchase(w),()=>setTab('wish'))}/>
            <Chip label="移出" onPress={()=>remove(w)}/>
          </View>
        </> : <>
          {w.goal_id!=null && <><ProgressBar value={w.saved/w.expected} color={p.primary}/>
            <Text style={{color:p.textSecondary}}>已存 {fmt(w.saved)} · 还差 {fmt(Math.max(0,w.expected-w.saved))}</Text></>}
          <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
            <Chip active label="买到了，记一笔" onPress={()=>reveal(()=>setBuy({wishId:w.id,ledger_id:w.ledger_id,amount:w.expected,note:w.title}))}/>
            <Chip label="关联已有支出" onPress={()=>{setSearch('');setLimit(20);setLink(w);}}/>
            <Chip label={w.goal_id?'去存钱':'设为存钱目标'} onPress={()=>w.goal_id?nav.navigate('Goals'):
              act(()=>fundWish(w,p.primary),()=>nav.navigate('Goals'))}/>
            {!w.goal_id && <Chip label="编辑" onPress={()=>reveal(()=>open(w))}/>}
            <Chip label="移出" onPress={()=>remove(w)}/>
          </View>
        </>}
      </Card>)}
    </ScrollView>
    <Sheet visible={editing!==undefined} title={editing?'编辑物品':'添加物品'} onClose={()=>setEditing(undefined)}>
      <View style={{padding:16,gap:12}}>
        <Input value={name} onChangeText={s=>setName(s.slice(0,42))} placeholder="想买什么？例如降噪耳机"/>
        <Input value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="预计价格（元）"/>
        <Button title="保存到清单" onPress={add} loading={busy}/>
      </View>
    </Sheet>
    <Sheet visible={!!link} title="关联已有支出" onClose={()=>setLink(null)}>
      <View style={{padding:16,gap:10}}>
        <Input value={search} placeholder="搜索备注或分类" onChangeText={s=>{setSearch(s);setLimit(20);}}/>
        <Text style={{color:p.textSecondary}}>将「{link?.title}」关联到整笔支出，不会再记一笔。</Text>
        {entries.error ? <Button title="点此重试" onPress={entries.reload}/> : !candidates.length && !entries.loading &&
          <Text style={{color:p.textSecondary}}>没有匹配的支出</Text>}
        {candidates.slice(0,limit).map(tx=><Pressable key={tx.id}
          onPress={()=>link && act(()=>linkPurchase(link,tx.id),()=>{setLink(null);setTab('bought');})}
          style={{flexDirection:'row',alignItems:'center',paddingVertical:11,gap:8}}>
          <View style={{flex:1}}><Text numberOfLines={1} style={{color:p.text}}>{hideAmount?tx.category_name:tx.note||tx.category_name}</Text>
            <Text style={{color:p.textSecondary,fontSize:12}}>{tx.date} · {tx.category_name}</Text></View>
          <Text style={{color:p.primary}}>{fmt(tx.amount)}</Text>
        </Pressable>)}
        {candidates.length>limit && <Button title="继续查看" variant="soft" onPress={()=>setLimit(n=>n+20)}/>}
      </View>
    </Sheet>
    {!!buy && <AddTransactionSheet visible preset={buy} onClose={()=>setBuy(null)} onSaved={()=>setTab('bought')}/>}
  </View>;
}
