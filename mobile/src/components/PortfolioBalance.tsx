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
    <SectionHeader title={accountId == null ? '净资产变化' : '每日余额'}
      action="本月" onAction={() => navigate(currentMonthStr())}/>
    <View style={{flexDirection:'row',gap:8,alignItems:'center',justifyContent:'space-between'}}>
      <Chip label="上月" icon="chevron-back" onPress={()=>navigate(shiftMonth(selectedMonth,-1))}/>
      <Text style={{...typography.bodyStrong,color:p.text}}>{selectedMonth}</Text>
      <Chip label="下月" icon="chevron-forward" onPress={()=>navigate(shiftMonth(selectedMonth,1))}/>
    </View>
    {hideAmount ? <Text style={label}>金额已隐藏</Text> : history.error ?
      <Button title="读取失败，点此重试" onPress={history.reload}/> : !selected ?
      <Text style={label}>正在整理余额…</Text> : <>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
          <Text style={label}>{selected.date} 日末</Text>
          <Money type="plain" symbol cents={selected.balance}/>
        </View>
        <View onLayout={event=>setWidth(event.nativeEvent.layout.width)}>
          {width>0 && high!==low ? <AreaChart width={width} height={120} color={p.primary} points={points}
            selectedKey={selected.date} onSelect={setDate}/> :
            <Text style={label}>{data.length===1?'仅有一天数据':'本月余额暂无变化'}</Text>}
        </View>
        <Text style={{...typography.micro,color:p.textTertiary}}>按当前账户初始余额和各日已入账变动回算，含手动核对与持仓估值。</Text>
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
    if (target == null) return setError('请输入金额，最多保留两位小数。');
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await reconcileAccount(account.id,target);
      refresh();
      close();
    } catch (err) {
      setError(err instanceof Error && /^[\u4e00-\u9fff]/.test(err.message) ? err.message : '无法核对，请稍后重试。');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };
  return <Sheet visible onClose={()=>{if(!lock.current) close();}} title="核对余额">
    <View style={{paddingHorizontal:spacing.lg,gap:spacing.md,paddingBottom:10}}>
      <Text style={{...typography.bodyStrong,color:p.text}}>{account.name}　账面 {formatMoney(account.balance,{symbol:true})}</Text>
      <View style={{flexDirection:'row',gap:8}}>
        <Chip label="正余额" active={!negative} onPress={()=>setNegative(false)}/>
        <Chip label="负余额 · 欠款" active={negative} onPress={()=>setNegative(true)}/>
      </View>
      <Input placeholder="实际余额（元）" keyboardType="decimal-pad" autoFocus value={input} onChangeText={v=>{setInput(v);setError('');}}/>
      {target!=null && <Text style={{...typography.bodyStrong,color:p.primary}}>差额 {formatMoney(target-account.balance,{sign:true,symbol:true})}</Text>}
      <Text style={{...typography.caption,color:p.textSecondary}}>仅调整该账户，所有账本的日常收支和预算不变。可在账户详情撤销最近一次核对。</Text>
      {!!error && <Text style={{color:p.danger}}>{error}</Text>}
      <Button title={target===account.balance?'余额一致':'确认调整'} disabled={target===account.balance}
        loading={busy} onPress={submit}/>
    </View>
  </Sheet>;
}

export function EventHistory({id}: {id:number}) {
  const {palette:p, refresh, hideAmount} = useApp();
  const events = useQuery(()=>accountEvents(id),[id]);
  const [expanded,setExpanded] = useState(false);
  if (events.error) return <Button title="核对记录读取失败，点此重试" onPress={events.reload}/>;
  if (!events.data?.length) return null;
  const latest = events.data[0];
  const undo = () => Alert.alert('撤销最近一次核对？','仅移除本次差额。之后的账单会保留。',[
    {text:'取消',style:'cancel'},
    {text:'撤销',onPress:async()=>{
      try { await undoReconciliation(id,latest.id); }
      catch { Alert.alert('记录已变化，请再次核对。'); }
      refresh();
    }},
  ]);
  return <Card style={{gap:9}}>
    <SectionHeader title="核对与估值" action={!latest.holding_id ? '撤销核对' : undefined} onAction={undo}/>
    {events.data.slice(0,expanded ? 50 : 3).map(e=>
      <View key={e.id} style={{flexDirection:'row',gap:6,alignItems:'center'}}>
        <View style={{flex:1}}>
          <Text numberOfLines={1} style={{...typography.body,color:p.text}}>{e.note}</Text>
          <Text style={{...typography.micro,color:p.textTertiary}}>{e.date}</Text>
        </View>
        <Text style={{...typography.bodyStrong,color:p.text}}>{hideAmount?'****':formatMoney(e.delta,{sign:true})}</Text>
      </View>)}
    {events.data.length>3 && <Button variant="ghost" title={expanded?'收起':'查看更多 · 最近 50 条'} onPress={()=>setExpanded(!expanded)}/>}
  </Card>;
}
