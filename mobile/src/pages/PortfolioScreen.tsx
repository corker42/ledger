import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel, isEnglish } from '../i18n';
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
  if (/UNIQUE/i.test(text)) return tr("该账户已有同名持仓。可直接更新它的市值。", "A holding with this name already exists. Update its value instead.");
  return !isEnglish() && /^[\u4e00-\u9fff]/.test(text) ? text : tr("暂时无法保存，请稍后重试。", "Could not save. Try again later.");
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
  const unit = kind === 'stock' ? tr("股", "shares") : tr("份", "units");
  const hint = { ...typography.caption, color: p.textSecondary };
  const selected = accounts.find(a => a.id === account);
  return <Sheet visible onClose={() => { if (!lock.current) onClose(); }} title={old ? tr("更新持仓", "Update holding") : tr("登记持仓", "Add holding")}>
    <View style={{paddingHorizontal: spacing.lg, gap: spacing.md}}>
      {old ? <Text style={hint}>{displayLabel(old.account_name ?? '')} {tr("· 更新市值后仅记录与上次的差额", "· Only the change in value will be recorded")}</Text> :
        <View style={{gap:8}}>
          <Text style={hint}>{tr("所属投资账户", "Investment account")}</Text>
          <View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
            {accounts.map(a => <Chip key={a.id} label={displayLabel(a.name)} active={account===a.id} onPress={() => setAccount(a.id)}/>)}
            <Chip label={tr("新建独立投资账户", "New investment account")} icon="add" active={account==null} onPress={() => setAccount(null)}/>
          </View>
          {selected && <>
            <Text style={hint}>{tr("账户余额", "Balance")} {hideAmount ? '****' : formatMoney(selected.balance,{symbol:true})} {tr("是否已含这笔市值？", "· Already includes this holding?")}</Text>
            <Segmented value={included ? 'yes' : 'no'} options={[{value:'yes',label:tr("已含，不重复加", "Already included")},{value:'no',label:tr("未含，计入余额", "Add to balance")}]}
              onChange={v => setIncluded(v === 'yes')}/>
          </>}
        </View>}
      <Segmented value={kind} onChange={setKind}
        options={[{value:'fund',label:tr("基金", "Fund")},{value:'stock',label:tr("股票", "Stock")}]}/>
      <Input value={name} onChangeText={setName} placeholder={tr("名称或代码", "Name or ticker")}/>
      <View style={{flexDirection:'row',gap:12}}>
        <View style={{flex:1,gap:6}}>
          <Text style={hint}>{tr('数量（'+unit+'）','Quantity ('+unit+')')}</Text>
          <Input placeholder={tr("输入份额", "Enter units")} keyboardType="decimal-pad" value={units} onChangeText={setUnits}/>
        </View>
        <View style={{flex:1,gap:6}}>
          <Text style={hint}>{currencyLabel("持仓总成本（元）", "Total cost (CNY)")}</Text>
          <Input placeholder={tr("输入成本", "Enter cost")} keyboardType="decimal-pad" value={cost} onChangeText={setCost}/>
        </View>
      </View>
      <Segmented value={mode} onChange={setMode}
        options={[{value:'market',label:tr("当前总市值", "Market value")},{value:'price',label:kind==='stock' ? tr("每股价格", "Share price") : tr("单位净值", "NAV per unit")}]}/>
      {mode === 'market'
        ? <Input placeholder={currencyLabel("总市值（元）", "Market value (CNY)")} keyboardType="decimal-pad" value={market} onChangeText={setMarket}/>
        : <Input placeholder={currencyLabel("单价（元，最多四位小数）", "Unit price (CNY, up to 4 decimals)")} keyboardType="decimal-pad" value={price} onChangeText={setPrice}/>}
      <View style={{padding:12,gap:6,backgroundColor:p.cardAlt,borderRadius:14}}>
        {current != null && delta != null && !hideAmount && <Text style={{...typography.bodyStrong,color:p.text}}>
          {tr("市值", "Value")} {formatMoney(current,{symbol:true})}　{tr("余额变动", "Balance change")} {formatMoney(delta,{sign:true})}
        </Text>}
        <Text style={hint}>{tr("手动估值，不计日常收支。若已从其他账户转入资金，请选择已有投资账户和「已含」。", "Manual valuations are excluded from income and expenses. For funds already transferred, choose the existing account and “Already included”.")}</Text>
      </View>
      {!!error && <Text accessibilityLiveRegion="polite" style={{color:p.danger}}>{error}</Text>}
      <Button disabled={!!old?.archived} title={old ? tr("保存更新", "Save changes") : tr("登记持仓", "Add holding")} loading={busy} onPress={() => finish(() => saveHolding({
        name,kind,units:numberUnits(units,4),cost:numberUnits(cost),market:valuation(),
      },account,included,old))}/>
      {!!old && <>
        <Button title={old.archived ? tr("恢复跟踪", "Resume tracking") : tr("归档并保留账户余额", "Archive and keep balance")} disabled={busy} variant="soft"
          onPress={() => finish(() => archiveHolding(old))}/>
        <Button title={tr("删除误填持仓", "Delete mistaken entry")} disabled={busy} variant="ghost" danger
          onPress={() => Alert.alert(tr("删除这笔持仓？", "Delete this holding?"),tr("将同时撤去这笔持仓的全部估值变动，账户和转账会保留。已售出请改用归档。", "This removes valuation changes but keeps the account and transfers. Archive sold holdings instead."),[
            {text:tr("取消", "Cancel"),style:'cancel'},
            {text:tr("删除", "Delete"),style:'destructive',onPress:() => finish(() => removeHolding(old))},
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
    if (item !== 'new' && hideAmount) return Alert.alert(tr("请先在首页显示金额，再编辑持仓。", "Show amounts on Home before editing holdings."));
    setEdit(item);
  };
  return <View style={{flex:1,backgroundColor:p.bg}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:spacing.lg}}>
      <Pressable accessibilityLabel={tr("返回", "Back")} hitSlop={10} onPress={() => nav.goBack()} style={{flexDirection:'row',alignItems:'center',gap:4}}>
        <Icon name="chevron-back" size={24} color={p.text}/>
        <Text style={{...typography.title,color:p.text}}>{tr("股票与基金", "Stocks & funds")}</Text>
      </Pressable>
      <Chip label={tr("持仓", "Holding")} active icon="add" onPress={() => open('new')}/>
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:spacing.lg,paddingBottom:60,gap:spacing.md}}>
      <Segmented value={archived ? 'past':'active'} onChange={v => setArchived(v==='past')}
        options={[{value:'active',label:tr("持有中", "Active")},{value:'past',label:tr("已归档", "Archived")}]}/>
      {holdings.error || accounts.error ? <Button title={tr("读取失败，点此重试", "Could not load. Tap to retry.")} onPress={refresh}/> :
        !holdings.data || !accounts.data ? <Text style={hint}>{tr("正在读取持仓…", "Loading holdings…")}</Text> : <>
          {!archived && <Card style={{gap:8}}>
            <Text style={hint}>{tr("持仓市值 · 手动更新", "Market value · Updated manually")}</Text>
            <Money type="plain" cents={market} symbol size={32}/>
            <View style={{flexDirection:'row',gap:20}}>
              <View><Text style={hint}>{tr("总成本", "Total cost")}</Text><Money cents={cost}/></View>
              <View><Text style={hint}>{tr("持有盈亏", "Gain/loss")}</Text><Money cents={market-cost} style={{color:market>=cost?p.income:p.expense}}/></View>
            </View>
            <Text style={hint}>{tr("账户跨账本共用，是否计入净资产跟随投资账户设置。这里不提供实时行情。", "Accounts are shared across ledgers. Net worth follows account settings. Prices are entered manually.")}</Text>
          </Card>}
          <SectionHeader title={archived ? tr("历史持仓", "Past holdings") : tr("持仓明细", "Holdings")} />
          {!rows.length ? <EmptyState icon="trending-up-outline"
            title={archived ? tr("还没有归档记录", "Nothing archived yet") : tr("登记第一笔持仓", "Add your first holding")}
            action={archived ? undefined : tr("添加股票或基金", "Add stock or fund")} onAction={() => open('new')}/> :
            rows.map(h => <Card key={h.id} onPress={() => open(h)} style={{gap:8}}>
              <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
                <View style={{flex:1}}>
                  <Text numberOfLines={1} style={{...typography.bodyStrong,color:p.text}}>{h.name}</Text>
                  <Text style={hint}>{h.kind==='stock' ? tr("股票", "Stock") : tr("基金", "Fund")} · {hideAmount ? '****' : decimalInput(h.units,4)} {h.kind==='stock' ? tr("股", "shares"):tr("份", "units")}</Text>
                </View>
                <View style={{alignItems:'flex-end'}}>
                  <Money cents={h.market} symbol size={18}/>
                  <Text style={{...hint,color:h.market>=h.cost ? p.income : p.expense}}>{tr("盈亏", "Gain/loss")} {hideAmount?'****':formatMoney(h.market-h.cost,{sign:true})}</Text>
                </View>
                <Icon name="chevron-forward" size={15} color={p.textTertiary}/>
              </View>
              <Text numberOfLines={1} style={hint}>{h.as_of} · {displayLabel(h.account_name ?? '')}{h.include_networth ? '' : tr(" · 不计净资产", " · Excluded")}</Text>
            </Card>)}
        </>}
    </ScrollView>
    {edit!=null && <PositionSheet old={edit==='new' ? undefined : edit}
      accounts={(accounts.data??[]).filter(a=>a.type==='investment' && !a.is_hidden)} onClose={() => setEdit(null)}/>}
  </View>;
}
