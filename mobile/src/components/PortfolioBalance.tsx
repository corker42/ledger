import {currencyLabel} from '../i18n';
import { t as tr, label as displayLabel } from '../i18n';
import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useApp } from '../store/AppContext';
import { useQuery } from '../hooks/useQuery';
import { accountEvents, reconcileAccount, undoReconciliation, type AccountWithPending } from '../repo/accounts';
import { assetHistory, decimalInput, numberUnits } from '../repo/portfolio';
import { currentMonthStr, formatMoney, shiftMonth } from '../utils/format';
import { spacing, typography } from '../theme/tokens';
import { Button, Card, Chip, Input, Money, SectionHeader, Sheet } from './ui';
import { AreaChart } from './charts';

export function BalanceTrend({accountId = null}: {accountId?:number | null}) {
  const { palette:p, month, hideAmount } = useApp();
  const [selectedMonth,setSelectedMonth] = useState(month);
  const [date,setDate] = useState<string>();
  const [width,setWidth] = useState(0);
  const history = useQuery(async () => ({
    selectedMonth, points: await assetHistory(selectedMonth,accountId),
  }),[selectedMonth,accountId], !hideAmount);
  const data = history.data?.selectedMonth === selectedMonth ? history.data.points : [];
  const low = Math.min(...data.map(d=>d.balance));
  const high = Math.max(...data.map(d=>d.balance));
  const pad = Math.max(1, Math.ceil((high-low)/10));
  const points = data.map(d => ({key:d.date,label:d.date.slice(5),value:d.balance-low+pad}));
  const selected = data.find(d => d.date===date) ?? data[data.length-1];
  const navigate = (v: string) => { setDate(undefined); setSelectedMonth(v); };
  const label = {...typography.caption,color:p.textSecondary};
  return <Card style={{gap:10}}>
    <SectionHeader title={accountId == null ? tr("净资产变化", "Net worth trend") : tr("每日余额", "Daily balance")}
      action={tr("本月", "This month")} onAction={() => navigate(currentMonthStr())}/>
    <View style={{flexDirection:'row',gap:8,alignItems:'center',justifyContent:'space-between'}}>
      <Chip label={tr("上月", "Previous")} icon="chevron-back" onPress={()=>navigate(shiftMonth(selectedMonth,-1))}/>
      <Text style={{...typography.bodyStrong,color:p.text}}>{selectedMonth}</Text>
      <Chip label={tr("下月", "Next")} icon="chevron-forward" onPress={()=>navigate(shiftMonth(selectedMonth,1))}/>
    </View>
    {hideAmount ? <Text style={label}>{tr("金额已隐藏", "Amounts hidden")}</Text> : history.error ?
      <Button title={tr("读取失败，点此重试", "Could not load. Tap to retry.")} onPress={history.reload}/> : !selected ?
      <Text style={label}>{tr("正在整理余额…", "Calculating balances…")}</Text> : <>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
          <Text style={label}>{selected.date} {tr("日末", "Closing")}</Text>
          <Money type="plain" symbol cents={selected.balance}/>
        </View>
        <View onLayout={event=>setWidth(event.nativeEvent.layout.width)}>
          {width>0 && high!==low ? <AreaChart width={width} height={120} color={p.primary} points={points}
            selectedKey={selected.date} onSelect={setDate}/> :
            <Text style={label}>{data.length===1?tr("仅有一天数据", "One day of data"):tr("本月余额暂无变化", "No balance changes this month")}</Text>}
        </View>
        <Text style={{...typography.micro,color:p.textTertiary}}>{tr("按当前账户初始余额和各日已入账变动回算，含手动核对与持仓估值。", "Based on the starting balance and confirmed changes, including reconciliations and valuations.")}</Text>
      </>}
  </Card>;
}

export function ReconcileSheet({account, close}: {account:AccountWithPending; close: () => void}) {
  const {palette:p, refresh} = useApp();
  const [input,setInput] = useState(decimalInput(Math.abs(account.balance)));
  const [negative,setNegative] = useState(account.balance<0);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  let target: number | null = null;
  try { target = (negative ? -1 : 1) * numberUnits(input); } catch { /* 输入完成后再显示差额。 */ }
  const submit = async () => {
    if (target == null) return setError(tr("请输入金额，最多保留两位小数。", "Enter an amount with up to two decimal places."));
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await reconcileAccount(account.id,target);
      refresh();
      close();
    } catch (err) {
      setError(err instanceof Error && /^[\u4e00-\u9fff]/.test(err.message) ? err.message : tr("无法核对，请稍后重试。", "Could not reconcile. Try again later."));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };
  return <Sheet visible onClose={()=>{if(!lock.current) close();}} title={tr("核对余额", "Reconcile")}>
    <View style={{paddingHorizontal:spacing.lg,gap:spacing.md,paddingBottom:10}}>
      <Text style={{...typography.bodyStrong,color:p.text}}>{displayLabel(account.name)}　{tr("账面", "Recorded")} {formatMoney(account.balance,{symbol:true})}</Text>
      <View style={{flexDirection:'row',gap:8}}>
        <Chip label={tr("正余额", "Positive")} active={!negative} onPress={()=>setNegative(false)}/>
        <Chip label={tr("负余额 · 欠款", "Negative · Debt")} active={negative} onPress={()=>setNegative(true)}/>
      </View>
      <Input placeholder={currencyLabel("实际余额（元）", "Actual balance (CNY)")} keyboardType="decimal-pad" autoFocus value={input} onChangeText={v=>{setInput(v);setError('');}}/>
      {target!=null && <Text style={{...typography.bodyStrong,color:p.primary}}>{tr("差额", "Difference")} {formatMoney(target-account.balance,{sign:true,symbol:true})}</Text>}
      <Text style={{...typography.caption,color:p.textSecondary}}>{tr("仅调整该账户，所有账本的日常收支和预算不变。可在账户详情撤销最近一次核对。", "Only this account changes. Income, expenses and budgets stay the same. You can undo the latest adjustment.")}</Text>
      {!!error && <Text style={{color:p.danger}}>{error}</Text>}
      <Button title={target===account.balance?tr("余额一致", "Balances match"):tr("确认调整", "Adjust balance")} disabled={target===account.balance}
        loading={busy} onPress={submit}/>
    </View>
  </Sheet>;
}

export function EventHistory({id}: {id:number}) {
  const {palette:p, refresh, hideAmount} = useApp();
  const events = useQuery(()=>accountEvents(id),[id]);
  const [expanded,setExpanded] = useState(false);
  if (events.error) return <Button title={tr("核对记录读取失败，点此重试", "Could not load adjustments. Tap to retry.")} onPress={events.reload}/>;
  if (!events.data?.length) return null;
  const latest = events.data[0];
  const undo = () => Alert.alert(tr("撤销最近一次核对？", "Undo the last adjustment?"),tr("仅移除本次差额。之后的账单会保留。", "Later entries will remain unchanged."),[
    {text:tr("取消", "Cancel"),style:'cancel'},
    {text:tr("撤销", "Undo"),onPress:async()=>{
      try { await undoReconciliation(id,latest.id); }
      catch { Alert.alert(tr("记录已变化，请再次核对。", "Entries changed. Reconcile again.")); }
      refresh();
    }},
  ]);
  return <Card style={{gap:9}}>
    <SectionHeader title={tr("核对与估值", "Adjustments")} action={!latest.holding_id ? tr("撤销核对", "Undo") : undefined} onAction={undo}/>
    {events.data.slice(0,expanded ? 50 : 3).map(e=>
      <View key={e.id} style={{flexDirection:'row',gap:6,alignItems:'center'}}>
        <View style={{flex:1}}>
          <Text numberOfLines={1} style={{...typography.body,color:p.text}}>{e.note}</Text>
          <Text style={{...typography.micro,color:p.textTertiary}}>{e.date}</Text>
        </View>
        <Text style={{...typography.bodyStrong,color:p.text}}>{hideAmount?'****':formatMoney(e.delta,{sign:true})}</Text>
      </View>)}
    {events.data.length>3 && <Button variant="ghost" title={expanded?tr("收起", "Hide"):tr("查看更多 · 最近 50 条", "Show latest 50")} onPress={()=>setExpanded(!expanded)}/>}
  </Card>;
}
