import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useApp } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { spacing, typography } from '../theme/tokens';
import { Button, Card, Chip, EmptyState, Icon, Input, Money, SectionHeader, Segmented, Sheet } from '../components/ui';
import { listAccounts, type AccountWithPending } from '../repo/accounts';
import { archiveHolding, decimalInput, listHoldings, numberUnits, quoteValue, removeHolding,
  saveHolding, type Holding } from '../repo/portfolio';
import { formatMoney } from '../utils/format';

function message(e: unknown) {
  const text = e instanceof Error ? e.message : '';
  if (/UNIQUE/i.test(text)) return '该账户已有同名持仓。可直接更新它的市值。';
  return /^[\u4e00-\u9fff]/.test(text) ? text : '暂时无法保存，请稍后重试。';
}

function PositionSheet({ old, accounts, onClose }: {
  old?: Holding;
  accounts: AccountWithPending[];
  onClose: () => void;
}) {
  const { refresh, hideAmount, palette: p } = useApp();
  const [kind, setKind] = useState<Holding['kind']>(old?.kind ?? 'fund');
  const [name,setName] = useState(old?.name ?? '');
  const [account,setAccount] = useState<number | null>(old?.account_id ?? accounts[0]?.id ?? null);
  const [units,setUnits] = useState(old ? decimalInput(old.units,4) : '');
  const [cost,setCost] = useState(old ? decimalInput(old.cost) : '');
  const [market,setMarket] = useState(old ? decimalInput(old.market) : '');
  const [price,setPrice] = useState('');
  const [mode,setMode] = useState<'market' | 'price'>('market');
  const [included,setIncluded] = useState(true);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const finish = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      refresh();
      onClose();
    } catch (e) {
      setError(message(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const valuation = () => mode === 'market' ? numberUnits(market) : quoteValue(numberUnits(units,4), price);
  let current: number | null = null;
  try { current = valuation(); } catch { /* 完成输入再显示试算。 */ }
  const delta = current == null ? null : old ? current - old.market : account != null && included ? 0 : current;
  const unit = kind === 'stock' ? '股' : '份';
  const hint = { ...typography.caption, color: p.textSecondary };
  const selected = accounts.find(a => a.id === account);
  return <Sheet visible onClose={() => { if (!lock.current) onClose(); }} title={old ? '更新持仓' : '登记持仓'}>
    <View style={{paddingHorizontal: spacing.lg, gap: spacing.md}}>
      {old ? <Text style={hint}>{old.account_name} · 更新市值后仅记录与上次的差额</Text> :
        <View style={{gap:8}}>
          <Text style={hint}>所属投资账户</Text>
          <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
            {accounts.map(a => <Chip key={a.id} label={a.name} active={account===a.id} onPress={() => setAccount(a.id)}/>)}
            <Chip label="新建独立投资账户" icon="add" active={account==null} onPress={() => setAccount(null)}/>
          </View>
          {selected && <>
            <Text style={hint}>账户余额 {hideAmount ? '****' : formatMoney(selected.balance,{symbol:true})} 是否已含这笔市值？</Text>
            <Segmented value={included ? 'yes' : 'no'} options={[{value:'yes',label:'已含，不重复加'},{value:'no',label:'未含，计入余额'}]}
              onChange={v => setIncluded(v === 'yes')}/>
          </>}
        </View>}
      <Segmented value={kind} onChange={setKind}
        options={[{value:'fund',label:'基金'},{value:'stock',label:'股票'}]}/>
      <Input value={name} onChangeText={setName} placeholder="名称或代码"/>
      <View style={{flexDirection:'row',gap:12}}>
        <View style={{flex:1,gap:6}}>
          <Text style={hint}>数量（{unit}）</Text>
          <Input placeholder="如 100" keyboardType="decimal-pad" value={units} onChangeText={setUnits}/>
        </View>
        <View style={{flex:1,gap:6}}>
          <Text style={hint}>持仓总成本（元）</Text>
          <Input placeholder="如 1200" keyboardType="decimal-pad" value={cost} onChangeText={setCost}/>
        </View>
      </View>
      <Segmented value={mode} onChange={setMode}
        options={[{value:'market',label:'当前总市值'},{value:'price',label:kind==='stock' ? '每股价格' : '单位净值'}]}/>
      {mode === 'market'
        ? <Input placeholder="总市值（元）" keyboardType="decimal-pad" value={market} onChangeText={setMarket}/>
        : <Input placeholder="单价（元，最多四位小数）" keyboardType="decimal-pad" value={price} onChangeText={setPrice}/>}
      <View style={{padding:12,gap:6,backgroundColor:p.cardAlt,borderRadius:14}}>
        {current != null && delta != null && !hideAmount && <Text style={{...typography.bodyStrong,color:p.text}}>
          市值 {formatMoney(current,{symbol:true})}　余额变动 {formatMoney(delta,{sign:true})}
        </Text>}
        <Text style={hint}>手动估值，不计日常收支。若已从其他账户转入资金，请选择已有投资账户和「已含」。</Text>
      </View>
      {!!error && <Text accessibilityLiveRegion="polite" style={{color:p.danger}}>{error}</Text>}
      <Button disabled={!!old?.archived} title={old ? '保存更新' : '登记持仓'} loading={busy} onPress={() => finish(() => saveHolding({
        name,kind,units:numberUnits(units,4),cost:numberUnits(cost),market:valuation(),
      },account,included,old))}/>
      {!!old && <>
        <Button title={old.archived ? '恢复跟踪' : '归档并保留账户余额'} disabled={busy} variant="soft"
          onPress={() => finish(() => archiveHolding(old))}/>
        <Button title="删除误填持仓" disabled={busy} variant="ghost" danger
          onPress={() => Alert.alert('删除这笔持仓？','将同时撤去这笔持仓的全部估值变动，账户和转账会保留。已售出请改用归档。',[
            {text:'取消',style:'cancel'},
            {text:'删除',style:'destructive',onPress:() => finish(() => removeHolding(old))},
          ])}/>
      </>}
    </View>
  </Sheet>;
}

export default function PortfolioScreen() {
  const nav = useNavigation();
  const { hideAmount, palette:p, refresh } = useApp();
  const holdings = useQuery(listHoldings);
  const accounts = useQuery(() => listAccounts(true));
  const [edit,setEdit] = useState<Holding | 'new' | null>(null);
  const [archived,setArchived] = useState(false);
  const rows = (holdings.data ?? []).filter(h => Boolean(h.archived) === archived);
  const market = rows.reduce((sum,h) => sum+h.market,0);
  const cost = rows.reduce((sum,h) => sum+h.cost,0);
  const hint = {...typography.caption,color:p.textSecondary};
  const open = (item: Holding | 'new') => {
    if (item !== 'new' && hideAmount) return Alert.alert('请先在首页显示金额，再编辑持仓。');
    setEdit(item);
  };
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:spacing.lg}}>
      <Pressable accessibilityLabel="返回" hitSlop={10} onPress={() => nav.goBack()} style={{flexDirection:'row',alignItems:'center',gap:4}}>
        <Icon name="chevron-back" size={24} color={p.text}/>
        <Text style={{...typography.title,color:p.text}}>股票与基金</Text>
      </Pressable>
      <Chip label="持仓" active icon="add" onPress={() => open('new')}/>
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:spacing.lg,paddingBottom:60,gap:spacing.md}}>
      <Segmented value={archived ? 'past':'active'} onChange={v => setArchived(v==='past')}
        options={[{value:'active',label:'持有中'},{value:'past',label:'已归档'}]}/>
      {holdings.error || accounts.error ? <Button title="读取失败，点此重试" onPress={refresh}/> :
        !holdings.data || !accounts.data ? <Text style={hint}>正在读取持仓…</Text> : <>
          {!archived && <Card style={{gap:8}}>
            <Text style={hint}>持仓市值 · 手动更新</Text>
            <Money type="plain" cents={market} symbol size={32}/>
            <View style={{flexDirection:'row',gap:20}}>
              <View><Text style={hint}>总成本</Text><Money cents={cost}/></View>
              <View><Text style={hint}>持有盈亏</Text><Money cents={market-cost} style={{color:market>=cost?p.income:p.expense}}/></View>
            </View>
            <Text style={hint}>账户跨账本共用，是否计入净资产跟随投资账户设置。这里不提供实时行情。</Text>
          </Card>}
          <SectionHeader title={archived ? '历史持仓' : '持仓明细'} />
          {!rows.length ? <EmptyState icon="trending-up-outline"
            title={archived ? '还没有归档记录' : '登记第一笔持仓'}
            action={archived ? undefined : '添加股票或基金'} onAction={() => open('new')}/> :
            rows.map(h => <Card key={h.id} onPress={() => open(h)} style={{gap:8}}>
              <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
                <View style={{flex:1}}>
                  <Text numberOfLines={1} style={{...typography.bodyStrong,color:p.text}}>{h.name}</Text>
                  <Text style={hint}>{h.kind==='stock' ? '股票' : '基金'} · {hideAmount ? '****' : decimalInput(h.units,4)} {h.kind==='stock' ? '股':'份'}</Text>
                </View>
                <View style={{alignItems:'flex-end'}}>
                  <Money cents={h.market} symbol size={18}/>
                  <Text style={{...hint,color:h.market>=h.cost ? p.income : p.expense}}>盈亏 {hideAmount?'****':formatMoney(h.market-h.cost,{sign:true})}</Text>
                </View>
                <Icon name="chevron-forward" size={15} color={p.textTertiary}/>
              </View>
              <Text numberOfLines={1} style={hint}>{h.as_of} · {h.account_name}{h.include_networth ? '' : ' · 不计净资产'}</Text>
            </Card>)}
        </>}
    </ScrollView>
    {edit!=null && <PositionSheet old={edit==='new' ? undefined : edit}
      accounts={(accounts.data??[]).filter(a=>a.type==='investment' && !a.is_hidden)} onClose={() => setEdit(null)}/>}
  </View>;
}
