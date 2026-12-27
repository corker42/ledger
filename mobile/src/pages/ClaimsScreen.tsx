import React, { useState, useMemo } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button, Card, Chip, EmptyState, Icon, Input, Loading, Money, ProgressBar, Segmented, Sheet } from '../components/ui';
import { useQuery } from '../hooks/useQuery';
import type { RootStackParamList } from '../navigation/types';
import { CLAIM_LABELS, claimStatus, listClaims, type ClaimKind, type ClaimRow } from '../repo/claims';
import { listTransactions } from '../repo/transactions';
import { useApp } from '../store/AppContext';
import { spacing, typography } from '../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Filter = 'all' | 'open' | 'closed';
type Kind = 'all' | ClaimKind;

function ExpensePicker({ ledgerId, onOpen, onClose }: {
  ledgerId:number; onOpen:(id:number)=>void; onClose:()=>void;
}) {
  const {palette:p} = useApp();
  const [keyword,setKeyword] = useState('');
  const [page,setPage] = useState(0);
  const size = 12;
  const query = useQuery(async () => ({
    keyword,page,items:await listTransactions({
      ledgerId,keyword:keyword.trim(),type:'expense',status:'done',minAmount:1,offset:size*page,limit:size+1,
    }),
  }),[ledgerId,keyword,page]);
  const items = query.data?.keyword===keyword && query.data.page===page ? query.data.items : undefined;
  return <Sheet visible title="选择原支出" onClose={onClose}>
    <View style={{padding:spacing.lg,gap:spacing.sm}}>
      <Input placeholder="搜索分类、备注或地点" value={keyword} onChangeText={value=>{setPage(0);setKeyword(value);}}/>
      <Text style={{...typography.caption,color:p.textSecondary}}>打开支出详情，选择退款、报销或 AA 分摊。</Text>
      {query.error ? <Button title="读取失败，点击重试" onPress={query.reload} variant="soft"/> :
        !items ? <Loading/> : !items.length ? <Text style={{...typography.body,color:p.text}}>没有符合条件的已入账支出</Text> :
        items.slice(0,size).map(tx => (
          <Pressable key={tx.id} onPress={()=>onOpen(tx.id)} accessibilityRole="button"
            style={{minHeight:52,flexDirection:'row',alignItems:'center',gap:10}}>
            <View style={{flex:1,gap:3}}>
              <Text numberOfLines={1} style={{...typography.bodyStrong,color:p.text}}>{tx.note || tx.category_name || '未分类'}</Text>
              <Text numberOfLines={1} style={{...typography.caption,color:p.textSecondary}}>
                {[tx.date,tx.time,tx.category_name,tx.account_name].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Money cents={tx.amount} symbol/>
            <Icon name="chevron-forward" color={p.textTertiary} size={15}/>
          </Pressable>
        ))}
      {(page>0 || (items && items.length>size)) && <View style={{flexDirection:'row',gap:10}}>
        <Button title="上一页" variant="soft" style={{flex:1}} disabled={!page} onPress={()=>setPage(page-1)}/>
        <Button title="下一页" variant="soft" style={{flex:1}} disabled={!items || items.length<=size} onPress={()=>setPage(page+1)}/>
      </View>}
    </View>
  </Sheet>;
}

function Row({ item, open }: {item:ClaimRow;open:(id:number)=>void}) {
  const {palette:p,hideAmount} = useApp();
  const status = claimStatus(item);
  const due = (item.target ?? item.received) - item.received;
  return <Card onPress={()=>open(item.id)} style={{gap:9,marginTop:spacing.md}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      <Text style={{...typography.bodyStrong,color:p.text,flex:1}} numberOfLines={1}>
        {item.note.trim() || item.category || '未分类'}
      </Text>
      <Text style={{...typography.caption,color:due?p.primary:p.textSecondary}}>{status}</Text>
      <Icon name="chevron-forward" color={p.textSecondary} size={14}/>
    </View>
    <Text numberOfLines={1} style={{...typography.caption,color:p.textSecondary}}>
      {[item.date,item.kind && CLAIM_LABELS[item.kind],item.memo].filter(Boolean).join(' · ')}
    </Text>
    {!!item.target && !hideAmount && <ProgressBar value={item.received/item.target} color={p.primary} height={5}/>}
    <View style={{flexDirection:'row',gap:10}}>
      {[
        ['已到账',item.received],['还待收',item.target===null?null:due],['个人自付',item.amount-item.received],
      ].map(([name,value])=> <View key={name} style={{flex:1,gap:4}}>
        <Text style={{...typography.micro,color:p.textSecondary}}>{name}</Text>
        {typeof value==='number' ? <Money cents={value} type="plain" symbol/> : <Text style={{color:p.textTertiary}}>—</Text>}
      </View>)}
    </View>
  </Card>;
}

export default function ClaimsScreen() {
  const {palette:p,ledgerId,ledgers} = useApp();
  const nav = useNavigation<Nav>();
  const [filter,setFilter] = useState<Filter>('all');
  const [kind,setKind] = useState<Kind>('all');
  const [picker,setPicker] = useState(false);
  const query = useQuery(async () => ({ledgerId, rows:ledgerId ? await listClaims(ledgerId) : []}),[ledgerId]);
  const loaded = query.data?.ledgerId === ledgerId ? query.data.rows : undefined;
  const overview = useMemo(() => {
    let due = 0, received = 0, open = 0;
    const rows = (loaded ?? []).filter(item=>{
      if (kind!=='all' && item.kind!==kind) return false;
      const pending = (item.target ?? item.received) - item.received;
      if (pending>0) open++;
      due += pending;
      received += item.received;
      return filter==='all' || (filter==='open' ? pending>0 : pending===0 && item.target!==null);
    });
    return {due,received,open,rows};
  },[loaded,kind,filter]);
  const open = (id:number) => {
    setPicker(false);
    nav.navigate('TxDetail',{txId:id});
  };
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:spacing.lg,paddingVertical:6}}>
      <Pressable onPress={()=>nav.goBack()} accessibilityRole="button" accessibilityLabel="返回"
        style={{width:60,minHeight:44,justifyContent:'center'}}>
        <Icon name="chevron-back" size={24} color={p.text}/>
      </Pressable>
      <Text style={{...typography.heading,color:p.text}}>回款中心</Text>
      <Pressable onPress={()=>setPicker(true)} accessibilityRole="button" accessibilityLabel="登记新回款"
        style={{width:60,minHeight:44,justifyContent:'center',alignItems:'flex-end'}}>
        <Text style={{...typography.bodyStrong,color:p.primary}}>＋登记</Text>
      </Pressable>
    </View>
    {query.error ? <Button title="读取失败，点击重试" variant="soft" onPress={query.reload}/> :
      !loaded ? <Loading/> : <FlatList data={overview.rows} keyExtractor={item=>String(item.id)}
        contentContainerStyle={{padding:spacing.lg,paddingBottom:36}}
        renderItem={({item})=><Row item={item} open={open}/>}
        ListHeaderComponent={<View style={{gap:spacing.md}}>
          <Card style={{gap:9}}>
            <Text style={{...typography.caption,color:p.textSecondary}}>
              {ledgers.find(l=>l.id===ledgerId)?.name} · {kind==='all'?'全部类型':CLAIM_LABELS[kind]} · {overview.open} 笔待收
            </Text>
            <Money cents={overview.due} symbol type="plain" size={32}/>
            <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
              <Text style={{...typography.caption,color:p.textSecondary}}>累计收回</Text>
              <Money cents={overview.received} symbol type="income"/>
            </View>
          </Card>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
            {(['all','refund','reimburse','aa'] as const).map(k=>
              <Chip key={k} active={kind===k} label={k==='all'?'全部类型':CLAIM_LABELS[k]} onPress={()=>setKind(k)}/>)}
          </ScrollView>
          <Segmented<Filter> value={filter} onChange={setFilter}
            options={[{value:'all',label:'全部记录'},{value:'open',label:'待处理'},{value:'closed',label:'已收齐'}]}/>
          {kind==='all' && filter==='all' && loaded.some(c=>c.kind===null) && (
            <Text style={{...typography.caption,lineHeight:19,color:p.textSecondary}}>
              历史关联仅统计已到账金额。点开原支出可补充类型和应收金额。
            </Text>
          )}
        </View>}
        ListEmptyComponent={<EmptyState icon="receipt-outline" title={filter==='open'?'没有待处理的回款':'暂无匹配记录'}
          desc="从一笔已入账支出开始，登记退款、报销或朋友分摊。"
          action="选择原支出" onAction={()=>setPicker(true)}/>}
      />}
    {picker && ledgerId!==null && <ExpensePicker key={ledgerId} ledgerId={ledgerId} onOpen={open} onClose={()=>setPicker(false)}/>}
  </View>;
}
